import { createHash, randomUUID } from 'node:crypto'
import type postgres from 'postgres'
import { z } from 'zod'
import type { Draft, GeneratorNode } from '../../app/entities/studio/types'
import { appendTakes, takePointer } from '../../app/entities/studio/takes'
import { nodeSize } from '../../app/entities/studio/geometry'
import { canvasMentions, normalizeHandle } from '../../app/entities/studio/mentions'
import { getDb } from '../utils/db'
import { idSchema, parseProjectUpdate, type ProjectBoard } from '../utils/project-validation'
import { assetUrl, fail, lockOwner, ownedAsset, assertMediaQuota, type Db } from './media'
import { projectSnapshot, hydrateProject, type DurableProject, type ProjectRow } from './projects'
import { validateProjectReferences } from './project-media'
import { replayReceipt } from './mutation-receipts'
import { generationConfig, generationCapabilities, modelArkModelConfig } from './generation/config'
import { capabilitiesForModel, imageModelIds } from '../../app/entities/studio/generation'
import { voplicaModel as getVoplicaModel } from './generation/voplica-config'
import { generatedMediaReservation } from './generated-media'
import type { GenerationManifest } from './generation/provider'
import { quoteGeneration } from '../../app/entities/studio/pricing'
import { reserveTakeTokens } from './billing'
import { assertAccountActive, getAccountPolicy } from './account-policy'
import { assertGenerationPolicy } from './generation/account-policy'
import { modelArkInputs, stillGuidance, type ReferenceInput } from './generation/modelark-inputs'
import { quoteManifest, videoReferenceReadiness } from './generation/video-references'
import { inspectVideoBytes } from './audio/ffmpeg'
import { pinCharacterVoices } from './audio/voices'
import { getStorage } from './storage'
import { generationPromptTooLong, GENERATION_PROMPT_TOO_LONG } from './generation/prompt-limit'
import { takeRefusal } from './reference-reports'
import { assertReferenceIdentity } from './character-identity'

const requestSchema = z.object({ generatorId: idSchema, expectedRevision: z.number().int().positive(), clientMutationId: idSchema,
  expectedPriceTokens: z.number().int().nonnegative().optional(), pricingVersion: z.string().max(100).optional() }).strict()
const ACTIVE = ['queued', 'preparing', 'submitting', 'running', 'ingesting', 'unknown']
export async function generationDto(db: Db, ownerId: string, id: string) {
  const [generation] = await db`SELECT * FROM generations WHERE id::text = ${id} AND owner_id = ${ownerId}`
  if (!generation) fail(404, 'not_found', 'Generation not found')
  const takes = await db`SELECT t.*, a.preview_key, a.view_key FROM generation_takes t LEFT JOIN assets a ON a.id = t.output_asset_id
    WHERE t.generation_id = ${generation.id} ORDER BY t.created_at, t.id`
  return { id: generation.id as string, projectId: generation.project_id as string, generatorId: generation.generator_id as string,
    createdAt: new Date(generation.created_at).getTime(), draft: generation.draft as Draft, referenceInputs: generation.manifest?.canvasInputs, priceCredits: null,
    priceTokens: generation.token_quote?.totalTokens ?? null, billingQuote: generation.token_quote ?? null,
    takes: takes.map(take => ({ id: take.id as string, generationId: generation.id as string,
      status: ['preparing', 'submitting', 'ingesting'].includes(take.status) ? 'running' : take.status,
      assetId: take.output_asset_id as string | null,
      url: take.output_asset_id ? assetUrl(take.output_asset_id, 'source') : null,
      previewUrl: take.output_asset_id && generation.draft.mode === 'image' && take.preview_key ? assetUrl(take.output_asset_id) : null,
      viewUrl: take.output_asset_id && generation.draft.mode === 'image' && take.view_key ? assetUrl(take.output_asset_id, 'view') : null,
      posterUrl: take.output_asset_id && generation.draft.mode === 'video' && take.preview_key ? assetUrl(take.output_asset_id) : null,
      refusal: takeRefusal(take.status, take.error_code), priceTokens: Number(take.price_tokens), favorite: Boolean(take.favorite), ...(take.error_message ? { errorMessage: take.error_message as string } : {}) })) }
}
export async function listGenerations(ownerId: string) {
  const db = getDb()
  const rows = await db`SELECT id FROM generations WHERE owner_id = ${ownerId} AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 500`
  return Promise.all(rows.map(row => generationDto(db, ownerId, row.id)))
}

