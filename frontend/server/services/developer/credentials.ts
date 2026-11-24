import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { getDb } from '../../utils/db'
import { fail, lockOwner } from '../media'
import { assertAccountActive } from '../account-policy'
import { assertLegalAcceptance } from '../legal'

export const SCOPES = ['models:read', 'balance:read', 'projects:read', 'assets:read', 'generations:quote'] as const
export type Scope = typeof SCOPES[number]
export const TOKEN_PATTERN = /^vela_pat_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}_[A-Za-z0-9_-]{43}$/
const inputSchema = z.object({ name: z.string().trim().min(1).max(80), scopes: z.array(z.enum(SCOPES)).min(1).max(5),
  expiresInDays: z.number().int().min(1).max(90) }).strict()
const digest = (token: string) => createHash('sha256').update(token).digest('hex')
function metadata(row: Record<string, any>) {
  return { id: row.id, name: row.name, scopes: row.scopes, createdAt: row.created_at,
    expiresAt: row.expires_at, revokedAt: row.revoked_at, lastUsedAt: row.last_used_at }
}
/** Called only after verified Clerk session authentication by management routes. */
export async function createCredential(ownerId: string, input: unknown) {
  const parsed = inputSchema.safeParse(input)
  if (!parsed.success) fail(400, 'invalid_credential', 'Provide a name, supported scopes and a 1-90 day expiry.')
  await assertLegalAcceptance(ownerId)
  return getDb().begin(async tx => {
    await lockOwner(tx, ownerId)
    await assertAccountActive(tx, ownerId)
    const [count] = await tx`SELECT count(*)::int AS total,
      count(*) FILTER (WHERE revoked_at IS NULL AND expires_at > now())::int AS active
      FROM developer_credentials WHERE owner_id = ${ownerId}`
    if (count!.active >= 10 || count!.total >= 100) fail(429, 'credential_limit', 'Credential limit reached.')
    const id = randomUUID()
    const token = `vela_pat_${id}_${randomBytes(32).toString('base64url')}`
    const [row] = await tx`INSERT INTO developer_credentials(id, owner_id, name, token_hash, scopes, expires_at)
      VALUES (${id}, ${ownerId}, ${parsed.data.name}, ${digest(token)}, ${[...new Set(parsed.data.scopes)]},
        now() + ${parsed.data.expiresInDays} * interval '1 day') RETURNING *`
    return { credential: metadata(row!), token }
  })
}
export async function listCredentials(ownerId: string) {
  const rows = await getDb()`SELECT id, name, scopes, created_at, expires_at, revoked_at, last_used_at
    FROM developer_credentials WHERE owner_id = ${ownerId} ORDER BY created_at DESC, id LIMIT 100`
  return { credentials: rows.map(metadata) }
}
export async function revokeCredential(ownerId: string, id: string) {
  if (!z.string().uuid().safeParse(id).success) fail(404, 'not_found', 'Credential not found.')
  const [row] = await getDb()`UPDATE developer_credentials SET revoked_at = coalesce(revoked_at, now())
    WHERE id = ${id} AND owner_id = ${ownerId} RETURNING id`
  if (!row) fail(404, 'not_found', 'Credential not found.')
  return { revoked: true, id }
}
/** Exact-length opaque token; one indexed hash lookup, no secret caches or logs. */
export async function authenticateCredential(token: string, scope: Scope) {
  if (token.length !== 89 || !TOKEN_PATTERN.test(token)) fail(401, 'invalid_token', 'Invalid or expired API credential.')
  const db = getDb()
  const [row] = await db`SELECT id, owner_id, scopes FROM developer_credentials
    WHERE token_hash = ${digest(token)} AND revoked_at IS NULL AND expires_at > now()`
  if (!row) fail(401, 'invalid_token', 'Invalid or expired API credential.')
  await assertAccountActive(db, row.owner_id)
  await assertLegalAcceptance(row.owner_id)
  if (!row.scopes.includes(scope)) fail(403, 'insufficient_scope', 'This credential does not grant the required scope.')
  // Conditional UPSERT is atomic even when different API keys race on this owner.
  const [usage] = await db`INSERT INTO developer_api_usage(owner_id, window_start, requests)
    VALUES (${row.owner_id}, date_trunc('minute', now()), 1)
    ON CONFLICT (owner_id) DO UPDATE SET window_start = EXCLUDED.window_start,
      requests = CASE WHEN developer_api_usage.window_start = EXCLUDED.window_start THEN developer_api_usage.requests + 1 ELSE 1 END
    WHERE developer_api_usage.window_start <> EXCLUDED.window_start OR developer_api_usage.requests < 60 RETURNING requests`
  if (!usage) fail(429, 'rate_limited', 'API request limit reached. Retry after 60 seconds.')
  // Recheck expiry/revocation at admission after policy/rate checks; in-flight reads may finish.
  const [active] = await db`UPDATE developer_credentials SET last_used_at = now()
    WHERE id = ${row.id} AND revoked_at IS NULL AND expires_at > now() RETURNING id`
  if (!active) fail(401, 'invalid_token', 'Invalid or expired API credential.')
  return { id: row.owner_id as string }
}
