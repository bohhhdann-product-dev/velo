# ModelArk portrait reference readiness

Vela currently blocks character references in Seedance video generation. Local photo approval, a generated still, a valid inference key, and a successful account read do not establish the person's provider authorization. The existing read-only account client does not register assets or verify identities. See [ModelArk setup](modelark-setup.md#real-people-in-videos).

The documented real-person flow requires `CreateVisualValidateSession`, the person's completion of BytePlus H5 verification, and server-side `GetVisualValidateResult`. Vela would then bind the returned `LivenessFace` group to that person's character. A browser callback alone must not mark the person verified. Account access and applicable terms must also be confirmed by the account owner. This human verification is the external step that implementation and fixture tests cannot complete. [Real-human verification guide](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/guide-preview.md).

Virtual portraits use a separate AIGC library. Its guide excludes images resembling a real person's likeness and requires the applicable creation rights and authorization. A still generated from a real person's reference must not automatically be relabeled virtual to bypass verification. Vela does not yet store the provenance and provider identity binding needed to choose the correct library. [Virtual portrait guide](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/private-virtual-avatar-library-guide-preview.md).

The remaining engineering work can be implemented without paid inference:

1. Add explicit identity/provenance records and a verification session/result flow, with owner checks and server-confirmed group binding.
2. Add a separate mutating asset adapter and a reusable registration table keyed by owner, immutable local image, and portrait group. Track creation attempts, leases, pending/active/refused states, and cleanup. Keep the diagnostic client read-only.
3. Supply a short-lived signed HTTPS URL to an owned image. `CreateAsset` requires an externally reachable URL, does not accept base64, and must be polled until `Active` before an `asset://` reference is used. Private storage can remain private. [CreateAsset API](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/create-asset-api.md).
4. Use the worker's existing preparation stage before its paid submission marker. Pending registration releases the worker lease; a lost create response requires reconciliation before another create. Preserve image roles, actionable refusal messages, and the existing token-hold lifecycle.
5. Retain registrations while any copied result, saved reference, or active job still uses the image. Cover reuse, pending/refused/timeout states, lost responses, ownership, and retirement with provider fixtures and isolated database tests.

Keep registration disabled by default as a separate provider lifecycle feature. Enable it only after the identity path, account permissions, and resource lifecycle have been verified. Do not remove the existing character-to-Seedance gate merely because keys or read permissions work. This note records the integration boundary; it does not certify an account's entitlement, quota, or portrait readiness.
