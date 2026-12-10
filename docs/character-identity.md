# Character identity and local KYC

Character creation starts at `/characters/new`, after ordinary account sign-in. Verification is not a registration requirement.

## Research basis

The reference product uses **KYCAID** for backend-backed creator verification and also has a separate Studio UI prototype. Vela adopts the account-level server state, applicant reuse and server-owned decision principle. It does not trust a browser-only approval or copy the broader creator agreement/moderation programme.

KYCAID's [form integration guide](https://docs.kycaid.com/guides/form-integration) distinguishes browser form-completion messages from server verification callbacks and describes retrying with the existing applicant. Its [Forms API](https://docs.kycaid.com/objects/forms) treats attempt limits as provider configuration. The current Vela simulator is not a live KYCAID integration: it does not create a hosted KYCAID form, receive a real signed webhook or fetch real applicant data.

## Two creation paths

- **AI character:** the user explicitly declares that the references depict a fictional AI character. The saved kind is `ai`, with `declared_ai` provenance. This is a declaration, not automated proof that an uploaded face is synthetic.
- **Real person:** the user verifies their account before building a character from their own photos. The saved kind is `real`, with `real_person` provenance. One account approval is reused for subsequent characters; creating a second character does not start another verification.

The kind cannot be switched after creation. Existing characters without a kind are treated as real-person characters. Known real-person source assets cannot be relabelled as AI inputs by creating a different character. Generic image uploads are not a face-identification system, and an account check does not establish that every subsequently uploaded photograph depicts that account owner.

## Development provider

The current integration is deliberately a **mock of the KYCAID decision flow**. It collects no passport, identity-document photograph, selfie, biometric template or date of birth, and sends no verification request to an external provider.

Set `VELA_KYC_MODE=mock` only for local development. The mock endpoints require an authenticated active account with current legal acceptance, and session start/completion additionally require a direct loopback request. `NODE_ENV=production` disables mock verification even if the environment flag or a previously approved mock database row exists.

Run the normal database migrations before starting the development server. Migration `025_identity_verification.sql` adds account-level status, a stable mock applicant ID and an append-only session event history. Failed attempts can be retried; an approved account reuses its approval. The simulator permits at most five new attempts per account in 24 hours. Set `VELA_KYC_MOCK_RESULT=rejected` to exercise refusal and retry; the default is `approved`. This setting belongs to the server, not a browser request.

In the connected app, the database preserves approval across reloads and sign-ins. The separate secret-free demo keeps its simulated approval only in the current browser page session; it never writes a real account's verification.

The UI shows the test status, starts a pending session, and exposes an explicit action to finish the simulated verification. The server determines the result. Client-supplied owner IDs or approval outcomes do not establish verification. `canCreateReal` is the effective capability; a stored status string alone must not unlock the builder.

## API contract

All responses below contain `{ verification }`. The verification object includes `status`, `mode`, `provider`, `emulatedProvider`, `sessionId`, `approvedAt`, `canStart`, `canCreateReal` and `isMock`.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/identity/verification` | Read the current account's status and effective capability. |
| POST | `/api/identity/verification/sessions` | Start or resume that account's verification session. Body: `clientMutationId`. |
| POST | `/api/identity/verification/sessions/:id/mock-complete` | Finish the local simulation. Body: `clientMutationId`; never an approval result. |

Creating an AI character supplies `kind: "ai"` and `aiDeclarationAccepted: true`. Creating a real-person character supplies `kind: "real"` and requires effective verification. Retried requests retain their original mutation identity; uncertain outcomes must not create another character or session.

## Generation permission remains separate

Mock KYC is neither real identity verification nor provider portrait authorization. It does not enable real-person Seedance video, register a `LivenessFace`/AIGC library, establish a likeness release, or bypass model moderation. Existing generation restrictions apply to both character kinds. See [ModelArk identity readiness](modelark-identity-readiness.md).

Known real-person references are checked before new generation and audio requests reserve tokens, and again before queued jobs can submit to a provider. Already-submitted jobs can finish ingesting their results. Generated images, videos, audio variants and new crops inherit the real-person marker from their source. The migration backfills existing character assets and reconstructable generation/audio descendants. Historical crops did not record their source, so those old copies cannot be classified retrospectively; unclassified uploads remain a declaration-based limitation, not verified synthetic evidence.

Before connecting a real KYC provider, replace the mock adapter and completion route with the provider's server-verified lifecycle, complete privacy/retention and account binding, and separately implement the portrait authorization required by each generation provider. Production must never treat development mock approvals as those real results.

## Verification

The integrated server suite passed **192 tests with zero skipped** on a disposable PostgreSQL database. It covers authenticated HTTP routes, legal/blocked-account checks, genuine loopback enforcement, production denial, concurrent starts, replay, refused attempts, immutable kind, asset lineage, and blocking new generation/audio dispatch before spending while allowing already-submitted results to finish.

Mounted UI regressions cover both creation paths, approval reuse, unavailable/refused states, account changes, lost responses and navigation retries. Studio, live persistence, locale, typecheck and production build checks also pass. Native Chrome verified the two choices, disabled real-person continuation before approval, explicit simulated completion, opening both builders and reusing the approval for another real-person character. The final built demo was also checked in the light theme. These browser passes used the isolated demo; persistence is verified separately by the backend tests. The connected local app's Clerk session had expired, so an authenticated native reload check remains unverified. No external KYC or paid generation was called.
