import { createHash, randomUUID } from 'node:crypto'
import { createError } from 'h3'
import { z } from 'zod'
import type postgres from 'postgres'
import { LEGAL_RELEASE, type LegalRelease } from '../../app/entities/legal/release'
import { LEGAL_LINKS } from '../../app/entities/legal/routes'
import type { LegalAcceptanceMode, LegalAcceptanceStatus, AdminLegalHistoryResponse } from '../../app/entities/legal/acceptance'
import { getDb } from '../utils/db'
import type { LegalRequestContext } from '../utils/legal-context'
import { assertAccountActive, isAdminUser } from './account-policy'

export type LegalReleaseInput = LegalRelease
type Db = postgres.Sql | postgres.TransactionSql
type ReleaseRow = { id: string; version: string; content_hash: string; status: 'draft' | 'published';
  snapshot_json: string; acceptance_statement: string }

function fail(statusCode: number, code: string, statusMessage: string): never {
  throw createError({ statusCode, statusMessage, data: { code } })
}
const acceptanceSchema = z.object({ version: z.string().min(1).max(128),
  contentHash: z.string().regex(/^[0-9a-f]{64}$/), accepted: z.literal(true) }).strict()

/** Server-only release injection supports isolated tests, never a request field. */
export function legalReleaseDescriptor(release: LegalReleaseInput = LEGAL_RELEASE) {
  if (!release.version || release.version.length > 128 || !['draft', 'published'].includes(release.status)
    || release.locale !== 'en' || !release.statement || release.statement.length > 4000
    || (release.effectiveAt !== null && !Number.isFinite(Date.parse(release.effectiveAt)))
    || (release.status === 'published' && (release.effectiveAt === null || Date.parse(release.effectiveAt) > Date.now()))
    || Object.keys(release.documents).length !== LEGAL_LINKS.length
    || LEGAL_LINKS.some(link => !release.documents[link.id]?.title || !Array.isArray(release.documents[link.id].sections)))
    fail(503, 'legal_release_invalid', 'The legal release is not configured correctly')
  const snapshot = JSON.stringify(release)
  if (Buffer.byteLength(snapshot, 'utf8') > 1024 * 1024)
    fail(503, 'legal_release_invalid', 'The legal release is too large')
  const contentHash = createHash('sha256').update(snapshot).digest('hex')
  return { snapshot, contentHash, dto: { version: release.version, contentHash, status: release.status,
    effectiveAt: release.effectiveAt, locale: release.locale, statement: release.statement,
    documents: LEGAL_LINKS.map(link => ({ id: link.id, title: release.documents[link.id].title, path: link.path })) } }
}

export function legalAcceptanceMode(release: LegalReleaseInput = LEGAL_RELEASE): LegalAcceptanceMode | null {
  if (release.status === 'published') return 'terms_acceptance'
  return process.env.VELA_LEGAL_PREVIEW_ENABLED === 'true' && process.env.NODE_ENV !== 'production' ? 'draft_acknowledgement' : null
}

async function ensureRelease(db: Db, release: LegalReleaseInput, descriptor: ReturnType<typeof legalReleaseDescriptor>): Promise<ReleaseRow> {
  await db`INSERT INTO legal_releases(id, version, content_hash, status, effective_at, locale, acceptance_statement, snapshot_json)
    VALUES (${randomUUID()}, ${release.version}, ${descriptor.contentHash}, ${release.status}, ${release.effectiveAt},
      ${release.locale}, ${release.statement}, ${descriptor.snapshot}) ON CONFLICT (version) DO NOTHING`
  const [row] = await db<ReleaseRow[]>`SELECT id, version, content_hash, status, snapshot_json, acceptance_statement
    FROM legal_releases WHERE version = ${release.version}`
  // Version reuse fails closed, including deployment mistakes. Never rewrite a historical snapshot.
  if (!row || row.content_hash !== descriptor.contentHash || row.snapshot_json !== descriptor.snapshot)
    fail(503, 'legal_release_conflict', 'This legal version has different archived content; publish a new version')
  return row
}

async function statusFor(db: Db, userId: string, release: LegalReleaseInput, descriptor: ReturnType<typeof legalReleaseDescriptor>, row: ReleaseRow): Promise<LegalAcceptanceStatus> {
  const mode = legalAcceptanceMode(release)
  const [acceptance] = mode ? await db`SELECT accepted_at FROM legal_acceptances
    WHERE user_id = ${userId} AND release_id = ${row.id} AND mode = ${mode}` : []
  return { required: mode !== null && !acceptance, mode, release: descriptor.dto,
    acceptedAt: acceptance ? new Date(acceptance.accepted_at).toISOString() : null }
}

