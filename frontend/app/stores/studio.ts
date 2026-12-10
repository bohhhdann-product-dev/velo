import { defineStore } from 'pinia'
import { computed, onScopeDispose, ref } from 'vue'
import { toast } from 'vue-sonner'
import { useWorkspaceStore } from '~/stores/workspace'
import { useBillingStore } from '~/stores/billing'
import { quoteGeneration, type GenerationQuote } from '~/entities/studio/pricing'
import { useProjectPersistence } from '~/shared/persistence/useProjectPersistence'
import { projectPayload } from '~/shared/persistence/projectPayload'
import { ApiError, requiresReload } from '~/shared/api/workspace'
import { photoFileError } from '~/entities/character/sheet'
import type {
  CanvasEdge,
  CanvasNode,
  Draft,
  Generation,
  GeneratorNode,
  LibraryItem,
  Project,
  Mode,
  Take,
  TakeNode,
  ReferenceNode,
} from '~/entities/studio/types'
import type { MentionAsset } from '~/entities/studio/prompt'
import { appendTakes, takePointer, takePointers } from '~/entities/studio/takes'
import { imageCropMutationKey, type ImageCrop } from '~/entities/studio/imageCrop'
import { defaultDraft, priceCredits, imageModel, videoModel } from '~/entities/studio/catalog'
import { GENERATOR_W, nodeSize, takeBodySize, intersects } from '~/entities/studio/geometry'
import {
  referenceHandle, canvasMentions, mentionKey, normalizeHandle,
  uniqueHandle,
  replaceMentions,
  mentionedHandles,
  insertMention,
} from '~/entities/studio/mentions'
import { mockImageUrl, mockVideo } from '~/entities/studio/mockMedia'
import { CHARACTER_VIDEO_REASON, GENERATION_UNCONFIGURED, capabilitiesForModel, imageModelIds, normalizeModelDraft, preferredVideoModel, type GenerationCapabilities } from '~/entities/studio/generation'
import { existingReference, mergeDuplicateReferences } from '~/entities/studio/referenceCards'
import { videoInputPlan } from '~/entities/studio/videoInputs'

/* Canvas editing is shared by demo and live workspaces. Only demo mode runs
   the simulated generation lifecycle; live documents use the save coordinator. */

let idCounter = 0
function makeId(prefix: string): string {
  idCounter += 1
  return `${prefix}_${Date.now().toString(36)}_${idCounter}`
}

const FAIL_RATE = 0.08
const DEMO_TOKENS = 10_000

const SPAWN_GAP = 28
const SPAWN_OFFSET = 96