async function manifestFor(tx: postgres.TransactionSql, ownerId: string, board: ProjectBoard, generator: GeneratorNode, allowDisabled = false): Promise<GenerationManifest> {
  const config = generationConfig()
  const draft = structuredClone(generator.draft)
  await assertGenerationPolicy(tx, ownerId, draft.modelId)
  const catalog = generationCapabilities()
  const capabilities = capabilitiesForModel(catalog, draft)
  if (draft.trial || (draft.mode === 'image' ? !imageModelIds(catalog).includes(draft.modelId) : !catalog.videoModels.includes(draft.modelId)))
    fail(400, 'unsupported_model', 'Choose a connected model. Draft mode is not supported yet.')
  if (!allowDisabled && !capabilities.enabled) fail(503, 'model_disabled', capabilities.reason ?? 'This model is not connected yet.')
  const voplicaModel = getVoplicaModel(draft.modelId)
  if (draft.mode === 'video') {
    if (draft.sound !== undefined && !capabilities.sound)
      fail(400, 'unsupported_sound', 'This model does not support a sound choice. Select the model again to use its default.')
    if (capabilities.sound) draft.sound ??= true
    const { min, max, step } = capabilities.videoDuration
    if (draft.durationS < min || draft.durationS > max || (draft.durationS - min) % step)
      fail(400, 'invalid_duration', `Choose a duration from ${min} to ${max} seconds in ${step}-second steps.`)
    if (!capabilities.videoQualities.includes(draft.videoQuality)) fail(400, 'invalid_quality', 'Choose a supported video resolution.')
  }
  if (draft.mode === 'image' && !capabilities.imageQualities.includes(draft.imageQuality)) fail(400, 'invalid_quality', 'Choose a supported image resolution.')
  if (draft.mode === 'image' && !draft.prompt.trim()) fail(400, 'prompt_required', 'Add a prompt describing the image to create.')
  const edges = board.edges.filter(edge => edge.to === generator.id)
  if (edges.some(edge => edge.slot) && !capabilities.referenceModes.includes('start-end'))
    fail(400, 'unsupported_reference_mode', 'Beta7 uses identity references. Choose MiniMax H3 for start/end frames.')
  if (!draft.prompt.trim() && !edges.length) fail(400, 'prompt_required', 'Add a prompt or a reference image.')
  if (!capabilities.mixedFrames && edges.some(edge => edge.slot) && edges.some(edge => !edge.slot))
    fail(400, 'unsupported_reference_mode', 'This model cannot combine references with start/end frames.')
  if (!capabilities.mixedFrames && edges.some(edge => edge.slot === 'end') && !edges.some(edge => edge.slot === 'start')) fail(400, 'missing_start_frame', 'Add a start frame before an end frame.')
  const handles = new Map<string, string>()
  const references: ReferenceInput[] = []
  const aliases = canvasMentions(board.nodes)
  const canvasInputs: NonNullable<GenerationManifest['canvasInputs']> = []
  for (const edge of edges) {
    const node = board.nodes.find(node => node.id === edge.from)!
    let assetId: string
    let characterVersionId: string | undefined
    if (node.type === 'reference') {
      if (draft.mode === 'video' && !capabilities.characterVideo && node.assetKind === 'character') fail(400, 'portrait_verification_required', 'Character video requires a verified BytePlus portrait asset. This character sheet is available for image generation.')
      assetId = node.assetId
      characterVersionId = node.characterVersionId
    } else if (node.type === 'take') {
      const selected = takePointer(node, edge.takeId)
      if (!selected) fail(400, 'invalid_reference', 'The connected take is no longer on this card.')
      const [take] = await tx`SELECT t.output_asset_id FROM generation_takes t JOIN generations g ON g.id = t.generation_id
        WHERE t.id::text = ${selected.takeId} AND g.id::text = ${selected.generationId} AND g.owner_id = ${ownerId} AND t.status = 'done'`
      if (!take?.output_asset_id) fail(400, 'result_not_ready', 'Wait for the connected result to finish first.')
      assetId = take.output_asset_id
    } else fail(400, 'invalid_reference', 'Choose an image reference or a finished result.')
    const asset = await ownedAsset(tx, ownerId, assetId)
    await assertReferenceIdentity(tx, ownerId, { assetId, characterVersionId })
    if (!['image/png', 'image/jpeg', 'image/webp', 'video/mp4'].includes(asset.mime_type))
      fail(400, 'invalid_reference', 'Choose a stored image or video reference.')
    // A take card exposes its saved still. Uploaded video references expose the clip.
    const videoReference = node.type === 'reference' && asset.mime_type === 'video/mp4' && !edge.slot
    if (node.type === 'take' && asset.mime_type === 'video/mp4' && !asset.preview_key)
      fail(400, 'invalid_frame', 'This video has no saved reference frame. Choose another result.')
    if (asset.mime_type === 'video/mp4' && edge.slot && (node.type !== 'take' || !asset.preview_key))
      fail(400, 'invalid_frame', 'Use a finished take with a saved frame, or choose an image.')
    let durationS: number | undefined
    if (videoReference) {
      if (draft.mode !== 'video' || voplicaModel || edge.slot) fail(400, 'unsupported_video_reference', 'Video references require a Seedance video generator and cannot be start/end images.')
      // Uploaded videos were decoded and validated before storage; trust only that
      // server-owned metadata. Legacy/generated outputs still need inspection.
      durationS = asset.kind === 'upload' && asset.duration_ms ? asset.duration_ms / 1000
        : (await inspectVideoBytes(await getStorage().get(asset.source_key))).durationMs / 1000
      if (durationS < 2 || durationS > 15) fail(400, 'invalid_video_duration', 'Use reference videos between 2 and 15 seconds.')
      if (!allowDisabled && videoReferenceReadiness()) fail(503, 'video_reference_unavailable', videoReferenceReadiness()!)
    }
    if (draft.mode === 'video' && !capabilities.characterVideo && asset.kind === 'sheet') fail(400, 'portrait_verification_required', 'Character sheets need verified BytePlus portrait assets for video generation.')
    const alias = aliases.find(item => item.nodeId === node.id && item.takeId === (node.type === 'take' ? edge.takeId ?? node.takeId : undefined))?.handle
    if (alias) handles.set(normalizeHandle(alias), voplicaModel?.family === 'MINIMAX_H3_IMAGE' ? `<Picture ${references.length + 1}>` : `@[ref${references.length + 1}](reference:ref${references.length + 1})`)
    canvasInputs.push({ nodeId: node.id, assetId, ...(alias ? { handle: alias } : {}),
      ...(node.type === 'take' ? { takeId: edge.takeId ?? node.takeId } : {}),
      ...(characterVersionId ? { characterVersionId } : {}), ...(edge.slot ? { slot: edge.slot } : {}), ...(edge.scene ? { scene: true } : {}) })
    references.push({ nodeId: node.id, assetId, ...(characterVersionId ? { characterVersionId } : {}),
      ...(alias ? { handle: alias } : {}),
      ...(node.type === 'take' ? { generatedStill: true } : {}),
      ...(voplicaModel ? { name: `ref${references.length + 1}`, identitySheet: asset.kind === 'sheet' } : {}),
      ...(durationS ? { durationS } : {}),
      role: videoReference ? 'reference_video' : edge.slot === 'start' ? 'first_frame' : edge.slot === 'end' ? 'last_frame' : 'reference_image' })
  }
  // An unknown @ may be literal dialogue or a social handle. The editor warns;
  // ownership and readiness of every connected reference remain mandatory.
  const prompt = draft.prompt.replace(/(^|[^\p{L}\p{M}\p{N}_@-])@([\p{L}\p{M}\p{N}_-]+)/gu,
    (match, boundary: string, handle: string) => handles.has(normalizeHandle(handle)) ? `${boundary}${handles.get(normalizeHandle(handle))}` : match).trim()
  const prepared = voplicaModel ? { prompt: [...stillGuidance(references, source => handles.get(normalizeHandle(source.handle ?? '')) ?? 'The connected image'), prompt].join('\n'),
    references: references.map(({ handle: _handle, generatedStill: _still, ...reference }) => reference) }
    : modelArkInputs(draft.prompt, references, draft.mode === 'video')
  const videoReferences = prepared.references.filter(ref => ref.role === 'reference_video')
  if (videoReferences.length > 3 || videoReferences.reduce((sum, ref) => sum + (ref.durationS ?? 0), 0) > 15)
    fail(400, 'too_many_video_references', 'Use up to three video references, totalling no more than 15 seconds.')
  if (prepared.references.length > (draft.mode === 'video' ? capabilities.maxVideoReferences : capabilities.maxImageReferences))
    fail(400, 'too_many_references', 'This model has too many reference images, including start/end images.')
  return { draft, ...prepared, canvasInputs, provider: voplicaModel ? 'voplica' : 'modelark',
    providerModel: voplicaModel ? voplicaModel.variant : modelArkModelConfig(draft.modelId, config)?.providerModel ?? '',
    ...(voplicaModel ? { providerWorkflow: voplicaModel.workflow } : {}) }
}
export async function quoteSavedGeneration(ownerId: string, projectId: string, input: unknown) {
  const parsed = requestSchema.pick({ generatorId: true, expectedRevision: true }).safeParse(input)
  if (!parsed.success) fail(400, 'invalid_generation', 'A saved generator and its revision are required.')
  return getDb().begin(async tx => {
    await lockOwner(tx, ownerId)
    const [row] = await tx<ProjectRow[]>`SELECT * FROM projects WHERE id = ${projectId} AND owner_id = ${ownerId} AND deleted_at IS NULL`
    if (!row) fail(404, 'not_found', 'Project not found')
    if (row.revision !== parsed.data.expectedRevision) fail(409, 'revision_conflict', 'Save the latest project before requesting a quote.')
    const generator = row.board.nodes.find(node => node.id === parsed.data.generatorId && node.type === 'generator') as GeneratorNode | undefined
    if (!generator) fail(404, 'not_found', 'Generator not found')
    await validateProjectReferences(tx, ownerId, row.board.nodes)
    const manifest = await pinCharacterVoices(tx, ownerId, await manifestFor(tx, ownerId, row.board, generator, true))
    if (generationPromptTooLong(manifest.prompt)) fail(400, 'prompt_too_long', GENERATION_PROMPT_TOO_LONG)
    const quote = quoteManifest(manifest, (await getAccountPolicy(tx, ownerId)).discountPercent)
    if (!quote) fail(503, 'pricing_unavailable', 'Verified pricing is not available for this model yet.')
    return { quote, revision: row.revision }
  })
}
export async function createGeneration(ownerId: string, projectId: string, input: unknown, priceQuote = quoteGeneration) {
  const parsed = requestSchema.safeParse(input)
  if (!parsed.success) fail(400, 'invalid_generation', 'A saved generator, revision, and unique request ID are required.')
  const value = parsed.data
  const fingerprint = createHash('sha256').update(JSON.stringify([projectId, value.generatorId, value.expectedRevision,
    ...(value.expectedPriceTokens !== undefined || value.pricingVersion !== undefined
      ? [value.expectedPriceTokens ?? null, value.pricingVersion ?? null] : [])])).digest('hex')
  const accepted = await getDb().begin(async tx => {
    await lockOwner(tx, ownerId)
    await assertAccountActive(tx, ownerId)
    const scope = `projects:${projectId}:generate`
    const [receipt] = await tx`SELECT fingerprint, reply, created_at > now() - interval '7 days' AS replayable FROM mutation_receipts
      WHERE owner_id = ${ownerId} AND scope = ${scope} AND client_mutation_id = ${value.clientMutationId}`
    if (receipt) {
      if (receipt.fingerprint !== fingerprint) fail(409, 'mutation_id_reused', 'This request ID was already used for different generation inputs.')
      return replayReceipt(receipt.reply, receipt.replayable) as { generationId: string; project: DurableProject }
    }
    const config = generationConfig()
    if (!config.enabled) fail(503, 'generation_disabled', config.reason!)
    const [row] = await tx<(ProjectRow & { owner_id: string })[]>`SELECT * FROM projects WHERE id = ${projectId} AND owner_id = ${ownerId} AND deleted_at IS NULL FOR UPDATE`
    if (!row) fail(404, 'not_found', 'Project not found')
    if (row.revision !== value.expectedRevision) fail(409, 'revision_conflict', 'This project changed. Reload it before generating.')
    const generator = row.board.nodes.find(node => node.id === value.generatorId && node.type === 'generator') as GeneratorNode | undefined
    if (!generator) fail(404, 'not_found', 'Generator not found')
    const [total] = await tx`SELECT count(*)::int AS count FROM generations WHERE owner_id = ${ownerId} AND deleted_at IS NULL`
    if (total!.count >= 500) fail(413, 'generation_quota', 'Your saved generation limit is reached. Remove unused projects before generating more.')
    const [active] = await tx`SELECT count(*)::int AS count FROM generation_takes t JOIN generations g ON g.id = t.generation_id
      WHERE g.owner_id = ${ownerId} AND t.status IN ${tx(ACTIVE)}`
    if (active!.count + generator.draft.count > 12) fail(429, 'generation_limit', 'Wait for your current generations to finish.')
    const [running] = await tx`SELECT 1 FROM generation_takes t JOIN generations g ON g.id = t.generation_id
      WHERE g.owner_id = ${ownerId} AND g.project_id = ${projectId} AND g.generator_id = ${generator.id} AND t.status IN ${tx(ACTIVE)} LIMIT 1`
    if (running) fail(409, 'generation_active', 'This generator already has an active or unconfirmed generation.')
    await validateProjectReferences(tx, ownerId, row.board.nodes)
    const manifest = await pinCharacterVoices(tx, ownerId, await manifestFor(tx, ownerId, row.board, generator))
    if (generationPromptTooLong(manifest.prompt)) fail(400, 'prompt_too_long', GENERATION_PROMPT_TOO_LONG)
    const quote = quoteManifest(manifest, (await getAccountPolicy(tx, ownerId)).discountPercent, priceQuote)
    if (!quote) fail(503, 'pricing_unavailable', 'Verified pricing is not available for this model yet.')
    if ((value.expectedPriceTokens !== undefined && value.expectedPriceTokens !== quote.totalTokens)
      || (value.pricingVersion !== undefined && value.pricingVersion !== quote.version))
      fail(409, 'price_changed', 'The generation price changed. Review the updated quote before generating.')
    const reservedBytes = generatedMediaReservation(manifest.draft.mode)
    await assertMediaQuota(tx, ownerId, reservedBytes * generator.draft.count, generator.draft.count)
    const generationId = randomUUID()
    await tx`INSERT INTO generations(id, owner_id, project_id, generator_id, draft, manifest, token_quote)
      VALUES (${generationId}, ${ownerId}, ${projectId}, ${generator.id}, ${tx.json(manifest.draft as unknown as postgres.JSONValue)}, ${tx.json(manifest as unknown as postgres.JSONValue)}, ${tx.json(quote as unknown as postgres.JSONValue)})`
    const board = structuredClone(row.board)
    const pointers: { takeId: string; generationId: string }[] = []
    for (let index = 0; index < generator.draft.count; index++) {
      const id = randomUUID()
      await tx`INSERT INTO generation_takes(id, generation_id, reserved_bytes) VALUES (${id}, ${generationId}, ${reservedBytes})`
      await reserveTakeTokens(tx, ownerId, id, quote.perTakeTokens)
      pointers.push({ takeId: id, generationId })
    }
    const previous = [...board.nodes].reverse().find(node => node.type === 'take' && board.edges.some(edge => edge.from === generator.id && edge.to === node.id))
    if (previous?.type === 'take') appendTakes(previous, pointers, board.edges)
    else {
      const first = pointers[0]!
      const x = Math.max(generator.x + nodeSize(generator).w + 80, ...board.nodes.filter(node => node.type === 'take').map(node => node.x + 380))
      board.nodes.push({ id: `take_${first.takeId}`, type: 'take', ...first, takes: pointers, x, y: generator.y })
      board.edges.push({ id: `output_${first.takeId}`, from: generator.id, to: `take_${first.takeId}` })
    }
    parseProjectUpdate({ title: row.title, nodes: board.nodes, edges: board.edges, viewport: row.viewport,
      expectedRevision: row.revision, clientMutationId: value.clientMutationId })
    const [updated] = await tx<ProjectRow[]>`UPDATE projects SET board = ${tx.json(board)}, revision = revision + 1, updated_at = now()
      WHERE id = ${projectId} AND owner_id = ${ownerId} RETURNING *`
    const reply = { generationId, project: projectSnapshot(updated!) }
    await tx`INSERT INTO mutation_receipts(owner_id, scope, client_mutation_id, fingerprint, reply)
      VALUES (${ownerId}, ${scope}, ${value.clientMutationId}, ${fingerprint}, ${tx.json(reply as unknown as postgres.JSONValue)})`
    return reply
  })
  return { generation: await generationDto(getDb(), ownerId, accepted.generationId), project: await hydrateProject(ownerId, accepted.project) }
}
export async function favoriteTake(ownerId: string, id: string, takeId: string, favorite: unknown) {
  if (typeof favorite !== 'boolean') fail(400, 'invalid_favorite', 'Favorite must be true or false')
  await getDb().begin(async tx => {
    await lockOwner(tx, ownerId)
    const [take] = await tx`UPDATE generation_takes t SET favorite = ${favorite} FROM generations g
      WHERE t.generation_id = g.id AND g.owner_id = ${ownerId} AND g.id::text = ${id} AND t.id::text = ${takeId} RETURNING t.id`
    if (!take) fail(404, 'not_found', 'Generation result not found')
  })
  return generationDto(getDb(), ownerId, id)
}