export async function getLegalStatus(userId: string, release: LegalReleaseInput = LEGAL_RELEASE) {
  const db = getDb()
  await assertAccountActive(db, userId)
  const descriptor = legalReleaseDescriptor(release)
  const row = await ensureRelease(db, release, descriptor)
  return statusFor(db, userId, release, descriptor, row)
}

export async function assertLegalAcceptance(userId: string, release: LegalReleaseInput = LEGAL_RELEASE): Promise<void> {
  // Draft documents do not become a binding clickwrap merely by logging in.
  if (!legalAcceptanceMode(release)) return
  const status = await getLegalStatus(userId, release)
  if (status.required) fail(403, 'legal_acceptance_required', 'Reload Vela to review and confirm the current legal documents.')
}

export async function acceptLegalRelease(userId: string, input: unknown, context: LegalRequestContext, release: LegalReleaseInput = LEGAL_RELEASE) {
  const parsed = acceptanceSchema.safeParse(input)
  if (!parsed.success) fail(400, 'invalid_legal_acceptance', 'Confirm the displayed version and content with accepted set to true')
  const mode = legalAcceptanceMode(release)
  if (!mode) fail(409, 'legal_acceptance_unavailable', 'This draft is not open for acceptance')
  const descriptor = legalReleaseDescriptor(release)
  if (parsed.data.version !== release.version || parsed.data.contentHash !== descriptor.contentHash)
    fail(409, 'legal_release_changed', 'The legal documents have changed; review the current version')
  return getDb().begin(async tx => {
    // Serialize with block/revoke actions using the same account lock as other mutations.
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`
    await assertAccountActive(tx, userId)
    const row = await ensureRelease(tx, release, descriptor)
    await tx`INSERT INTO legal_acceptances(id, user_id, release_id, version, content_hash, release_status, mode,
      ip_address, ip_source, user_agent, device_type, browser, os)
      VALUES (${randomUUID()}, ${userId}, ${row.id}, ${release.version}, ${descriptor.contentHash}, ${release.status}, ${mode},
        ${context.ipAddress}, ${context.ipSource}, ${context.userAgent}, ${context.device.type}, ${context.device.browser}, ${context.device.os})
      ON CONFLICT (user_id, release_id, mode) DO NOTHING`
    return statusFor(tx, userId, release, descriptor, row)
  })
}

export async function getLegalSnapshotJson(hash: string): Promise<string> {
  if (!/^[0-9a-f]{64}$/.test(hash)) fail(404, 'not_found', 'Legal release not found')
  const [row] = await getDb()`SELECT snapshot_json FROM legal_releases WHERE content_hash = ${hash}`
  if (!row) fail(404, 'not_found', 'Legal release not found')
  return row.snapshot_json as string
}

export async function getLegalSnapshot(hash: string) {
  return JSON.parse(await getLegalSnapshotJson(hash)) as LegalReleaseInput
}

export async function getLegalHistory(actorId: string, targetId: string): Promise<AdminLegalHistoryResponse> {
  const db = getDb()
  if (!isAdminUser(actorId)) fail(403, 'not_admin', 'Administrator access is required')
  await assertAccountActive(db, actorId)
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(targetId)) fail(404, 'not_found', 'Account not found')
  const [target] = await db`SELECT id FROM app_users WHERE id = ${targetId}`
  if (!target) fail(404, 'not_found', 'Account not found')
  const rows = await db`SELECT a.*, host(a.ip_address) AS ip, r.acceptance_statement
    FROM legal_acceptances a JOIN legal_releases r ON r.id = a.release_id
    WHERE a.user_id = ${targetId} ORDER BY a.accepted_at DESC, a.id DESC LIMIT 101`
  return { acceptances: rows.slice(0, 100).map(row => ({ id: row.id as string, userId: row.user_id as string,
    version: row.version as string, contentHash: row.content_hash as string, mode: row.mode as LegalAcceptanceMode,
    acceptedAt: new Date(row.accepted_at).toISOString(), ipAddress: row.ip as string | null, ipSource: 'socket' as const,
    userAgent: row.user_agent as string, device: { type: row.device_type as LegalRequestContext['device']['type'],
      browser: row.browser as string, os: row.os as string }, statement: row.acceptance_statement as string })),
  truncated: rows.length > 100 }
}
