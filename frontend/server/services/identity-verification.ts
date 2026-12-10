import { createHash, randomUUID } from 'node:crypto'
import type postgres from 'postgres'
import { z } from 'zod'
import type { VerificationState } from '../../app/entities/identity/types'
import { getDb } from '../utils/db'
import { assertAccountActive } from './account-policy'
import { fail, lockOwner, type Db } from './media'
import { replayReceipt } from './mutation-receipts'
import { mockKycaidProvider } from './identity/kycaid-mock'

type VerificationRow = { status: 'pending' | 'approved' | 'rejected'; session_id: string; approved_at: Date | string | null }
const mutationSchema = z.object({ clientMutationId: z.string().regex(/^[A-Za-z0-9_-]{8,120}$/) }).strict()
const sessionPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export function mockVerificationEnabled() {
  return process.env.VELA_KYC_MODE === 'mock' && ['development', 'test'].includes(process.env.NODE_ENV ?? '')
}
function requireMock() {
  if (!mockVerificationEnabled()) fail(503, 'verification_unavailable', 'Identity verification is not available yet.')
}
async function state(db: Db, ownerId: string): Promise<VerificationState> {
  const [row] = await db<VerificationRow[]>`SELECT status, session_id, approved_at FROM identity_verifications WHERE owner_id = ${ownerId}`
  const enabled = mockVerificationEnabled()
  return { status: row?.status ?? 'not_started', mode: enabled ? 'mock' : 'unavailable', provider: 'mock', emulatedProvider: 'kycaid',
    sessionId: row?.session_id ?? null, approvedAt: row?.approved_at ? new Date(row.approved_at).getTime() : null,
    canStart: enabled && (!row || row.status === 'rejected'), canCreateReal: enabled && row?.status === 'approved', isMock: true }
}
export async function getIdentityVerification(ownerId: string) {
  await assertAccountActive(getDb(), ownerId)
  return state(getDb(), ownerId)
}
export async function assertRealCharacterVerification(db: Db, ownerId: string) {
  await assertAccountActive(db, ownerId)
  if (!(await state(db, ownerId)).canCreateReal)
    fail(403, 'identity_verification_required', 'Verify your identity before creating or using a real-person character.')
}
function parseMutation(input: unknown) {
  const result = mutationSchema.safeParse(input)
  if (!result.success) fail(400, 'invalid_verification_request', 'Use a unique request ID to continue verification.')
  return result.data
}
async function mutate(ownerId: string, scope: string, input: unknown, sessionId: string | null,
  operation: (tx: postgres.TransactionSql) => Promise<void>) {
  requireMock()
  const request = parseMutation(input)
  const fingerprint = createHash('sha256').update(JSON.stringify({ scope, sessionId })).digest('hex')
  return getDb().begin(async tx => {
    await lockOwner(tx, ownerId)
    await assertAccountActive(tx, ownerId)
    const [receipt] = await tx`SELECT fingerprint, reply, created_at > now() - interval '7 days' AS replayable
      FROM mutation_receipts WHERE owner_id = ${ownerId} AND scope = ${scope} AND client_mutation_id = ${request.clientMutationId}`
    if (receipt) {
      if (receipt.fingerprint !== fingerprint) fail(409, 'mutation_id_reused', 'This request ID was already used for another verification request.')
      replayReceipt(receipt.reply, receipt.replayable)
      // A replay never starts a new attempt and cannot regress an approved UI to an old pending snapshot.
      return state(tx, ownerId)
    }
    await operation(tx)
    const reply = await state(tx, ownerId)
    await tx`INSERT INTO mutation_receipts(owner_id, scope, client_mutation_id, fingerprint, reply)
      VALUES (${ownerId}, ${scope}, ${request.clientMutationId}, ${fingerprint}, ${tx.json(reply as unknown as postgres.JSONValue)})`
    return reply
  })
}
export async function startIdentityVerification(ownerId: string, input: unknown) {
  return mutate(ownerId, 'identity:start', input, null, async tx => {
    const current = await state(tx, ownerId)
    if (current.status === 'approved' || current.status === 'pending') return
    const [attempts] = await tx`SELECT count(*)::int AS count FROM identity_verification_events
      WHERE owner_id = ${ownerId} AND event = 'started' AND created_at > now() - interval '24 hours'`
    if (Number(attempts?.count ?? 0) >= 5) fail(429, 'verification_rate_limited', 'Too many verification attempts. Try again tomorrow.')
    const id = randomUUID()
    await tx`INSERT INTO identity_verifications(owner_id, provider, status, session_id, provider_applicant_id)
      VALUES (${ownerId}, 'mock', 'pending', ${id}, ${mockKycaidProvider.applicantId(ownerId)}) ON CONFLICT (owner_id) DO UPDATE
      SET status = 'pending', session_id = excluded.session_id, approved_at = NULL, updated_at = now()`
    await tx`INSERT INTO identity_verification_events(id, owner_id, session_id, provider, event)
      VALUES (${randomUUID()}, ${ownerId}, ${id}, 'mock', 'started')`
  })
}
/** Development simulator. The server fixture chooses the result, never request status/owner fields. */
export async function completeMockIdentityVerification(ownerId: string, sessionId: string, input: unknown) {
  if (!sessionPattern.test(sessionId)) fail(404, 'not_found', 'Verification session not found.')
  return mutate(ownerId, 'identity:mock-complete', input, sessionId, async tx => {
    const current = await state(tx, ownerId)
    if (current.sessionId !== sessionId) fail(404, 'not_found', 'Verification session not found.')
    if (current.status !== 'pending') return
    const [applicant] = await tx`SELECT provider_applicant_id FROM identity_verifications WHERE owner_id = ${ownerId} AND session_id = ${sessionId}`
    const decision = await mockKycaidProvider.decision(applicant!.provider_applicant_id, sessionId)
    const result = decision === 'approved' ? 'approved' : 'rejected'
    await tx`UPDATE identity_verifications SET status = ${result}, approved_at = ${result === 'approved' ? new Date() : null}, updated_at = now()
      WHERE owner_id = ${ownerId} AND session_id = ${sessionId}`
    await tx`INSERT INTO identity_verification_events(id, owner_id, session_id, provider, event)
      VALUES (${randomUUID()}, ${ownerId}, ${sessionId}, 'mock', ${result})`
  })
}
