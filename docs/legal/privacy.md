# Privacy notice

> **Draft — not yet in effect.**
> Working documents for review. The operator, contact details and launch territories are not final. These drafts do not establish a live payment service, worldwide model availability or an agreement you have accepted.

Version: 2026-11-24-draft-2

What the current Vela implementation processes, why it does so, and the decisions still needed before launch.

<!-- Generated from frontend/app/entities/legal/documents.ts. Edit that source, then run pnpm legal:export. -->

## 1. Who is responsible

The proposed operator and controller is [LEGAL ENTITY NAME], [REGISTERED ADDRESS], [COUNTRY]. Privacy contact: [PRIVACY EMAIL]. Any required EU/UK representative and data-protection officer details must be added after the operating entity and launch scope are confirmed.

For account administration, service security and our own transaction records, Vela determines the processing purposes. Where an agency uses Vela to process people’s data on its instructions, the agency may be the controller and Vela its processor under an agreed data-processing addendum. Each provider’s role depends on the applicable contract and processing purpose. This notice alone is not a signed processor agreement.

This draft describes the implementation reviewed on 24 November 2026. It is not a claim that all production privacy processes, contracts or international transfer arrangements have been completed.

## 2. Information involved

| Information | Examples and source |
| --- | --- |
| Account and sign-in | Account identifier, email, display name and authentication/session information, supplied by you or the sign-in provider. |
| Projects and references | Prompts, canvas layouts, reference images, character photos and notes, reference approvals and saved versions that you submit. |
| Generation activity | Selected model and settings, references sent with a request, provider request identifiers, status, error details and returned images or videos. |
| Wallet and administration | Token grants, reservations and charges, simulated purchases, discounts, account restrictions and administrator audit records. Real card data is not collected by the current checkout. |
| Legal confirmations | Your authenticated account identifier, document version and text hash, confirmation statement, server-recorded time, network address visible to the server, and browser user-agent information. Device type, browser and operating system are inferred from that reported user agent and are not verified device identity. |
| Technical and support data | Request and security information handled by the application and hosting/sign-in providers; information you choose to include in a support or rights request. Production log fields and retention remain to be finalised. |
| Browser drafts | Unsaved editor data stored on your device to recover work, including prompts, notes and reference identifiers. |

## 3. Purposes and legal bases

Where European or similar data-protection law applies, the legal basis depends on the purpose and our role. We do not treat use of the service as consent to every processing activity.

| Purpose | Proposed basis where applicable |
| --- | --- |
| Create an account, save work and fulfil requested generations | Performance of our contract with an individual customer; documented customer instructions for processing on behalf of an agency. The agency establishes its own lawful basis for the people depicted. |
| Account security, abuse prevention and service reliability | Legitimate interests balanced against individual rights, or a specific legal obligation where applicable. |
| Billing, tax, dispute and compliance records | Contract and applicable legal obligations; legitimate interests for proportionate claim handling. Paid billing is not yet live. |
| Evidence of legal confirmation | Legitimate interests in demonstrating which text a user explicitly confirmed and handling disputes, subject to applicable law. Draft acknowledgement is recorded separately from acceptance of published terms; no advertising consent is inferred. |
| Optional publicity, non-essential tracking or new sensitive-data uses | Separate permission or consent where required. These activities are not authorised merely by accepting general service terms. |

## 4. Who receives information

A generation sends the prompt, selected references and necessary settings to the provider for that model. Providers can involve infrastructure, moderation and safety services. Access is not necessarily limited to the generative model itself. Authorised staff may also need access for a support request, security investigation or legal obligation.

Vela does not currently operate a public gallery or sell customer content. We may disclose information where legally required or necessary to protect rights and safety. Any business transfer involving personal data would remain subject to applicable safeguards and notice requirements.

Authorised administrators can inspect legal-confirmation history for support, audit and dispute handling. We do not collect hardware serial numbers, precise location or a cross-site device fingerprint for this record. A browser user agent and network address can be shared or changed and do not prove the identity of a physical device.

| Service | Purpose and current qualification |
| --- | --- |
| Clerk | Authentication and session security. Account identity information is involved; reference photos and biometric materials must not be placed in authentication metadata. |
| AWS / configured storage host | Storage and delivery of project media when cloud storage is enabled. Local development can instead store files locally. Production region, backup configuration and retention must be confirmed. |
| BytePlus ModelArk | Image/video inference when the selected model is enabled. Commercial permissions, permitted territories and the applicable processing/transfer arrangements require confirmation before launch. |
| Voplica and its processing chain | Inference, run history and safety checks when enabled. Its terms identify moderation services and possible human review. The integration does not establish that isolated “Trusted” compute is selected. |
| Payment processor | None connected in the current simulated checkout. The live processor and data it receives must be disclosed before real payments begin. |