export const useStudioStore = defineStore('studio', () => {
  const workspace = useWorkspaceStore()
  const billing = useBillingStore()
  const live = computed(() => workspace.live)
  const credits = ref(workspace.live ? 0 : DEMO_TOKENS)
  const tokens = computed(() => workspace.live ? billing.wallet?.availableTokens ?? 0 : credits.value)
  const projects = ref<Project[]>([])
  const generations = ref<Generation[]>([])
  const library = ref<LibraryItem[]>([])
  const providerCapabilities = ref<GenerationCapabilities>({ ...GENERATION_UNCONFIGURED })
  const generationCapabilities = computed({
    get(): GenerationCapabilities {
      const caps = providerCapabilities.value
      if (!workspace.live || billing.wallet?.nsfwEnabled) return caps
      return { ...caps, modelSettings: { ...caps.modelSettings,
        'h3-eros-max': { ...caps.modelSettings?.['h3-eros-max'], enabled: false,
          reason: '18+ model access is not enabled for your account.' } } }
    },
    set(value: GenerationCapabilities) { providerCapabilities.value = value },
  })
  function generatorDraft(mode?: Mode): Draft {
    if (!workspace.live) return { ...defaultDraft(), mode: mode ?? 'image', modelId: mode === 'video' ? 'seedance-2-5' : 'seedream-5-pro', ...(mode === 'video' ? { sound: true } : {}) }
    const caps = generationCapabilities.value
    const video = preferredVideoModel(caps)
    const selectedMode = mode ?? (capabilitiesForModel(caps, { modelId: caps.imageModel }).enabled || !video ? 'image' : 'video')
    return normalizeModelDraft({ ...defaultDraft(), mode: selectedMode, modelId: selectedMode === 'image' ? caps.imageModel : video ?? caps.videoModels[0] ?? 'seedance-2-5' }, caps)
  }
  function referenceLimit(draft: Draft) {
    const caps = capabilitiesForModel(generationCapabilities.value, draft)
    return workspace.live ? (draft.mode === 'image' ? caps.maxImageReferences : caps.maxVideoReferences) : draft.mode === 'image' ? imageModel(draft).maxReferences : videoModel(draft).maxReferences
  }
  function generatorInputState(projectId: string, generatorId: string, edges?: CanvasEdge[]) {
    const target = project(projectId)
    const inputs = (edges ?? target?.edges ?? []).filter(edge => edge.to === generatorId).map(edge => {
      const source = target?.nodes.find(node => node.id === edge.from)
      const selected = source?.type === 'take' ? takePointer(source, edge.takeId) : undefined
      const asset = source?.type === 'reference' ? source.assetId
        : selected ? findTake(selected.takeId)?.take.assetId : undefined
      const kind = source?.type === 'reference' && source.assetKind === 'video' ? 'video' : 'image'
      return { key: `${asset ?? (source?.type === 'take' ? `take:${selected?.takeId ?? edge.id}` : edge.from)}:${kind}`, slot: edge.slot }
    })
    const generator = target?.nodes.find(node => node.id === generatorId)
    const mixed = generator?.type === 'generator' && generator.draft.mode === 'video'
      && capabilitiesForModel(generationCapabilities.value, generator.draft).mixedFrames
    const plan = mixed ? videoInputPlan(inputs) : { inputs, approximate: false }
    return { ...plan, count: plan.inputs.length }
  }
  const generationSubmissions = ref<Record<string, { status: 'submitting' | 'unconfirmed' | 'error' | 'expired'; message?: string }>>({})
  const generationPollError = ref('')
  const videoQuoteStates = ref<Record<string, { key: string; status: 'loading' | 'ready' | 'error'; quote: GenerationQuote | null; error?: string }>>({})
  const videoQuoteRequests = new Map<string, Promise<void>>()
  const favoritePending = ref<Record<string, boolean>>({})
  let generationTimer: ReturnType<typeof setTimeout> | undefined
  const simulationTimers = new Set<ReturnType<typeof setTimeout>>()
  let generationEpoch = 0
  let generationRequest = 0
  const copySnapshots = new Map<string, ReturnType<typeof projectPayload>>()
  const persistence = useProjectPersistence(projects)
  const saveStates = persistence.states
  const reloads = persistence.reloads
  function hydrateLive(loaded: Project[], assets: LibraryItem[], jobs: Generation[] = [], capabilities = GENERATION_UNCONFIGURED) {
    stopGenerationPolling()
    persistence.reset()
    copySnapshots.clear()
    projects.value = loaded.map(mergeDuplicateReferences)
    library.value = assets
    credits.value = 0
    generations.value = jobs
    generationCapabilities.value = { ...capabilities }
    generationSubmissions.value = {}
    videoQuoteStates.value = {}
    videoQuoteRequests.clear()
    persistence.start()
    scheduleGenerationPoll()
  }
  function resetPrivate() {
    stopGenerationPolling()
    persistence.reset()
    copySnapshots.clear()
    projects.value = []
    generations.value = []
    library.value = []
    history.value = {}
    credits.value = workspace.live ? 0 : DEMO_TOKENS
    generationSubmissions.value = {}
    videoQuoteStates.value = {}
    videoQuoteRequests.clear()
    favoritePending.value = {}
    generationCapabilities.value = { ...GENERATION_UNCONFIGURED }
  }
  function stopGenerationPolling() {
    generationEpoch++
    clearTimeout(generationTimer)
    for (const timer of simulationTimers) clearTimeout(timer)
    simulationTimers.clear()
    generationPollError.value = ''
  }
  onScopeDispose(stopGenerationPolling)
  function resetDemoTokens() {
    if (!workspace.live) credits.value = DEMO_TOKENS
  }
  function upsertGeneration(incoming: Generation) {
    const existing = generations.value.find((item) => item.id === incoming.id)
    if (!existing) { generations.value.unshift(incoming); return incoming }
    const takes = incoming.takes.map((take) => {
      const current = existing.takes.find((item) => item.id === take.id)
      return current ? Object.assign(current, take) : take
    })
    Object.assign(existing, incoming, { takes })
    return existing
  }
  function scheduleGenerationPoll() {
    clearTimeout(generationTimer)
    if (workspace.live && generations.value.some((job) => job.takes.some((take) => ['queued', 'running'].includes(take.status))))
      generationTimer = setTimeout(() => void refreshGenerations(), 3000)
  }
  async function refreshGenerations() {
    if (!workspace.live) return
    const session = workspace.sessionVersion, epoch = generationEpoch, request = ++generationRequest
    try {
      const result = await workspace.request<{ generations: Generation[] }>('/api/generations')
      workspace.assertSession(session)
      if (epoch !== generationEpoch || request !== generationRequest) return
      result.generations.forEach(upsertGeneration)
      void billing.refresh()
      generationPollError.value = ''
    } catch (cause) {
      if (session !== workspace.sessionVersion || epoch !== generationEpoch || request !== generationRequest) return
      generationPollError.value = 'Could not refresh generation status. Checking again shortly.'
    }
    scheduleGenerationPoll()
  }
  function generationBlocked(projectId: string, generatorId: string) {
    const target = project(projectId)
    const node = target?.nodes.find((item): item is GeneratorNode => item.id === generatorId && item.type === 'generator')
    if (!node || !target) return 'Generator not found.'
    const draft = node.draft, caps = capabilitiesForModel(generationCapabilities.value, draft)
    if (draft.modelId === 'h3-eros-max' && !billing.wallet?.nsfwEnabled) return '18+ model access is not enabled for your account.'
    const references = target.edges.filter((edge) => edge.to === generatorId)
    if (draft.mode === 'video' && references.some((edge) => target.nodes.some((item) => item.id === edge.from && item.type === 'reference' && item.assetKind === 'character')) && !caps.characterVideo)
      return CHARACTER_VIDEO_REASON
    if (!caps.enabled) return caps.reason || 'This model is not connected yet.'
    if (generations.value.some((job) => job.projectId === projectId && job.generatorId === generatorId && job.takes.some((take) => take.status === 'unknown')))
      return 'A previous provider outcome is unconfirmed. Check its status before starting another generation.'
    if (activeCount(projectId, generatorId)) return 'Generation in progress'
    if (!(draft.mode === 'image' ? imageModelIds(caps) : caps.videoModels).includes(draft.modelId)) return 'Choose a supported model.'
    if (!caps.aspects.includes(draft.aspect) || !caps.counts.includes(draft.count)) return 'Choose a supported format and output count.'
    if (draft.trial && !caps.trial) return 'Trial generation is unavailable. Turn off trial to continue.'
    if (draft.mode === 'video' && draft.sound !== undefined && !caps.sound) return 'This model does not support a sound choice. Select the model again to use its default.'
    if (draft.mode === 'video' && (draft.durationS < caps.videoDuration.min || draft.durationS > caps.videoDuration.max || (draft.durationS - caps.videoDuration.min) % caps.videoDuration.step !== 0)) return 'Choose a supported duration.'
    if (draft.mode === 'image' ? !caps.imageQualities.includes(draft.imageQuality) : !caps.videoQualities.includes(draft.videoQuality)) return 'Choose a supported quality.'
    if (draft.mode === 'image' && !draft.prompt.trim()) return 'Add a prompt describing the image to create.'
    if (!draft.prompt.trim() && !references.length) return 'Add a prompt or reference first.'
    if (references.some((edge) => !sourceMedia(projectId, edge.from, edge.takeId))) return 'A connected reference is not available yet.'
    const clips = references.filter(edge => target.nodes.some(item => item.id === edge.from && item.type === 'reference' && item.assetKind === 'video'))
    if (clips.length && (draft.mode !== 'video' || !(caps.maxReferenceVideos ?? 0))) return 'This model does not support video references.'
    if (clips.some(edge => edge.slot)) return 'Start and end frames must be images.'
    if (clips.length > (caps.maxReferenceVideos ?? 0)) return `This model accepts up to ${caps.maxReferenceVideos} video references.`
    if (clips.length && caps.videoReferenceReason) return caps.videoReferenceReason
    const frames = references.filter((edge) => edge.slot)
    if (frames.length && !caps.referenceModes.includes('start-end')) return 'This model does not support start/end frames.'
    if (references.some((edge) => !edge.slot) && !caps.referenceModes.includes('images')) return 'This model does not support reference images.'
    if (!caps.mixedFrames && frames.some((edge) => edge.slot === 'end') && !frames.some((edge) => edge.slot === 'start')) return 'Add a start image first.'
    if (!caps.mixedFrames && frames.length && references.some((edge) => !edge.slot)) return 'Use reference images or start/end frames, not both.'
    const limit = draft.mode === 'image' ? caps.maxImageReferences : caps.maxVideoReferences
    if ((draft.mode === 'video' ? generatorInputState(projectId, generatorId).count : references.length) > limit) return `Remove extra references, including frame images (maximum ${limit}).`
    const quote = generationQuote(projectId, generatorId)
    if (!quote) return videoQuoteStates.value[generatorId]?.error ?? 'Pricing is being confirmed for this model.'
    if (!billing.wallet || billing.error) return 'Your token balance is unavailable. Open Tokens to refresh it.'
    if (quote.totalTokens > tokens.value) return 'Not enough tokens for this generation.'
    return ''
  }
  async function generateFromNodeAsync(projectId: string, generatorId: string) {
    if (!workspace.live) return generateFromNode(projectId, generatorId)
    const session = workspace.sessionVersion
    const key = `generation:${projectId}:${generatorId}`
    if (generationSubmissions.value[generatorId]?.status === 'submitting') return
    const replay = workspace.hasPendingMutation(key)
    const acceptedQuote = generationQuote(projectId, generatorId)
    if (!replay) {
      const blocked = generationBlocked(projectId, generatorId)
      if (blocked) throw new Error(blocked)
    }
    generationSubmissions.value[generatorId] = { status: 'submitting' }
    let held = false
    try {
      if (!replay) await persistence.flush(projectId)
      workspace.assertSession(session)
      if (!replay && hasVideoReferences(projectId, generatorId)) {
        await refreshVideoQuote(projectId, generatorId, true)
        workspace.assertSession(session)
        const currentQuote = generationQuote(projectId, generatorId)
        if (!currentQuote) throw new Error(videoQuoteStates.value[generatorId]?.error ?? 'Wait for the video reference price before generating.')
        if (acceptedQuote?.totalTokens !== currentQuote.totalTokens || acceptedQuote?.version !== currentQuote.version)
          throw new Error('The generation price changed. Review the new price and try again.')
      }
      persistence.hold(projectId)
      held = true
      const quote = generationQuote(projectId, generatorId)
      const result = await workspace.mutate<{ generation: Generation; project: Project }>(key, `/api/projects/${projectId}/generations`, {
        method: 'POST', body: { generatorId, expectedRevision: project(projectId)?.revision, clientMutationId: crypto.randomUUID(),
          expectedPriceTokens: quote?.totalTokens, pricingVersion: quote?.version },
      })
      workspace.assertSession(session)
      upsertGeneration(result.generation)
      persistence.mergeGeneration(result.project, result.generation.id)
      delete generationSubmissions.value[generatorId]
      scheduleGenerationPoll()
    } catch (cause) {
      workspace.assertSession(session)
      const retained = workspace.hasPendingMutation(key)
      generationSubmissions.value[generatorId] = {
        status: requiresReload(cause) ? 'expired' : retained ? 'unconfirmed' : 'error',
        message: cause instanceof Error ? cause.message : 'Could not submit generation.',
      }
      if (held && !retained) persistence.release(projectId)
      throw cause
    } finally {
      if (session === workspace.sessionVersion) void billing.refresh()
    }
  }
  async function createProjectAsync(
    title?: string,
    source?: Project,
    mutationKey = 'project:create',
  ) {
    if (!workspace.live) return createProject(title)
    const session = workspace.sessionVersion
    const draft: Project = source
      ? { ...source, title: title ?? source.title }
      : {
          id: crypto.randomUUID(),
          title: title ?? `Untitled ${projects.value.length + 1}`,
          createdAt: Date.now(),
          nodes: [
            {
              id: makeId('node'),
              type: 'generator',
              x: 120,
              y: 160,
              draft: generatorDraft(),
            },
          ],
          edges: [],
          viewport: { x: 0, y: 0, scale: 1 },
        }
    const { project: created } = await workspace.mutate<{ project: Project }>(
      mutationKey,
      '/api/projects',
      {
        method: 'POST',
        body: {
          ...projectPayload(draft),
          clientMutationId: crypto.randomUUID(),
        },
      },
    )
    workspace.assertSession(session)
    const existing = project(created.id)
    if (existing) return existing
    persistence.register(created)
    projects.value.unshift(created)
    return created
  }
  async function deleteProjectAsync(id: string) {
    const session = workspace.sessionVersion
    if (workspace.live) {
      const key = `project:delete:${id}`
      if (!workspace.hasPendingMutation(key)) await persistence.flush(id)
      workspace.assertSession(session)
      persistence.hold(id)
      try {
        await workspace.mutate(key, `/api/projects/${id}`, {
          method: 'DELETE',
          body: {
            expectedRevision: project(id)?.revision,
            clientMutationId: crypto.randomUUID(),
          },
        })
      } catch (cause) {
        workspace.assertSession(session)
        if (!workspace.hasPendingMutation(key)) persistence.release(id)
        throw cause
      }
    }
    workspace.assertSession(session)
    persistence.remove(id)
    deleteProject(id)
    delete history.value[id]
    if (workspace.live) void billing.refresh()
  }
  async function reloadProject(id: string) {
    await persistence.reload(id)
    for (const node of project(id)?.nodes ?? []) if (node.type === 'generator') {
      workspace.forgetMutation(`generation:${id}:${node.id}`)
      delete generationSubmissions.value[node.id]
    }
    delete history.value[id]
    if (workspace.live) await refreshGenerations()
  }
  async function keepProjectCopy(id: string) {
    const source = project(id)
    if (!source) throw new Error('Project not found.')
    const session = workspace.sessionVersion
    const key = `project:copy:${id}`
    if (!workspace.hasPendingMutation(key)) copySnapshots.set(id, projectPayload(source))
    const snapshot = copySnapshots.get(id)
    try {
      const copy = await createProjectAsync(`${source.title} (copy)`, source, key)
      // A receipt retry can confirm an older copy. Only its original snapshot
      // permits reconciling the source; edits during POST or GET stay recoverable.
      if (workspace.live && snapshot && copySnapshots.get(id) === snapshot) {
        try {
          if (await persistence.reload(id, snapshot)) delete history.value[id]
        } catch {
          workspace.assertSession(session)
          toast('Copy saved. Reload the original canvas to resolve its save status.')
        }
      }
      return copy
    } finally {
      if (!workspace.hasPendingMutation(key) && copySnapshots.get(id) === snapshot)
        copySnapshots.delete(id)
    }
  }
  async function uploadLibraryItem(file: File) {
    const isVideo = ['video/mp4', 'video/quicktime', 'video/webm'].includes(file.type)
    const error = isVideo ? (file.size > 50 * 1024 * 1024 ? 'Upload a video smaller than 50 MB.' : '') : photoFileError(file)
    if (error) throw new Error(error)
    if (!workspace.live) {
      const item = addLibraryItem(URL.createObjectURL(file), file.name.replace(/\.[^.]+$/, ''))
      if (isVideo) item.mediaType = 'video'
      return item
    }
    const session = workspace.sessionVersion
    const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
    workspace.assertSession(session)
    const digest = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
    const key = `asset:upload:${digest}:${JSON.stringify([file.name, file.type])}`
    const body = new FormData()
    body.append('file', file)
    body.append('clientMutationId', crypto.randomUUID())
    try {
      const { asset } = await workspace.mutate<{ asset: LibraryItem }>(key, isVideo ? '/api/assets/video' : '/api/assets', {
        method: 'POST',
        body,
      })
      workspace.assertSession(session)
      const existing = library.value.find((item) => item.id === asset.id)
      if (existing) return existing
      library.value.unshift(asset)
      return asset
    } catch (cause) {
      workspace.assertSession(session)
      if (cause instanceof ApiError && cause.code === 'storage_unavailable') throw cause
      if (workspace.hasPendingMutation(key) && !requiresReload(cause))
        throw new Error(`Could not confirm the upload of “${file.name}”. Select the same file again to retry.`, { cause })
      throw cause
    }
  }
  async function toggleAssetFavorite(id: string) {
    const session = workspace.sessionVersion
    const current = library.value.find((item) => item.id === id)
    if (!current) return
    if (!workspace.live) {
      current.favorite = !current.favorite
      return
    }
    const { asset } = await workspace.request<{ asset: LibraryItem }>(`/api/assets/${id}`, {
      method: 'PATCH',
      body: { favorite: !current.favorite },
    })
    workspace.assertSession(session)
    const index = library.value.findIndex((item) => item.id === id)
    if (index !== -1) library.value[index] = asset
  }

  async function cropLibraryItem(assetId: string, crop: ImageCrop): Promise<LibraryItem> {
    if (!workspace.live) throw new Error('Demo images are edited locally.')
    const session = workspace.sessionVersion
    const { asset } = await workspace.mutate<{ asset: LibraryItem }>(
      imageCropMutationKey(assetId, crop), `/api/assets/${encodeURIComponent(assetId)}/crop`, {
        method: 'POST', body: { crop, clientMutationId: crypto.randomUUID() },
      },
    )
    workspace.assertSession(session)
    const existing = library.value.find((item) => item.id === asset.id)
    if (existing) return existing
    library.value.unshift(asset)
    return asset
  }
  async function removeLibraryItemAsync(id: string) {
    const session = workspace.sessionVersion
    if (workspace.live) await workspace.request(`/api/assets/${id}`, { method: 'DELETE' })
    workspace.assertSession(session)
    removeLibraryItem(id)
  }

  const favorites = computed(() =>
    generations.value.flatMap((g) => g.takes.filter((t) => t.favorite && t.status === 'done')),
  )

  function project(id: string): Project | undefined {
    return projects.value.find((p) => p.id === id)
  }

  function findTake(takeId: string): { take: Take; generation: Generation } | null {
    for (const generation of generations.value) {
      const take = generation.takes.find((t) => t.id === takeId)
      if (take) return { take, generation }
    }
    return null
  }

  // Canvas history intentionally excludes billing and asynchronous take status.
  const history = ref<Record<string, { past: string[]; future: string[] }>>({})
  function snapshot(id: string) {
    const p = project(id)!
    return JSON.stringify({ nodes: p.nodes, edges: p.edges })
  }
  function checkpoint(id: string) {
    const h = (history.value[id] ??= { past: [], future: [] })
    const state = snapshot(id)
    if (h.past.at(-1) !== state) h.past = [...h.past.slice(-59), state]
    h.future = []
  }
  function travel(id: string, direction: 'past' | 'future') {
    const h = history.value[id]
    const state = h?.[direction].pop()
    if (!h || !state) return
    h[direction === 'past' ? 'future' : 'past'].push(snapshot(id))
    Object.assign(project(id)!, JSON.parse(state))
  }
  function updateDraft(id: string, nodeId: string, patch: Partial<Draft>) {
    const n = project(id)?.nodes.find((n) => n.id === nodeId)
    if (n?.type !== 'generator') return
    checkpoint(id)
    Object.assign(n.draft, patch)
    if (workspace.live) {
      if (patch.modelId !== undefined || patch.mode !== undefined) Object.assign(n.draft, normalizeModelDraft(n.draft, generationCapabilities.value))
    } else n.draft.durationS = Math.min(n.draft.durationS, videoModel(n.draft).maxDuration)
  }

  /* ------------------------------ projects ------------------------------- */

  function createProject(title?: string): Project {
    if (workspace.live) throw new Error('Use createProjectAsync in the live workspace.')
    const generator: GeneratorNode = {
      id: makeId('node'),
      type: 'generator',
      x: 120,
      y: 160,
      draft: defaultDraft(),
    }
    const created: Project = {
      id: makeId('proj'),
      title: title ?? `Untitled ${projects.value.length + 1}`,
      createdAt: Date.now(),
      nodes: [generator],
      edges: [],
      viewport: { x: 0, y: 0, scale: 1 },
    }
    projects.value.unshift(created)
    return projects.value[0]!
  }

  function renameProject(id: string, title: string) {
    const target = project(id)
    if (target && title.trim()) target.title = title.trim().slice(0, 160)
  }

  function deleteProject(id: string) {
    projects.value = projects.value.filter((p) => p.id !== id)
    generations.value = generations.value.filter((g) => g.projectId !== id || projects.value.some((p) => p.nodes.some((node) => node.type === 'take' && takePointers(node).some((take) => take.generationId === g.id))))
  }

  /* ------------------------------- canvas -------------------------------- */

  function addNode(projectId: string, node: CanvasNode) {
    checkpoint(projectId)
    project(projectId)?.nodes.push(node)
  }

  function moveNode(projectId: string, nodeId: string, x: number, y: number) {
    moveNodes(projectId, [{ id: nodeId, x, y }])
  }
  function moveNodes(projectId: string, positions: { id: string; x: number; y: number }[]) {
    const target = project(projectId)
    if (!target) return
    const moves = new Map(positions.filter(({ x, y }) => Number.isFinite(x) && Number.isFinite(y)).map(position => [position.id, position]))
    let changed = false
    const nodes = target.nodes.map(node => {
      const position = moves.get(node.id)
      if (!position || (position.x === node.x && position.y === node.y)) return node
      changed = true
      return { ...node, x: position.x, y: position.y }
    })
    // One synchronous recovery snapshot per pointer event, including both axes
    // and every selected node. No partially moved group can reach autosave.
    if (changed) target.nodes = nodes
  }

  function removeNodes(projectId: string, ids: string[]) {
    const target = project(projectId)
    if (!target || !target.nodes.some((n) => ids.includes(n.id))) return
    checkpoint(projectId)
    target.nodes = target.nodes.filter((n) => !ids.includes(n.id))
    target.edges = target.edges.filter((e) => !ids.includes(e.from) && !ids.includes(e.to))
    cleanGroups(target)
  }
  function removeNode(projectId: string, nodeId: string) {
    removeNodes(projectId, [nodeId])
  }

  function cleanGroups(target: Project) {
    const counts = new Map<string, number>()
    target.nodes.forEach((n) => {
      if (n.groupId) counts.set(n.groupId, (counts.get(n.groupId) ?? 0) + 1)
    })
    target.nodes.forEach((n) => {
      if (n.groupId && counts.get(n.groupId)! < 2) delete n.groupId
    })
  }
  function groupNodes(id: string, ids: string[], ungroup = false) {
    const target = project(id)
    if (!target) return []
    const groups = new Set(
      target.nodes
        .filter((n) => ids.includes(n.id))
        .map((n) => n.groupId)
        .filter(Boolean),
    )
    const members = target.nodes.filter(
      (n) => ids.includes(n.id) || (n.groupId && groups.has(n.groupId)),
    )
    if (
      ungroup
        ? !groups.size
        : members.length < 2 ||
          (groups.size === 1 && members.every((n) => n.groupId === members[0]?.groupId))
    )
      return members.map((n) => n.id)
    checkpoint(id)
    const groupId = makeId('group')
    members.forEach((n) => {
      if (ungroup) delete n.groupId
      else n.groupId = groupId
    })
    return members.map((n) => n.id)
  }
  function referenceHandles(projectId: string, exceptId?: string) {
    return canvasMentions(project(projectId)?.nodes ?? []).filter(item => item.nodeId !== exceptId).map(item => item.handle)
  }
  function pinTakeMention(projectId: string, nodeId: string, takeId: string, handle?: string) {
    const target = project(projectId), node = target?.nodes.find(item => item.id === nodeId)
    if (!target || node?.type !== 'take') return
    const name = handle ?? canvasMentions(target.nodes).find(item => item.nodeId === nodeId && item.takeId === takeId)?.handle
    if (!name || node.mentionHandles?.some(item => item.takeId === takeId)) return
    node.mentionHandles = [...(node.mentionHandles ?? []), { takeId, handle: name }]
  }
  function renameNode(id: string, nodeId: string, title: string) {
    const target = project(id), node = target?.nodes.find(n => n.id === nodeId)
    const name = title.trim().slice(0, 80)
    if (!target || !node || !name || (node.title ?? (node.type === 'reference' ? node.name : '')) === name) return
    checkpoint(id)
    const before = canvasMentions(target.nodes)
    // Freeze other results before renaming; their unsaved default names must not move.
    for (const item of before) if (item.takeId && item.nodeId !== node.id) pinTakeMention(id, item.nodeId, item.takeId, item.handle)
    const reserved = before.filter(item => item.nodeId !== node.id).map(item => item.handle)
    if (node.type === 'reference') {
      node.handle = uniqueHandle(name, reserved)
      node.name = name
    } else if (node.type === 'take') {
      const primaryTakeId = node.mentionHandles?.[0]?.takeId ?? node.takeId
      node.mentionHandles = takePointers(node).map((take, index) => {
        const handle = uniqueHandle(`${name}${take.takeId === primaryTakeId ? '' : `-take-${index + 1}`}`, reserved)
        reserved.push(handle)
        return { takeId: take.takeId, handle }
      }).sort((a, b) => Number(b.takeId === primaryTakeId) - Number(a.takeId === primaryTakeId))
    }
    node.title = name
    const after = new Map(canvasMentions(target.nodes).map(item => [mentionKey(item.nodeId, item.takeId), item.handle]))
    const changes = new Map(before.flatMap(item => {
      const renamed = after.get(mentionKey(item.nodeId, item.takeId))
      return renamed && renamed !== item.handle ? [[normalizeHandle(item.handle), renamed] as const] : []
    }))
    for (const generator of target.nodes) if (generator.type === 'generator')
      generator.draft.prompt = replaceMentions(generator.draft.prompt, changes)
  }
  function promptReferenceError(projectId: string, generatorId: string, prompt: string) {
    const target = project(projectId), aliases = canvasMentions(target?.nodes ?? [])
    for (const handle of mentionedHandles(prompt)) {
      const reference = aliases.find(item => normalizeHandle(item.handle) === normalizeHandle(handle))
      if (!reference) return `No reference named @${handle}`
      if (!target?.edges.some(edge => edge.from === reference.nodeId && edge.to === generatorId
        && (!reference.takeId || (edge.takeId ?? target.nodes.find((node): node is TakeNode => node.id === edge.from && node.type === 'take')?.takeId) === reference.takeId)))
        return `Connect @${handle} to use this reference`
    }
    return ''
  }
  function mentionReference(projectId: string, generatorId: string, referenceId: string, prompt: string, takeId?: string) {
    const target = project(projectId), generator = target?.nodes.find(n => n.id === generatorId)
    const reference = target?.nodes.find(n => n.id === referenceId)
    if (!target || generator?.type !== 'generator' || !reference || !sourceMedia(projectId, referenceId, takeId)) return false
    const selectedTake = reference.type === 'take' ? takeId ?? reference.takeId : undefined
    const connected = target.edges.some(edge => edge.from === referenceId && edge.to === generatorId
      && (!selectedTake || (edge.takeId ?? (reference.type === 'take' ? reference.takeId : undefined)) === selectedTake))
    if (!connected && connectionError(projectId, referenceId, generatorId, undefined, selectedTake)) return false
    checkpoint(projectId)
    if (selectedTake) pinTakeMention(projectId, referenceId, selectedTake)
    if (!connected && !connect(projectId, referenceId, generatorId, undefined, false, selectedTake)) return false
    generator.draft.prompt = prompt
    return true
  }
  function canvasMentionOptions(projectId: string, generatorId: string) {
    const target = project(projectId)
    return canvasMentions(target?.nodes ?? []).flatMap(alias => {
      const media = sourceMedia(projectId, alias.nodeId, alias.takeId, alias.handle)
      if (!media) return []
      const source = target?.nodes.find(node => node.id === alias.nodeId)
      const connected = !!target?.edges.some(edge => edge.from === alias.nodeId && edge.to === generatorId
        && (!alias.takeId || (edge.takeId ?? (source?.type === 'take' ? source.takeId : undefined)) === alias.takeId))
      return [{ ...media, name: source?.type === 'take' && takePointers(source).length > 1 ? `${media.name} · ${takePointers(source).findIndex(take => take.takeId === alias.takeId) + 1}` : media.name, id: mentionKey(alias.nodeId, alias.takeId), nodeId: alias.nodeId, takeId: alias.takeId,
        kind: 'canvas' as const, handle: alias.handle, connected,
        disabled: connected ? '' : connectionError(projectId, alias.nodeId, generatorId, undefined, alias.takeId) ?? '' }]
    }).sort((a, b) => Number(b.connected) - Number(a.connected))
  }
  function findAssetReference(projectId: string, generatorId: string, asset: Pick<MentionAsset, 'id' | 'kind' | 'characterVersionId'>, slot?: 'start' | 'end') {
    const target = project(projectId)
    const generator = target?.nodes.find((n) => n.id === generatorId)
    const candidates = (target?.nodes ?? []).filter(
      (n): n is ReferenceNode => n.type === 'reference'
        && (n.assetId === asset.id || (!workspace.live && asset.kind === 'image' && n.assetId === `image:${asset.id}`))
        && (n.assetKind ?? 'image') === asset.kind
        && n.characterVersionId === asset.characterVersionId,
    )
    return candidates.find((n) =>
        target?.edges.some((e) => e.from === n.id && e.to === generatorId && e.slot === slot),
      ) ?? candidates.sort((a, b) =>
        Math.hypot(a.x - (generator?.x ?? 0), a.y - (generator?.y ?? 0))
        - Math.hypot(b.x - (generator?.x ?? 0), b.y - (generator?.y ?? 0)),
      )[0]
  }
  function assetMentionOption(projectId: string, generatorId: string, asset: MentionAsset) {
    const target = project(projectId)
    const generator = target?.nodes.find((n) => n.id === generatorId)
    const existing = findAssetReference(projectId, generatorId, asset)
    const connected =
      !!existing &&
      !!target?.edges.some((e) => e.from === existing.id && e.to === generatorId)
    let disabled = ''
    if (!target || generator?.type !== 'generator') disabled = 'Generator not found.'
    else if (asset.kind === 'video' && (generator.draft.mode !== 'video' || !capabilitiesForModel(generationCapabilities.value, generator.draft).maxReferenceVideos))
      disabled = 'This model does not support video references.'
    else if (workspace.live && generator.draft.mode === 'video' && asset.kind === 'character' && !capabilitiesForModel(generationCapabilities.value, generator.draft).characterVideo)
      disabled = CHARACTER_VIDEO_REASON
    else if (workspace.live && !capabilitiesForModel(generationCapabilities.value, generator.draft).referenceModes.includes('images'))
      disabled = 'This model does not support reference images.'
    else if (!connected && !capabilitiesForModel(generationCapabilities.value, generator.draft).mixedFrames && target.edges.some((e) => e.to === generatorId && e.slot))
      disabled = 'Disconnect start/end frames to use character or image references.'
    else if (existing)
      disabled = connected ? '' : (connectionError(projectId, existing.id, generatorId) ?? '')
    else {
      const inputs = target.edges.filter((e) => e.to === generatorId)
      const clipCount = inputs.filter(edge => target.nodes.some(node => node.id === edge.from && node.type === 'reference' && node.assetKind === 'video')).length
      if (asset.kind === 'video' && clipCount >= (capabilitiesForModel(generationCapabilities.value, generator.draft).maxReferenceVideos ?? 0))
        disabled = 'This model does not have enough video reference slots.'
      const limit = referenceLimit(generator.draft)
      if (!capabilitiesForModel(generationCapabilities.value, generator.draft).mixedFrames && inputs.some((e) => e.slot))
        disabled = 'Disconnect start/end frames to use character or image references.'
      else if ((generator.draft.mode === 'video' && capabilitiesForModel(generationCapabilities.value, generator.draft).mixedFrames
        ? videoInputPlan([...generatorInputState(projectId, generatorId).inputs, { key: asset.id }]).inputs.length
        : inputs.length + 1) > limit)
        disabled = `This model accepts up to ${limit} references.`
    }
    return {
      id: asset.id,
      kind: asset.kind,
      name: asset.name,
      handle: existing
        ? referenceHandle(existing)
        : uniqueHandle(asset.handle, referenceHandles(projectId)),
      url: asset.url,
      mediaType: asset.kind === 'video' ? 'video' as const : 'image' as const,
      posterUrl: asset.posterUrl,
      connected,
      disabled,
      asset,
      nodeId: existing?.id,
    }
  }
  // Inserting a library mention pins its reference, connects it and edits the prompt in one undo.
  function mentionAsset(
    projectId: string,
    generatorId: string,
    asset: MentionAsset,
    text: string,
    range: { start: number; end: number },
  ) {
    const option = assetMentionOption(projectId, generatorId, asset)
    if (option.disabled) return { ok: false as const, error: option.disabled }
    const target = project(projectId)!
    const generator = target.nodes.find(
      (n): n is GeneratorNode => n.id === generatorId && n.type === 'generator',
    )!
    checkpoint(projectId)
    let node = target.nodes.find(
      (n): n is ReferenceNode => n.id === option.nodeId && n.type === 'reference',
    )
    if (!node) {
      const at = freePosition(projectId, generator.x - 304, generator.y, 208, 248)
      node = {
        id: makeId('node'),
        type: 'reference',
        assetId: asset.id,
        assetKind: asset.kind,
        ...(asset.posterUrl ? { posterUrl: asset.posterUrl } : {}),
        ...(asset.durationS !== undefined ? { durationS: asset.durationS } : {}),
        ...(asset.characterVersionId ? { characterVersionId: asset.characterVersionId } : {}),
        url: asset.url,
        name: asset.name,
        handle: option.handle,
        ...at,
      }
      target.nodes.push(node)
    }
    node.url = asset.url
    if (!option.connected) connect(projectId, node.id, generatorId, undefined, false)
    const inserted = insertMention(text, range, option.handle)
    generator.draft.prompt = inserted.text
    return { ok: true as const, ...inserted, nodeId: node.id }
  }
  function sourceMedia(projectId: string, nodeId: string, pinnedTakeId?: string, knownHandle?: string) {
    const node = project(projectId)?.nodes.find((n) => n.id === nodeId)
    if (workspace.live && node?.type === 'reference' && !node.assetId) return null
    if (node?.type === 'reference')
      return {
        id: node.id,
        url: node.url,
        name: node.title ?? node.name,
        handle: referenceHandle(node),
        mediaType: node.assetKind === 'video' ? 'video' as const : 'image' as const,
        posterUrl: node.posterUrl,
        durationS: node.durationS,
      }
    if (node?.type !== 'take') return null
    const selected = takePointer(node, pinnedTakeId)
    const found = selected && findTake(selected.takeId)
    if (!found || found.take.status !== 'done' || (workspace.live && !found.take.assetId)) return null
    const url = found.generation.draft.mode === 'image' ? found.take.previewUrl ?? found.take.url : found.take.posterUrl
    return url
      ? {
          id: node.id,
          handle: knownHandle ?? canvasMentions(project(projectId)?.nodes ?? []).find(item => item.nodeId === node.id && item.takeId === selected!.takeId)?.handle,
          url,
          mediaType: 'image' as const,
          posterUrl: null,
          durationS: undefined,
          name:
            node.title ??
            (found.generation.draft.mode === 'image' ? 'Image result' : 'Video still'),
        }
      : null
  }
  /** A generator continues from its latest usable result, never from its prompt.
   * Resolve this at interaction time; pending/failed outputs are not references. */
  function continuationSource(projectId: string, nodeId: string) {
    const target = project(projectId)
    const source = target?.nodes.find((node) => node.id === nodeId)
    if (!source || !target) return null
    if (source.type !== 'generator') return sourceMedia(projectId, source.id) ? source : null
    const outputIds = new Set(target.edges.filter((edge) => edge.from === source.id).map((edge) => edge.to))
    for (const node of [...target.nodes].reverse()) {
      if (node.type !== 'take' || !outputIds.has(node.id)) continue
      const pointer = [...takePointers(node)].reverse().find((take) => sourceMedia(projectId, node.id, take.takeId))
      // A new queued run may be selected while an older completed take remains
      // usable. Pin that result without changing the card's visible selection.
      if (pointer) return { ...node, ...pointer }
    }
    return null
  }
  function connectionLoops(edges: CanvasEdge[], fromId: string, toId: string) {
    const pending = [toId], seen = new Set<string>()
    while (pending.length) {
      const id = pending.pop()!
      if (id === fromId) return true
      if (seen.has(id)) continue
      seen.add(id)
      for (const edge of edges) if (edge.from === id) pending.push(edge.to)
    }
    return false
  }
  function connectionError(
    projectId: string,
    fromId: string,
    toId: string,
    slot?: 'start' | 'end',
    takeId?: string,
    ignoreEdgeId?: string,
  ) {
    const target = project(projectId)
    const to = target?.nodes.find((n) => n.id === toId)
    if (!target || !sourceMedia(projectId, fromId, takeId) || to?.type !== 'generator')
      return 'Connect an image or a finished result to a generator.'
    const source = target.nodes.find((node) => node.id === fromId)
    const caps = capabilitiesForModel(generationCapabilities.value, to.draft)
    if (workspace.live && to.draft.mode === 'video' && source?.type === 'reference' && source.assetKind === 'character' && !caps.characterVideo)
      return CHARACTER_VIDEO_REASON
    if (source?.type === 'reference' && source.assetKind === 'video') {
      if (slot) return 'Start and end frames must be images.'
      if (to.draft.mode !== 'video' || !(caps.maxReferenceVideos ?? 0)) return 'This model does not support video references.'
      const clips = target.edges.filter(edge => edge.to === toId && edge.id !== ignoreEdgeId && edge.from !== fromId && target.nodes.some(n => n.id === edge.from && n.type === 'reference' && n.assetKind === 'video'))
      if (clips.length >= (caps.maxReferenceVideos ?? 0)) return `This model accepts up to ${caps.maxReferenceVideos} video references.`
      const duration = clips.reduce((sum, edge) => { const clip = target.nodes.find(node => node.id === edge.from); return sum + (clip?.type === 'reference' ? clip.durationS ?? 0 : 0) }, source.durationS ?? 0)
      if (duration > 15) return 'Video references must total no more than 15 seconds.'
    }
    if (slot && source?.type === 'reference' && source.assetKind === 'character') return 'Use characters as references, not as start or end frames.'
    if (slot && to.draft.mode !== 'video')
      return 'Frame inputs are only available on video generators.'
    if (workspace.live && !caps.referenceModes.includes(slot ? 'start-end' : 'images'))
      return slot ? 'This model does not support start/end frames.' : 'This model does not support reference images.'
    if (connectionLoops(target.edges.filter(edge => edge.id !== ignoreEdgeId), fromId, toId)) return 'This connection would create a loop.'
    const selectedTakeId = source?.type === 'take' ? (takeId ?? source.takeId) : undefined
    const other = target.edges.filter((e) => e.to === toId && e.id !== ignoreEdgeId && !((slot && e.slot === slot)
      || (e.from === fromId && (source?.type === 'take' ? e.takeId ?? source.takeId : undefined) === selectedTakeId && Boolean(e.slot) !== Boolean(slot))))
    if (
      to.draft.mode === 'video' &&
      !caps.mixedFrames &&
      (slot ? other.some((e) => !e.slot) : other.some((e) => e.slot))
    )
      return 'Use references or start/end frames. Disconnect the other inputs first.'
    const limit = referenceLimit(to.draft)
    const candidate = [...other.filter(edge => !(edge.from === fromId && (source?.type === 'take' ? edge.takeId ?? source.takeId : undefined) === selectedTakeId && edge.slot === slot)),
      { id: 'candidate', from: fromId, to: toId, slot, ...(selectedTakeId ? { takeId: selectedTakeId } : {}) }]
    if ((to.draft.mode === 'video' ? generatorInputState(projectId, toId, candidate).count : candidate.length) > limit)
      return `This model accepts up to ${limit} references.`
    return null
  }
  function connect(
    projectId: string,
    fromId: string,
    toId: string,
    slot?: 'start' | 'end',
    record = true,
    pinnedTakeId?: string,
  ): boolean {
    const target = project(projectId)
    const source = target?.nodes.find((node) => node.id === fromId)
    const takeId = source?.type === 'take' ? (pinnedTakeId ?? source.takeId) : undefined
    if (!target || connectionError(projectId, fromId, toId, slot, takeId)) return false
    if (target.edges.some((e) => e.from === fromId && e.to === toId && e.slot === slot && (source?.type === 'take' ? e.takeId ?? source.takeId : undefined) === takeId))
      return false
    if (record) checkpoint(projectId)
    if (takeId) pinTakeMention(projectId, fromId, takeId)
    target.edges = target.edges.filter(
      (e) =>
        !(
          e.to === toId &&
          ((slot && e.slot === slot) ||
            (e.from === fromId && (source?.type === 'take' ? e.takeId ?? source.takeId : undefined) === takeId && Boolean(e.slot) !== Boolean(slot)))
        ),
    )
    target.edges.push({ id: makeId('edge'), from: fromId, to: toId, slot, ...(takeId ? { takeId } : {}) })
    return true
  }

  function reconnect(projectId: string, edgeId: string, toId: string, slot?: 'start' | 'end'): string | null {
    const target = project(projectId)
    const edge = target?.edges.find((item) => item.id === edgeId)
    if (!target || !edge) return 'This connection is no longer available.'
    if (edge.to === toId && edge.slot === slot) return null
    const source = target.nodes.find((node) => node.id === edge.from)
    const takeId = source?.type === 'take' ? edge.takeId ?? source.takeId : undefined
    const error = connectionError(projectId, edge.from, toId, slot, takeId, edge.id)
    if (error) return error
    if (target.edges.some((item) => item.id !== edge.id && item.to === toId && (slot
      ? item.slot === slot
      : item.from === edge.from && !item.slot && (source?.type === 'take' ? item.takeId ?? source.takeId : undefined) === takeId))) return 'This input is already connected.'
    checkpoint(projectId)
    edge.to = toId
    edge.slot = slot
    if (takeId) edge.takeId = takeId
    return null
  }

  function showTake(projectId: string, nodeId: string, takeId: string): boolean {
    const target = project(projectId)
    const node = target?.nodes.find((item) => item.id === nodeId)
    if (!target || node?.type !== 'take') return false
    const pointer = takePointer(node, takeId)
    if (!pointer || !findTake(pointer.takeId)) return false
    for (const edge of target.edges) if (edge.from === node.id && !edge.takeId) edge.takeId = node.takeId
    Object.assign(node, pointer)
    return true
  }

  function stepTake(projectId: string, nodeId: string, delta: number) {
    const node = project(projectId)?.nodes.find((item) => item.id === nodeId)
    if (node?.type !== 'take') return false
    const takes = takePointers(node).filter((take) => findTake(take.takeId))
    if (takes.length < 2) return false
    const at = takes.findIndex((take) => take.takeId === node.takeId)
    return showTake(projectId, nodeId, takes[(at + delta + takes.length) % takes.length]!.takeId)
  }

  function freePosition(id: string, x: number, y: number, w: number, h: number) {
    const target = project(id)!
    const rects = target.nodes.map((n) => ({
      x: n.x - 24,
      y: n.y - 52,
      ...nodeSize(
        n,
        n.type === 'take' ? findTake(n.takeId)?.generation.draft.aspect : undefined,
      ),
    }))
    for (let attempt = 0; attempt < 200; attempt++) {
      const rect = { x, y: y - 28, w: w + 48, h: h + 80 }
      const hit = rects.find((r) => intersects(rect, r))
      if (!hit) break
      y = hit.y + hit.h + 80
    }
    return { x, y }
  }
  function continueFrom(
    id: string,
    sourceId: string,
    mode: Mode,
    at?: { x: number; y: number },
    pinnedTakeId?: string,
  ) {
    const target = project(id)
    const source = target?.nodes.find((n) => n.id === sourceId)
    if (!source || !sourceMedia(id, sourceId, pinnedTakeId)) return null
    if (source.type === 'reference' && source.assetKind === 'video' && mode !== 'video') return null
    const aspect =
      source.type === 'take' ? findTake(pinnedTakeId ?? source.takeId)?.generation.draft.aspect : undefined
    const position =
      at ??
      freePosition(
        id,
        source.x + nodeSize(source, aspect).w + 96,
        source.y,
        GENERATOR_W,
        mode === 'video' ? 589 : 429,
      )
    const node = addGeneratorNode(id, position.x, position.y, mode)
    if (source.type === 'take') {
      const previous = findTake(pinnedTakeId ?? source.takeId)?.generation.draft
      if (previous?.mode === mode) node.draft = { ...previous, prompt: '', referenceId: null }
    }
    if (!connect(id, sourceId, node.id, undefined, false, pinnedTakeId)) {
      target!.nodes = target!.nodes.filter(item => item.id !== node.id)
      return null
    }
    return node
  }
  function restoreTakeNode(projectId: string, takeId: string, at: { x: number; y: number }) {
    const target = project(projectId)
    const found = findTake(takeId)
    if (!target || !found || found.generation.projectId !== projectId) return null
    const existing = target.nodes.find((n) => n.type === 'take' && takePointers(n).some((take) => take.takeId === takeId))
    if (existing) { showTake(projectId, existing.id, takeId); return existing }
    const size = takeBodySize(found.generation.draft.aspect)
    const node: TakeNode = {
      id: makeId('node'),
      type: 'take',
      takeId,
      generationId: found.generation.id,
      ...freePosition(projectId, at.x, at.y, size.w, size.h + 2),
    }
    addNode(projectId, node)
    const generatorId = found.generation.generatorId
    if (generatorId && target.nodes.some((n) => n.id === generatorId))
      target.edges.push({ id: makeId('edge'), from: generatorId, to: node.id })
    return node
  }
  function copyNodes(id: string, ids: string[]) {
    const target = project(id)!
    return JSON.stringify({
      nodes: target.nodes.filter((n) => ids.includes(n.id)),
      edges: target.edges.filter((e) => ids.includes(e.from) && ids.includes(e.to)),
    })
  }
  function pasteNodes(id: string, serialized: string, point: { x: number; y: number }) {
    let copied: { nodes: CanvasNode[]; edges: CanvasEdge[] }
    try {
      copied = JSON.parse(serialized)
    } catch {
      return []
    }
    if (
      !copied ||
      !Array.isArray(copied.nodes) ||
      !copied.nodes.length ||
      !Array.isArray(copied.edges)
    )
      return []
    const target = project(id)
    if (
      !target ||
      copied.nodes.length > 500 ||
      copied.nodes.some(
        (n) =>
          !n ||
          typeof n.id !== 'string' ||
          !Number.isFinite(n.x) ||
          !Number.isFinite(n.y) ||
          !['generator', 'reference', 'take'].includes(n.type) ||
          (n.type === 'generator' &&
            (!n.draft || !['image', 'video'].includes(n.draft.mode))) ||
          (n.type === 'reference' &&
            (typeof n.url !== 'string' ||
              typeof n.name !== 'string' ||
              (n.handle !== undefined && typeof n.handle !== 'string'))) ||
          (n.title !== undefined && typeof n.title !== 'string') ||
          (n.type === 'generator' && typeof n.draft?.prompt !== 'string') ||
          (n.type === 'take' && (!findTake(n.takeId) || (n.takes !== undefined && (!Array.isArray(n.takes) || !n.takes.length || n.takes.some((take) => !take || findTake(take.takeId)?.generation.id !== take.generationId))))),
      )
    )
      return []
    if (copied.nodes.some(node => node.type === 'take' && node.mentionHandles !== undefined && (!Array.isArray(node.mentionHandles)
      || node.mentionHandles.some(item => !item || typeof item.takeId !== 'string' || typeof item.handle !== 'string' || !/^[\p{L}\p{M}\p{N}_-]{1,48}$/u.test(item.handle))))) return []
    const originalIds = new Set(copied.nodes.map((n) => n.id))
    if (originalIds.size !== copied.nodes.length) return []
    copied.edges = copied.edges.filter(
      (e) => e && originalIds.has(e.from) && originalIds.has(e.to),
    )
    const reuse = new Map(copied.nodes.flatMap(node => {
      const found = node.type === 'reference' ? existingReference(target.nodes, node) : undefined
      return found ? [[node.id, found] as const] : []
    }))
    if (reuse.size === copied.nodes.length) return [...reuse.values()]
    checkpoint(id)
    const minX = Math.min(...copied.nodes.map((n) => n.x)),
      minY = Math.min(...copied.nodes.map((n) => n.y))
    const ids = new Map(copied.nodes.map((n) => [n.id, reuse.get(n.id)?.id ?? makeId('node')]))
    const groups = new Map<string, string>()
    let number = Math.max(
      0,
      ...target.nodes
        .filter((n) => n.type === 'generator')
        .map((n) => (n.type === 'generator' ? (n.number ?? 1) : 0)),
    )
    const nodes = copied.nodes.filter(n => !reuse.has(n.id)).map((n) => {
      if (n.groupId && !groups.has(n.groupId)) groups.set(n.groupId, makeId('group'))
      return {
        ...n,
        ...(n.type === 'generator' ? { number: ++number } : {}),
        id: ids.get(n.id)!,
        x: point.x + n.x - minX,
        y: point.y + n.y - minY,
        groupId: n.groupId ? groups.get(n.groupId) : undefined,
      }
    })
    const handles = new Map(copied.nodes.flatMap(node => {
      const found = reuse.get(node.id)
      return found && node.type === 'reference' ? [[referenceHandle(node), referenceHandle(found)]] : []
    }))
    const reserved = referenceHandles(id)
    const copiedMentions = canvasMentions(copied.nodes)
    for (const node of nodes) {
      if (node.type === 'take') {
        const oldId = copied.nodes.find(item => ids.get(item.id) === node.id)!.id
        node.mentionHandles = copiedMentions.filter(item => item.nodeId === oldId && item.takeId).map(item => {
          const handle = uniqueHandle(item.handle, reserved)
          reserved.push(handle); handles.set(normalizeHandle(item.handle), handle)
          return { takeId: item.takeId!, handle }
        })
        continue
      }
      if (node.type !== 'reference') continue
      const old = referenceHandle(node)
      node.handle = uniqueHandle(node.title ?? node.name, reserved)
      reserved.push(node.handle)
      handles.set(old, node.handle)
    }
    for (const node of nodes) {
      if (node.type === 'generator')
        node.draft.prompt = replaceMentions(node.draft.prompt, handles)
    }
    target.nodes.push(...nodes)
    target.edges.push(
      ...copied.edges.map((e) => ({
        ...e,
        id: makeId('edge'),
        from: ids.get(e.from)!,
        to: ids.get(e.to)!,
      })),
    )
    return [...reuse.values(), ...nodes]
  }

  function disconnect(projectId: string, edgeId: string) {
    const target = project(projectId)
    if (target) checkpoint(projectId)
    if (target) target.edges = target.edges.filter((e) => e.id !== edgeId)
  }

  function addReferenceNode(
    projectId: string,
    item: { id?: string; url: string; name: string; mediaType?: Mode; durationS?: number; posterUrl?: string | null },
    x: number,
    y: number,
  ) {
    const node: CanvasNode = {
      id: makeId('node'),
      type: 'reference',
      url: item.url,
      ...(item.id ? { assetId: item.id, assetKind: item.mediaType === 'video' ? 'video' as const : 'image' as const } : {}),
      ...(item.durationS !== undefined ? { durationS: item.durationS } : {}),
      ...(item.posterUrl ? { posterUrl: item.posterUrl } : {}),
      name: item.name,
      handle: uniqueHandle(item.name, referenceHandles(projectId)),
      x,
      y,
    }
    const existing = existingReference(project(projectId)?.nodes ?? [], node)
    if (existing) return existing
    addNode(projectId, node)
    return node
  }

  // Every placement path shares a durable asset's card, retaining its position.
  function placeReference(
    projectId: string,
    item: { id?: string; url: string; name: string; mediaType?: Mode; durationS?: number; posterUrl?: string | null },
    x: number,
    y: number,
    generatorId?: string,
    slot?: 'start' | 'end',
  ) {
    const existing = generatorId && item.id
      ? findAssetReference(projectId, generatorId, { id: item.id, kind: item.mediaType === 'video' ? 'video' : 'image' }, slot)
      : undefined
    const node = existing ?? addReferenceNode(projectId, item, x, y)
    if (generatorId) connect(projectId, node.id, generatorId, slot, !!existing)
    return node
  }

  function setSceneReferences(projectId: string, generatorId: string, items: LibraryItem[]): string | null {
    const target = project(projectId)
    const generator = target?.nodes.find(node => node.id === generatorId)
    if (!target || generator?.type !== 'generator' || generator.draft.mode !== 'video') return 'Choose a video generator.'
    const caps = capabilitiesForModel(generationCapabilities.value, generator.draft)
    const unique = [...new Map(items.map(item => [item.id, item])).values()]
    const nodes = [...target.nodes]
    const handles = referenceHandles(projectId)
    const chosen: ReferenceNode[] = []
    for (const item of unique) {
      const candidate: ReferenceNode = { id: makeId('node'), type: 'reference', assetId: item.id,
        assetKind: item.mediaType === 'video' ? 'video' : 'image', url: item.url, name: item.name,
        ...(item.durationS !== undefined ? { durationS: item.durationS } : {}), ...(item.posterUrl ? { posterUrl: item.posterUrl } : {}),
        handle: uniqueHandle(item.name, handles), x: generator.x - 304, y: generator.y + chosen.length * 288 }
      const existing = existingReference(nodes, candidate)
      const node = existing ?? candidate
      if (!existing) { nodes.push(node); handles.push(node.handle!) }
      chosen.push(node)
    }
    const chosenIds = new Set(chosen.map(node => node.id))
    const unchanged = target.edges.filter(edge => edge.to !== generatorId || (!edge.scene && !chosenIds.has(edge.from)))
    const incoming = unchanged.filter(edge => edge.to === generatorId)
    if (!caps.mixedFrames && incoming.some(edge => edge.slot) && chosen.length) return 'Disconnect start/end frames to use scene references.'
    if (incoming.length + chosen.length > referenceLimit(generator.draft)) return `This model accepts up to ${referenceLimit(generator.draft)} references.`
    const clipNodes = nodes.filter(node => node.type === 'reference' && node.assetKind === 'video')
    const clips = incoming.filter(edge => clipNodes.some(node => node.id === edge.from)).length + chosen.filter(node => node.assetKind === 'video').length
    if (clips > (caps.maxReferenceVideos ?? 0)) return 'This model does not have enough video reference slots.'
    const videoSeconds = [...incoming.map(edge => nodes.find(node => node.id === edge.from)), ...chosen]
      .reduce((sum, node) => sum + (node?.type === 'reference' && node.assetKind === 'video' ? node.durationS ?? 0 : 0), 0)
    if (videoSeconds > 15) return 'Video references must total no more than 15 seconds.'
    const edges = [...unchanged, ...chosen.map(node => ({ id: makeId('edge'), from: node.id, to: generatorId, scene: true }))]
    checkpoint(projectId)
    target.nodes = nodes
    target.edges = edges
    return null
  }

  function addGeneratorNode(
    projectId: string,
    x: number,
    y: number,
    mode: 'image' | 'video' = 'image',
  ) {
    const number =
      Math.max(
        0,
        ...(project(projectId)
          ?.nodes.filter((n) => n.type === 'generator')
          .map((n) => (n.type === 'generator' ? (n.number ?? 1) : 0)) ?? []),
      ) + 1
    const node: GeneratorNode = {
      id: makeId('node'),
      type: 'generator',
      number,
      draft: generatorDraft(mode),
      x,
      y,
    }
    addNode(projectId, node)
    return project(projectId)!.nodes.find((n) => n.id === node.id) as GeneratorNode
  }

  function connectedReferences(projectId: string, generatorId: string) {
    return (project(projectId)?.edges ?? [])
      .filter((e) => e.to === generatorId && !e.slot)
      .flatMap((e) => {
        const media = sourceMedia(projectId, e.from, e.takeId)
        return media ? [{ ...media, edgeId: e.id }] : []
      })
  }
  function hasVideoReferences(projectId: string, generatorId: string) {
    const target = project(projectId)
    return Boolean(target?.edges.some(edge => edge.to === generatorId && target.nodes.some(node => node.id === edge.from && node.type === 'reference' && node.assetKind === 'video')))
  }
  function videoQuoteKey(projectId: string, generatorId: string, includeRevision = true): string | null {
    const target = project(projectId)
    const node = target?.nodes.find((item): item is GeneratorNode => item.id === generatorId && item.type === 'generator')
    if (!workspace.live || !target || !node || !hasVideoReferences(projectId, generatorId)) return null
    return JSON.stringify([workspace.sessionVersion, projectId, generatorId, includeRevision ? target.revision : null, node.draft,
      target.edges.filter(edge => edge.to === generatorId).map(edge => {
        const source = target.nodes.find(item => item.id === edge.from)
        return [edge, source?.type === 'reference' ? [source.assetId, source.assetKind, source.characterVersionId] : source?.type === 'take' ? [source.takeId, source.generationId, source.takes] : null]
      }), billing.wallet?.discountPercent ?? 0])
  }
  async function refreshVideoQuote(projectId: string, generatorId: string, force = false) {
    const key = videoQuoteKey(projectId, generatorId)
    if (!key) return
    const existing = videoQuoteStates.value[generatorId]
    if (!force && existing?.key === key && existing.status === 'ready') return
    const pending = videoQuoteRequests.get(generatorId)
    if (pending) { await pending; return }
    const session = workspace.sessionVersion
    let requestedKey = key
    videoQuoteStates.value[generatorId] = { key, status: 'loading', quote: null }
    const request: Promise<void> = Promise.resolve().then(async () => {
      try {
        let inputsBeforeSave: string | null
        do {
          inputsBeforeSave = videoQuoteKey(projectId, generatorId, false)
          await persistence.flush(projectId)
          workspace.assertSession(session)
        } while (inputsBeforeSave !== videoQuoteKey(projectId, generatorId, false))
        const savedKey = videoQuoteKey(projectId, generatorId)
        if (!savedKey) return
        requestedKey = savedKey
        videoQuoteStates.value[generatorId] = { key: savedKey, status: 'loading', quote: null }
        const revision = project(projectId)?.revision
        const result = await workspace.request<{ quote: GenerationQuote; revision: number }>(`/api/projects/${projectId}/generation-quote`, {
          method: 'POST', body: { generatorId, expectedRevision: revision },
        })
        workspace.assertSession(session)
        if (videoQuoteKey(projectId, generatorId) !== savedKey) return
        if (result.revision !== revision) throw new Error('The saved canvas changed. Check the price again.')
        videoQuoteStates.value[generatorId] = { key: savedKey, status: 'ready', quote: result.quote }
      } catch (cause) {
        if (workspace.sessionVersion !== session || videoQuoteKey(projectId, generatorId) !== requestedKey) return
        videoQuoteStates.value[generatorId] = { key: requestedKey, status: 'error', quote: null,
          error: cause instanceof Error ? cause.message : 'Could not confirm the video reference price.' }
      } finally {
        if (videoQuoteRequests.get(generatorId) === request) videoQuoteRequests.delete(generatorId)
        const current = videoQuoteKey(projectId, generatorId)
        if (workspace.sessionVersion === session && current && current !== requestedKey) void refreshVideoQuote(projectId, generatorId)
      }
    })
    videoQuoteRequests.set(generatorId, request)
    await request
  }
  function generationQuote(projectId: string, generatorId: string) {
    const target = project(projectId)
    const node = target?.nodes.find((item): item is GeneratorNode => item.id === generatorId && item.type === 'generator')
    if (workspace.live && hasVideoReferences(projectId, generatorId)) {
      const cached = videoQuoteStates.value[generatorId]
      return cached?.status === 'ready' && cached.key === videoQuoteKey(projectId, generatorId) ? cached.quote : null
    }
    return node ? quoteGeneration(node.draft, node.draft.mode === 'video' ? generatorInputState(projectId, generatorId).count : target!.edges.filter((edge) => edge.to === generatorId).length,
      workspace.live ? billing.wallet?.discountPercent ?? 0 : 0) : null
  }
  function activeCount(projectId: string, generatorId: string) {
    return generations.value
      .filter((g) => g.projectId === projectId && g.generatorId === generatorId)
      .flatMap((g) => g.takes)
      .filter((t) => t.status === 'queued' || t.status === 'running').length
  }

  /* ----------------------------- generation ------------------------------ */

  function finishTake(take: Take, generation: Generation) {
    const draft = generation.draft
    if (Math.random() < FAIL_RATE) {
      take.status = 'failed'
      take.errorMessage = 'The model could not finish this take. Tokens returned.'
      credits.value += (generation.priceTokens ?? generation.priceCredits ?? 0) / generation.draft.count
      return
    }
    if (draft.mode === 'image') {
      take.url = mockImageUrl(take.id, draft.aspect)
      take.posterUrl = null
    } else {
      const video = mockVideo(take.id, draft.aspect)
      take.url = video.url
      take.posterUrl = video.posterUrl
    }
    take.status = 'done'
  }

  function simulate(generation: Generation) {
    const epoch = generationEpoch
    function schedule(callback: () => void, delay: number) {
      const timer = setTimeout(() => {
        simulationTimers.delete(timer)
        if (epoch === generationEpoch && !workspace.live) callback()
      }, delay)
      simulationTimers.add(timer)
    }
    for (const take of generation.takes) {
      const startDelay = 500 + Math.random() * 1200
      const renderTime =
        generation.draft.mode === 'image'
          ? 2200 + Math.random() * 2600
          : 4200 + Math.random() * 4800

      schedule(() => {
        if (take.status !== 'queued') return
        take.status = 'running'
        schedule(() => {
          if (take.status !== 'running') return
          finishTake(take, generation)
        }, renderTime)
      }, startDelay)
    }
  }

  /**
   * Generate from a generator node on the board. Creates the generation,
   * lays the take nodes out to the right of the generator and wires edges.
   */
  function generateFromNode(
    projectId: string,
    generatorId: string,
  ): { ok: true } | { ok: false; error: string } {
    if (workspace.live) return { ok: false, error: 'Generation is not enabled yet.' }
    const target = project(projectId)
    const generator = target?.nodes.find(
      (n): n is GeneratorNode => n.id === generatorId && n.type === 'generator',
    )
    if (!target || !generator) return { ok: false, error: 'Generator not found.' }

    const invalidInput = target.edges.filter(edge => edge.to === generatorId)
      .map(edge => connectionError(projectId, edge.from, generatorId, edge.slot, edge.takeId, edge.id)).find(Boolean)
    if (invalidInput) return { ok: false, error: invalidInput }
    const prompt = generator.draft.prompt.trim()
    if (!prompt && !target.edges.some((e) => e.to === generatorId))
      return { ok: false, error: 'Add a prompt or an image to get started.' }
    if (activeCount(projectId, generatorId))
      return {
        ok: false,
        error: 'This generator is already creating outputs.',
      }

    const limit =
      generator.draft.mode === 'image' ? imageModel(generator.draft).maxReferences : videoModel(generator.draft).maxReferences
    if (generatorInputState(projectId, generatorId).count > limit)
      return {
        ok: false,
        error: `This model supports up to ${limit} references. Remove extra references first.`,
      }
    const quote = generationQuote(projectId, generatorId)
    if (!quote) return { ok: false, error: 'Pricing is being confirmed for this model.' }
    const price = quote.totalTokens
    if (price > credits.value)
      return { ok: false, error: 'Not enough tokens for this generation.' }

    if (
      target.edges.some((e) => e.to === generatorId && e.slot === 'end') &&
      !capabilitiesForModel(generationCapabilities.value, generator.draft).mixedFrames &&
      !target.edges.some((e) => e.to === generatorId && e.slot === 'start')
    )
      return { ok: false, error: 'Add a start image before an end image.' }
    checkpoint(projectId)
    credits.value -= price

    const generationId = makeId('gen')
    const generation: Generation = {
      id: generationId,
      generatorId,
      projectId,
      createdAt: Date.now(),
      characterReferences: [...new Set(target.edges.filter((edge) => edge.to === generatorId).flatMap((edge) => {
        const source = target.nodes.find((node) => node.id === edge.from)
        return source?.type === 'reference' && source.assetKind === 'character' && source.assetId ? [source.assetId] : []
      }))],
      draft: {
        ...generator.draft,
        prompt,
        ...(generator.draft.mode === 'video' && generator.draft.trial
          ? { durationS: 4, videoQuality: '480p' as const }
          : {}),
      },
      priceCredits: price,
      priceTokens: price,
      takes: Array.from({ length: generator.draft.count }, () => ({
        id: makeId('take'),
        generationId,
        status: 'queued' as const,
        url: null,
        posterUrl: null,
        favorite: false,
      })),
    }

    generations.value.unshift(generation)

    const pointers = generation.takes.map((take) => ({ takeId: take.id, generationId }))
    const previous = [...target.nodes].reverse().find((node) => node.type === 'take' && target.edges.some((edge) => edge.from === generatorId && edge.to === node.id))
    if (previous?.type === 'take') appendTakes(previous, pointers, target.edges)
    else {
      const body = takeBodySize(generation.draft.aspect)
      const node: TakeNode = {
        id: makeId('node'), type: 'take', ...pointers[0]!, takes: pointers,
        ...freePosition(projectId, generator.x + nodeSize(generator).w + SPAWN_OFFSET, generator.y, body.w, body.h + 2),
      }
      target.nodes.push(node)
      target.edges.push({ id: makeId('edge'), from: generatorId, to: node.id })
    }

    simulate(generations.value[0]!)
    return { ok: true }
  }

  function prepareSilentTake(takeId: string): { ok: true; nodeId: string } | { ok: false; error: string } {
    const found = findTake(takeId)
    if (!found || found.take.status !== 'failed' || found.take.refusal !== 'sound' || found.generation.draft.mode !== 'video')
      return { ok: false, error: 'Only a sound refusal can be prepared without sound.' }
    const generation = found.generation, target = project(generation.projectId)
    if (!capabilitiesForModel(generationCapabilities.value, generation.draft).sound)
      return { ok: false, error: 'This model does not support generation without sound. Choose a supported video model.' }
    const generator = target?.nodes.find((node): node is GeneratorNode => node.type === 'generator' && node.id === generation.generatorId)
    if (!target || !generator) return { ok: false, error: 'Restore the original generator before preparing this take.' }
    if (activeCount(target.id, generator.id) || generations.value.some(job => job.generatorId === generator.id && job.takes.some(take => take.status === 'unknown')) || generationSubmissions.value[generator.id]?.status === 'submitting'
      || workspace.hasPendingMutation(`generation:${target.id}:${generator.id}`))
      return { ok: false, error: 'Wait for the current generation before preparing another take.' }
    const inputs = generation.referenceInputs
    if (!inputs) return { ok: false, error: 'This older take has no saved reference snapshot. Set up a new generator instead.' }
    // Never silently substitute today's references for those used by the refused run.
    for (const input of inputs) {
      const source = target.nodes.find(node => node.id === input.nodeId)
      const assetId = source?.type === 'reference' ? source.assetId : source?.type === 'take' && input.takeId ? findTake(input.takeId)?.take.assetId : undefined
      if (!source || assetId !== input.assetId || !sourceMedia(target.id, input.nodeId, input.takeId)
        || (source.type === 'reference' && source.characterVersionId !== input.characterVersionId))
        return { ok: false, error: 'An original reference is no longer available. Restore it before preparing this take.' }
    }
    const retainedEdges = target.edges.filter(edge => edge.to !== generator.id)
    if (inputs.some(input => connectionLoops(retainedEdges, input.nodeId, generator.id)))
      return { ok: false, error: 'This connection would create a loop.' }
    const aliases = canvasMentions(target.nodes), renamed = new Map<string, string>()
    for (const input of inputs) {
      const alias = aliases.find(item => item.nodeId === input.nodeId && item.takeId === input.takeId)
      if (input.handle && alias) renamed.set(normalizeHandle(input.handle), alias.handle)
    }
    checkpoint(target.id)
    generator.draft = { ...generation.draft, prompt: replaceMentions(generation.draft.prompt, renamed), sound: false, count: 1 }
    target.edges = retainedEdges
    target.edges.push(...inputs.map(input => ({ id: makeId('edge'), from: input.nodeId, to: generator.id,
      ...(input.slot ? { slot: input.slot } : {}), ...(input.scene ? { scene: true } : {}), ...(input.takeId ? { takeId: input.takeId } : {}) })))
    delete videoQuoteStates.value[generator.id]
    delete generationSubmissions.value[generator.id]
    // The price is re-derived from this draft; video-reference prices refresh via
    // the normal quote watcher. Generate remains a separate explicit user action.
    return { ok: true, nodeId: generator.id }
  }

  function retryTake(takeId: string): boolean {
    if (workspace.live) return false
    const found = findTake(takeId)
    if (!found || found.take.status !== 'failed') return false
    const { take, generation } = found
    const perTake = (generation.priceTokens ?? generation.priceCredits ?? 0) / generation.draft.count
    if (perTake > credits.value) return false
    credits.value -= perTake
    take.status = 'queued'
    take.url = null
    take.posterUrl = null
    take.errorMessage = undefined
    simulate({ ...generation, takes: [take] })
    return true
  }

  function toggleFavorite(takeId: string) {
    const found = findTake(takeId)
    if (!found || favoritePending.value[takeId]) return
    if (!workspace.live) { found.take.favorite = !found.take.favorite; return }
    const session = workspace.sessionVersion
    favoritePending.value[takeId] = true
    void workspace.request<{ generation: Generation }>(`/api/generations/${found.generation.id}/takes/${takeId}`, {
      method: 'PATCH', body: { favorite: !found.take.favorite },
    }).then((result) => {
      workspace.assertSession(session)
      const canonical = result.generation.takes.find((take) => take.id === takeId)
      const current = findTake(takeId)?.take
      if (canonical && current) current.favorite = canonical.favorite
      // Discard a poll begun before this acknowledgement, which may carry the old favorite.
      generationRequest++
      scheduleGenerationPoll()
    }).catch((cause) => {
      if (session === workspace.sessionVersion) toast.error(cause instanceof Error ? cause.message : 'Could not update favorite.')
    }).finally(() => { if (session === workspace.sessionVersion) delete favoritePending.value[takeId] })
  }

  /* ------------------------------- library ------------------------------- */

  function addLibraryItem(url: string, name: string) {
    library.value.unshift({
      id: makeId('lib'),
      url,
      name,
      createdAt: Date.now(),
    })
    return library.value[0]!
  }

  function removeLibraryItem(id: string) {
    library.value = library.value.filter((item) => item.id !== id)
  }

  /* -------------------------------- seed ---------------------------------- */

  function seed() {
    if (workspace.live) return
    if (projects.value.length > 0) return

    library.value = [
      {
        id: 'lib_seed_1',
        url: '/demo/forest-path.jpg',
        name: 'Forest textures',
        createdAt: Date.now() - 86_400_000,
      },
      {
        id: 'lib_seed_2',
        url: '/demo/forest-light.jpg',
        name: 'Morning light',
        createdAt: Date.now() - 172_800_000,
      },
      {
        id: 'lib_seed_3',
        url: '/demo/forest-life.jpg',
        name: 'Wild & still',
        createdAt: Date.now() - 259_200_000,
      },
    ]

    /* a seeded project with a reference wired into the generator and finished takes */
    const draft: Draft = {
      ...defaultDraft(),
      prompt:
        'Sunlight filtering through a quiet forest. Deep greens, soft morning haze, and a sense of stillness. Cinematic, natural, 35mm film.',
      aspect: '16:9',
      imageQuality: '2k',
      count: 2,
    }
    const generationId = makeId('gen')
    const takes: Take[] = Array.from({ length: 2 }, (_, i) => {
      const takeId = makeId('take')
      return {
        id: takeId,
        generationId,
        status: 'done' as const,
        url: i === 0 ? '/demo/forest-path.jpg' : '/demo/forest-life.jpg',
        posterUrl: null,
        favorite: i === 0,
      }
    })

    const generatorNode: GeneratorNode = {
      id: makeId('node'),
      type: 'generator',
      draft,
      x: 370,
      y: 160,
    }
    const referenceNode: CanvasNode = {
      id: makeId('node'),
      type: 'reference',
      url: library.value[1]!.url,
      name: library.value[1]!.name,
      x: 60,
      y: 230,
    }
    const seedBody = takeBodySize(draft.aspect)
    const takeNodes: TakeNode[] = takes.map((take, i) => ({
      id: makeId('node'),
      type: 'take',
      takeId: take.id,
      generationId,
      x: generatorNode.x + GENERATOR_W + SPAWN_OFFSET,
      y: 130 + i * (seedBody.h + 2 + 60),
    }))
    const edges: CanvasEdge[] = [
      { id: makeId('edge'), from: referenceNode.id, to: generatorNode.id },
      ...takeNodes.map((n) => ({
        id: makeId('edge'),
        from: generatorNode.id,
        to: n.id,
      })),
    ]

    projects.value.push({
      id: 'proj_seed_1',
      title: 'Into the quiet',
      createdAt: Date.now() - 3_600_000,
      nodes: [generatorNode, referenceNode, ...takeNodes],
      edges,
      viewport: { x: 0, y: 0, scale: 1 },
    })

    generations.value.push({
      id: generationId,
      projectId: 'proj_seed_1',
      createdAt: Date.now() - 3_600_000,
      draft: { ...draft },
      priceCredits: priceCredits(draft),
      takes,
    })
  }

  return {
    generationCapabilities,
    generationSubmissions,
    generationPollError,
    favoritePending,
    generationBlocked,
    generateFromNodeAsync,
    refreshGenerations,
    toggleAssetFavorite,
    live,
    hydrateLive,
    resetPrivate,
    resetDemoTokens,
    createProjectAsync,
    deleteProjectAsync,
    uploadLibraryItem,
    cropLibraryItem,
    removeLibraryItemAsync,
    saveStates,
    reloads,
    reloadProject,
    keepProjectCopy,
    retryProjectSave: persistence.retry,
    history,
    checkpoint,
    travel,
    updateDraft,
    credits,
    projects,
    generations,
    library,
    favorites,
    project,
    findTake,
    createProject,
    renameProject,
    deleteProject,
    addNode,
    moveNode,
    moveNodes,
    removeNode,
    removeNodes,
    groupNodes,
    renameNode,
    mentionReference,
    canvasMentionOptions,
    assetMentionOption,
    mentionAsset,
    promptReferenceError,
    sourceMedia,
    continuationSource,
    showTake,
    stepTake,
    reconnect,
    connectionError,
    freePosition,
    continueFrom,
    restoreTakeNode,
    copyNodes,
    pasteNodes,
    activeCount,
    connect,
    disconnect,
    addReferenceNode,
    placeReference,
    addGeneratorNode,
    setSceneReferences,
    connectedReferences,
    generationQuote,
    hasVideoReferences,
    videoQuoteKey,
    videoQuoteStates,
    refreshVideoQuote,
    generatorInputState,
    tokens,
    generateFromNode,
    retryTake,
    prepareSilentTake,
    toggleFavorite,
    addLibraryItem,
    removeLibraryItem,
    seed,
  }
})
