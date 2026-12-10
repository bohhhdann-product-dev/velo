import { z } from 'zod'
import { getDb } from '../../utils/db'
import { idSchema } from '../../utils/project-validation'
import { fail } from '../media'
import { balances } from '../billing'
import { getAccountPolicy } from '../account-policy'
import { imageModelIds } from '../../../app/entities/studio/generation'
import { generationCapabilities } from '../generation/config'
import { quoteSavedGeneration } from '../generations'
import type { Scope } from './credentials'

const pageSchema = z.object({ limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(10000).default(0) }).strict()
function page(input: unknown) {
  const value = pageSchema.safeParse(input)
  if (!value.success) fail(400, 'invalid_page', 'Use limit 1-50 and offset 0-10000.')
  return value.data
}
function paged<T>(rows: T[], limit: number, offset: number) {
  return { items: rows.slice(0, limit), nextOffset: rows.length > limit ? offset + limit : null }
}
export function operationScope(method: string, path: string): Scope {
  if (method === 'GET' && path === 'models') return 'models:read'
  if (method === 'GET' && path === 'balance') return 'balance:read'
  if (method === 'GET' && (path === 'projects' || /^projects\/[a-zA-Z0-9_-]{1,128}\/generators$/.test(path))) return 'projects:read'
  if (method === 'GET' && path === 'assets') return 'assets:read'
  if (method === 'POST' && /^projects\/[a-zA-Z0-9_-]{1,128}\/generation-quote$/.test(path)) return 'generations:quote'
  fail(404, 'not_found', 'API operation not found.')
}
/** All owners come from credential authentication, never from an input or MCP argument. */
export async function developerOperation(ownerId: string, method: string, path: string, query: unknown, body?: unknown) {
  operationScope(method, path)
  const db = getDb()
  if (path === 'models') {
    const policy = await getAccountPolicy(db, ownerId)
    const catalog = generationCapabilities()
    const ids = [...imageModelIds(catalog), ...catalog.videoModels].filter(id => policy.nsfwEnabled || id !== 'h3-eros-max')
    return { models: ids.map(id => ({ id, mode: imageModelIds(catalog).includes(id) ? 'image' : 'video',
      ...catalog.modelSettings?.[id] })), generationDispatchAvailable: false }
  }
  // Unlike the Studio wallet bootstrap, this read never grants welcome/demo funds.
  if (path === 'balance') return { ...await balances(db, ownerId), unit: 'vela_token' }
  if (method === 'POST') {
    const projectId = idSchema.parse(path.split('/')[1])
    return { ...await quoteSavedGeneration(ownerId, projectId, body), dispatchAvailable: false, consumesTokens: false }
  }
  const { limit, offset } = page(query)
  if (path === 'projects') {
    const rows = await db`SELECT id, title, revision, updated_at AS "updatedAt"
      FROM projects WHERE owner_id = ${ownerId} AND deleted_at IS NULL ORDER BY updated_at DESC, id LIMIT ${limit + 1} OFFSET ${offset}`
    return paged(rows, limit, offset)
  }
  if (path === 'assets') {
    // No source keys, provider URLs, signed URLs, prompts, embeddings, or binary data.
    const rows = await db`SELECT id, left(name, 240) AS name, kind, mime_type AS "mimeType", width, height,
      size_bytes::float8 AS "sizeBytes", created_at AS "createdAt" FROM assets
      WHERE owner_id = ${ownerId} AND deleted_at IS NULL ORDER BY created_at DESC, id LIMIT ${limit + 1} OFFSET ${offset}`
    return paged(rows, limit, offset)
  }
  const projectId = path.split('/')[1]!
  // One statement gives revision, existence and the bounded page the same MVCC snapshot.
  // The scalar aggregate preserves existing projects with no generators or an empty page.
  const [project] = await db`SELECT revision, (
      SELECT coalesce(jsonb_agg(page.item ORDER BY page.position), '[]'::jsonb)
      FROM (
        SELECT jsonb_build_object('id', node->>'id', 'modelId', node->'draft'->>'modelId',
          'mode', node->'draft'->>'mode') AS item, position
        FROM jsonb_array_elements(projects.board->'nodes') WITH ORDINALITY AS n(node, position)
        WHERE node->>'type' = 'generator'
        ORDER BY position LIMIT ${limit + 1} OFFSET ${offset}
      ) AS page
    ) AS generators
    FROM projects WHERE id = ${projectId} AND owner_id = ${ownerId} AND deleted_at IS NULL`
  if (!project) fail(404, 'not_found', 'Project not found.')
  return { ...paged(project.generators, limit, offset), revision: project.revision }
}