- [Clerk privacy policy](https://clerk.com/legal/privacy)
- [AWS data privacy information](https://aws.amazon.com/compliance/data-privacy-faq/)
- [BytePlus service-specific terms](https://docs.byteplus.com/en/docs/legal/docs-service-specific-terms)
- [Voplica privacy policy](https://voplica.com/privacy-policy)
- [Voplica terms and moderation disclosures](https://voplica.com/terms-of-use)

## 5. Training and private content

Vela does not use your private uploads or outputs to train its own models. The current product stores references and sends selected material for inference; it does not train a personal face model.

BytePlus’s standard ModelArk terms and Voplica’s private-content policy contain restrictions on training without separate permission. The applicable account settings, optional data programmes and contracts must still be confirmed. Those restrictions do not mean zero retention, no moderation, no operational processing or no human access. We will not silently enrol customer content in an optional training programme.

## 6. Portraits and sensitive information

A photograph can identify a person. Using a photograph is not automatically the same as processing biometric data for unique identification; the purpose and technology matter. Character cards currently organise images and notes and do not verify identity, age or consent.

If a provider requires identity or liveness verification, that separate flow can involve biometric processing. Such a flow is not currently implemented in Vela, and verified real-person video generation through ModelArk is not yet supported. An ordinary photo upload does not verify identity or establish provider permission. Before introducing verification, we must explain the provider, purpose, information collected, retention and required consent or other lawful basis. Do not upload identification documents into ordinary reference fields.

Agencies must give the people depicted appropriate information, establish a lawful basis and obtain permissions required for AI transformation and intended publication. A person depicted in material can contact [PRIVACY EMAIL] even if they do not hold a Vela account.

## 7. Where processing happens

Sign-in, storage, inference and safety services may process data in different countries. Clerk documents US hosting; Voplica describes US and other processing locations. Choosing an EU storage region does not keep every generation or authentication request in the EU.

The final operator must identify the production locations and put in place the transfer safeguards required for the relevant data and countries, such as adequacy decisions or appropriate contractual safeguards with any necessary supplementary measures. This draft does not assert that every required agreement has already been executed. Contact [PRIVACY EMAIL] for the final transfer information once available.

## 8. Retention and deletion

The production retention schedule is not yet approved. We must define retention by purpose, avoid keeping data indefinitely by default and account for legal obligations, disputes and security holds. The table below states current implementation limits, not a completed production deletion commitment.

| Data | Current implementation |
| --- | --- |
| Project media | Deletion may be refused while projects, saved versions or active requests depend on an asset. Once deletion is accepted, the asset is hidden from normal use. Eligible unreferenced media can be purged by a maintenance task after a seven-day grace period; that task is not yet an automatic deletion guarantee. |
| Projects, prompts and records | No complete account-erasure workflow or approved expiry schedule yet covers all database records, token ledgers and administrator audits. A deletion request needs review across these systems. |
| Legal-confirmation evidence | Kept separately from editable profile data to preserve the original confirmation. The production retention period and controlled erasure process must be established according to applicable obligations and dispute needs; no indefinite-retention entitlement is claimed. |
| Provider copies | Temporary Voplica reference cleanup is attempted after terminal requests. Provider run history, outputs, safety holds and ModelArk task records have separate retention; deleting an item in Vela does not prove every provider copy has been erased. |
| Browser recovery drafts | Remain until acknowledged saving, explicit discard, applicable account-change/sign-out cleanup, or browser storage removal. There is no time-based expiry. |
| Backups and operational logs | Production retention, access and deletion propagation must be established before launch. |

## 9. Security

The application checks ownership before delivering private media and uses authenticated access to project records. Cloud storage can use private S3 objects and encryption at rest. Uploaded images are normalised and embedded image metadata is removed by the current image pipeline.

These safeguards are not end-to-end encryption and do not eliminate every security risk. Providers must be able to process content to perform requested generations. Keep sensitive information out of prompts when it is not needed, and secure any device that stores local drafts.

## 10. Your requests and choices

Depending on applicable law, you may have rights to access, correct, delete or obtain a copy of personal data; restrict or object to processing; withdraw consent for consent-based processing; and complain to a competent data-protection authority. Withdrawal does not undo processing that was lawful before it.

Send a request to [PRIVACY EMAIL]. We may ask for proportionate information to verify the requester and protect other people’s data. We will respond within the applicable legal period and explain any lawful restriction or extension. The contact channel and operating procedure must be established before this draft is adopted.

For content processed on an agency’s instructions, we may need to work with that agency to resolve the request. Downloading an output is not a complete personal-data export, and deleting a Clerk sign-in identity alone does not delete all Vela records.

## 11. Children and automated decisions

The proposed service is restricted to adults aged 18 or older. We do not intend to collect children’s data. Contact the privacy address if a child has submitted data or is depicted in material that violates our policy.

Generation providers may automatically screen requests and reject content. The current Vela implementation does not establish an automated decision system for legal or similarly significant decisions about people. You may request review of an account restriction through the support contact.

## 12. Browser storage and notice updates

The separate browser-storage notice describes sign-in technology and local recovery drafts. Material changes to purposes, recipients or sensitive-data processing must be explained before they are introduced, with consent where required. The effective date and previous versions must be available when this notice becomes final.

- [Cookies & browser storage](cookies.md)
