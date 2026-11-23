import type { LegalDocumentId } from './routes'

export const LEGAL_VERSION = '2026-11-24-draft-2'
export const LEGAL_DRAFT_NOTE = 'Working documents for review. The operator, contact details and launch territories are not final. These drafts do not establish a live payment service, worldwide model availability or an agreement you have accepted.'

export type LegalDocumentData = {
  title: string
  summary: string
  sections: Array<{
    id: string
    title: string
    paragraphs?: string[]
    bullets?: string[]
    table?: { headers: string[]; rows: string[][] }
    links?: Array<{ label: string; href: string }>
  }>
}

export const LEGAL_DOCUMENTS: Record<LegalDocumentId, LegalDocumentData> = {
  terms: {
    title: 'Terms of service',
    summary: 'The proposed agreement for using Vela to organise references and create images and videos.',
    sections: [
      {
        id: 'operator', title: '1. Who provides Vela',
        paragraphs: [
          'Vela is a creative studio operated by [LEGAL ENTITY NAME], registered in [COUNTRY], registration number [REGISTRATION NUMBER], at [REGISTERED ADDRESS]. Contact: [SUPPORT EMAIL]. These details must be completed before these terms take effect.',
          '“You” means the account holder or, when the account is used for an organisation, the organisation you are authorised to represent. “We” means the operator identified above. “Materials” means prompts, references and other content you submit; “outputs” means results returned for your generation requests.',
          'These terms, the Acceptable Use Policy and the Tokens, Payments & Refunds Policy form the proposed service agreement. The Privacy Notice explains personal-data processing; acknowledging it is not blanket consent to every kind of processing. Any signed enterprise agreement or data-processing addendum takes priority on the matters it specifically covers.',
          'These pages are currently drafts. Where the preview asks you to acknowledge them, Vela records that acknowledgement separately from acceptance of an effective agreement. Viewing a page alone is not acceptance. A published agreement will require a separate explicit confirmation of its effective version.',
        ],
      },
      {
        id: 'service', title: '2. What the studio offers',
        paragraphs: [
          'Vela lets you organise private projects on a canvas, upload reference images, assemble character reference cards, write prompts and, when enabled, request image or video generation from third-party models. You can save and download supported results. Features and model settings available to your account are shown in the studio.',
          'A character card organises reference material. It is not an identity certificate, proof of a person’s consent or a guarantee of consistent likeness. Vela does not promise automatic publishing to social networks, campaign performance, virality, exclusive outputs or a particular creative result.',
          'Preview features may be incomplete. We may change features, retire a model or limit capacity for security, legal or operational reasons. We will give reasonable notice of material changes where practicable and preserve any refund or other remedy required by law.',
        ],
      },
      {
        id: 'eligibility', title: '3. Accounts and eligibility',
        paragraphs: [
          'The proposed service is for people aged 18 or older who can enter into this agreement. You must provide accurate account information, protect your sign-in credentials and tell us promptly about suspected unauthorised access. Each person must use their own authorised account; an agency’s permission to act for a client does not permit sharing sign-in credentials.',
          'If you act for an agency, client or other organisation, you confirm that you have authority to accept these terms and use its materials. You remain responsible for the instructions and content submitted through your account, except to the extent an incident is our responsibility under applicable law.',
          'We may request proportionate evidence of age, identity, rights or authority where needed for a feature or a legal or provider requirement. Ordinary sign-in does not establish that a person or their likeness has been verified.',
        ],
      },
      {
        id: 'availability', title: '4. Models and regional availability',
        paragraphs: [
          'A model can be offered only where its provider permits the intended use and where Vela is authorised to supply it. Our international launch plans do not mean every model is available in every country. Do not bypass location restrictions or provider access controls.',
          'At draft date, commercial platform permissions are still being confirmed. BytePlus currently restricts Model Services in the United States; Vela must confirm and enforce the applicable territories before enabling that service for customers. No worldwide availability commitment is made in this draft.',
          'When you request a generation, the selected provider receives the prompt, selected references and settings necessary to process it. Model-specific restrictions must be disclosed before use. A provider may reject a request, impose verification requirements or experience delays. We remain responsible for our own obligations to you; provider involvement does not remove statutory consumer remedies.',
        ],
      },
      {
        id: 'materials', title: '5. Your materials and people’s likenesses',
        paragraphs: [
          'You retain your existing rights in materials you submit. You must have the rights and permissions needed for Vela and its providers to process those materials and for your intended use of the result. Public availability of a photograph does not by itself grant permission to create a synthetic depiction of its subject.',
          'For an identifiable person, obtain permission appropriate to the proposed use, including AI transformation, disclosure to generation and safety providers, and the intended publication or commercial distribution. If you act for a client, your agreement with the client must cover this activity. Keep evidence of the scope and duration of permission and provide proportionate evidence when reasonably requested.',
          'A reference approval button or administrator-enabled feature is not a model release. Do not submit intimate material, identification documents or other sensitive information unless the relevant feature expressly supports that purpose and all necessary safeguards and permissions are in place.',
        ],
      },
      {
        id: 'licence', title: '6. Permission needed to run the service',
        paragraphs: [
          'You give us a non-exclusive permission to store, copy, format, transmit and display your materials and outputs to provide the features you request, maintain security, address support requests and comply with law. We may enable our service providers to do those activities on our behalf or under their disclosed service terms. This permission is limited to those purposes and to the period reasonably needed for them, including applicable retention obligations.',
          'This permission does not give us a right to sell your private content, publish it in a public gallery or use it in advertising. Separate permission would be needed for those uses. Vela does not use your private uploads or outputs to train its own models. Provider processing, including safety review and any separately authorised data programmes, is described in the Privacy Notice.',
        ],
      },
      {
        id: 'outputs', title: '7. Using generated results',
        paragraphs: [
          'As between you and Vela, we do not claim ownership of your outputs. To the extent we receive transferable rights in an output, we pass those rights to you for permitted use. This does not transfer rights belonging to other people or override restrictions disclosed for the selected model.',
          'You may use outputs for personal or commercial projects where the selected model permits it and you have the necessary underlying rights. Copyright protection and ownership of AI-generated material vary by jurisdiction. Results may resemble other results or existing material; exclusivity, accuracy and freedom from third-party claims are not guaranteed.',
          'Review results before publishing, especially faces, factual statements, brands and implied endorsements. Make any disclosures required by law or the destination platform, and preserve provenance information or watermarks where required. Vela does not guarantee that a social platform will accept a result.',
        ],
      },
      {
        id: 'tokens', title: '8. Tokens and charges',
        paragraphs: [
          'Tokens are non-transferable units for using Vela features. They are not cryptocurrency, a deposit account, an investment or a promise of cash redemption. Purchased allocations, promotional grants and test balances must be distinguished in the transaction record.',
          'Before a generation, the studio shows the charge for the selected model and settings. References, output count, duration or resolution may affect that quote. The accepted token price is fixed for the submitted request; a later supplier price change does not authorise a higher charge for it.',
          'Tokens may be reserved while a request is pending and captured for completed outputs. Confirmed failures and eligible cancellations release the corresponding reservation. An uncertain provider result can require reconciliation before a release; an unresolved status must not be treated as a confirmed failure and silently resubmitted.',
          'The current checkout is a simulation and takes no payment. Test purchases and free grants do not create a cash deposit or a refundable payment. There are no live subscriptions or automatic renewals. Future paid purchases require a real checkout showing price, currency, applicable taxes and payment terms.',
        ],
        links: [{ label: 'Tokens, payments & refunds', href: '/refunds' }],
      },
      {
        id: 'acceptable-use', title: '9. Responsible use',
        paragraphs: [
          'Follow the Acceptable Use Policy and the restrictions of the selected model. Do not use Vela to violate another person’s rights, generate prohibited content, evade safeguards or compromise systems. An account’s adult-content permission does not override the law, a person’s consent or a provider’s policy.',
          'We may reject a request or restrict features to investigate credible abuse, protect people or comply with law. Reports and enforcement must be handled proportionately. We do not promise that automated screening will identify every harmful request or output.',
        ],
        links: [{ label: 'Acceptable use', href: '/acceptable-use' }],
      },
      {
        id: 'suspension', title: '10. Suspension and closing an account',
        paragraphs: [
          'You may stop using Vela and request account closure through [SUPPORT EMAIL]. Self-service closure of every Vela record is not currently available. Deleting a sign-in identity alone does not erase all project data; use the privacy request process for deletion.',
          'We may suspend or close an account for a serious or repeated breach, credible security risk, unlawful activity, non-payment of an actual amount due, or a legal requirement. Where lawful and safe, we will explain the reason and give an opportunity to correct the issue or seek review. Immediate restrictions may be needed to prevent harm.',
          'Closure does not automatically forfeit every unused paid token. We will reconcile pending requests and address unused paid balances under the payment policy and applicable law. Promotional or simulated tokens have no cash refund value. Data retention and lawful preservation requests are handled under the Privacy Notice.',
        ],
      },
      {
        id: 'responsibility', title: '11. Responsibility and limits',
        paragraphs: [
          'We will provide the service with the care and skill required by applicable law. AI results and preview features have limitations; no promise is made that the service will be uninterrupted or every result will suit your purpose. These limitations do not exclude mandatory warranties, digital-service conformity rights or remedies.',
          'For business customers only, and only to the extent permitted by applicable law, the proposed aggregate limit for claims arising from the service is the greater of USD 100 or the fees you paid Vela in the twelve months before the event giving rise to the claim. Under the same conditions, we exclude indirect losses and lost anticipated profits that were not a reasonably foreseeable result of a breach. This draft limit requires jurisdiction-specific review before adoption.',
          'No limitation applies where exclusion or limitation is unlawful, including applicable liability for fraud, intentional misconduct, gross negligence or death or personal injury caused by negligence. Nothing here limits a consumer’s mandatory rights or prevents a competent authority from exercising its powers.',
        ],
      },
      {
        id: 'disputes', title: '12. Law, complaints and changes',
        paragraphs: [
          'Please send a complaint to [SUPPORT EMAIL] so we can investigate and try to resolve it. You retain the right to approach a competent court, regulator or other available dispute-resolution body.',
          'Proposed governing law and court: [GOVERNING LAW AND COMPETENT COURT — CONFIRM AFTER OPERATOR IS CHOSEN]. Any choice must preserve mandatory protections and jurisdiction rights available to consumers where they live. This draft imposes no mandatory arbitration or class-action waiver.',
          'Material changes will be communicated before they take effect, with renewed agreement where required. Changes apply prospectively and do not rewrite a completed purchase or accepted generation quote. Vela keeps the document version, a snapshot of the text, the confirmation statement and the time and technical context of an explicit confirmation. The effective date and notice process must be established before production launch.',
        ],
        links: [{ label: 'Privacy notice', href: '/privacy' }, { label: 'All legal documents', href: '/legal' }],
      },
    ],
  },
  privacy: {
    title: 'Privacy notice',
    summary: 'What the current Vela implementation processes, why it does so, and the decisions still needed before launch.',
    sections: [
      {
        id: 'responsible-party', title: '1. Who is responsible',
        paragraphs: [
          'The proposed operator and controller is [LEGAL ENTITY NAME], [REGISTERED ADDRESS], [COUNTRY]. Privacy contact: [PRIVACY EMAIL]. Any required EU/UK representative and data-protection officer details must be added after the operating entity and launch scope are confirmed.',
          'For account administration, service security and our own transaction records, Vela determines the processing purposes. Where an agency uses Vela to process people’s data on its instructions, the agency may be the controller and Vela its processor under an agreed data-processing addendum. Each provider’s role depends on the applicable contract and processing purpose. This notice alone is not a signed processor agreement.',
          'This draft describes the implementation reviewed on 24 November 2026. It is not a claim that all production privacy processes, contracts or international transfer arrangements have been completed.',
        ],
      },
      {
        id: 'data', title: '2. Information involved',
        table: {
          headers: ['Information', 'Examples and source'],
          rows: [
            ['Account and sign-in', 'Account identifier, email, display name and authentication/session information, supplied by you or the sign-in provider.'],
            ['Projects and references', 'Prompts, canvas layouts, reference images, character photos and notes, reference approvals and saved versions that you submit.'],
            ['Generation activity', 'Selected model and settings, references sent with a request, provider request identifiers, status, error details and returned images or videos.'],
            ['Wallet and administration', 'Token grants, reservations and charges, simulated purchases, discounts, account restrictions and administrator audit records. Real card data is not collected by the current checkout.'],
            ['Legal confirmations', 'Your authenticated account identifier, document version and text hash, confirmation statement, server-recorded time, network address visible to the server, and browser user-agent information. Device type, browser and operating system are inferred from that reported user agent and are not verified device identity.'],
            ['Technical and support data', 'Request and security information handled by the application and hosting/sign-in providers; information you choose to include in a support or rights request. Production log fields and retention remain to be finalised.'],
            ['Browser drafts', 'Unsaved editor data stored on your device to recover work, including prompts, notes and reference identifiers.'],
          ],
        },
      },
      {
        id: 'purposes', title: '3. Purposes and legal bases',
        paragraphs: [
          'Where European or similar data-protection law applies, the legal basis depends on the purpose and our role. We do not treat use of the service as consent to every processing activity.',
        ],
        table: {
          headers: ['Purpose', 'Proposed basis where applicable'],
          rows: [
            ['Create an account, save work and fulfil requested generations', 'Performance of our contract with an individual customer; documented customer instructions for processing on behalf of an agency. The agency establishes its own lawful basis for the people depicted.'],
            ['Account security, abuse prevention and service reliability', 'Legitimate interests balanced against individual rights, or a specific legal obligation where applicable.'],
            ['Billing, tax, dispute and compliance records', 'Contract and applicable legal obligations; legitimate interests for proportionate claim handling. Paid billing is not yet live.'],
            ['Evidence of legal confirmation', 'Legitimate interests in demonstrating which text a user explicitly confirmed and handling disputes, subject to applicable law. Draft acknowledgement is recorded separately from acceptance of published terms; no advertising consent is inferred.'],
            ['Optional publicity, non-essential tracking or new sensitive-data uses', 'Separate permission or consent where required. These activities are not authorised merely by accepting general service terms.'],
          ],
        },
      },
      {
        id: 'providers', title: '4. Who receives information',
        paragraphs: [
          'A generation sends the prompt, selected references and necessary settings to the provider for that model. Providers can involve infrastructure, moderation and safety services. Access is not necessarily limited to the generative model itself. Authorised staff may also need access for a support request, security investigation or legal obligation.',
          'Vela does not currently operate a public gallery or sell customer content. We may disclose information where legally required or necessary to protect rights and safety. Any business transfer involving personal data would remain subject to applicable safeguards and notice requirements.',
          'Authorised administrators can inspect legal-confirmation history for support, audit and dispute handling. We do not collect hardware serial numbers, precise location or a cross-site device fingerprint for this record. A browser user agent and network address can be shared or changed and do not prove the identity of a physical device.',
        ],
        table: {
          headers: ['Service', 'Purpose and current qualification'],
          rows: [
            ['Clerk', 'Authentication and session security. Account identity information is involved; reference photos and biometric materials must not be placed in authentication metadata.'],
            ['AWS / configured storage host', 'Storage and delivery of project media when cloud storage is enabled. Local development can instead store files locally. Production region, backup configuration and retention must be confirmed.'],
            ['BytePlus ModelArk', 'Image/video inference when the selected model is enabled. Commercial permissions, permitted territories and the applicable processing/transfer arrangements require confirmation before launch.'],
            ['Voplica and its processing chain', 'Inference, run history and safety checks when enabled. Its terms identify moderation services and possible human review. The integration does not establish that isolated “Trusted” compute is selected.'],
            ['Payment processor', 'None connected in the current simulated checkout. The live processor and data it receives must be disclosed before real payments begin.'],
          ],
        },
        links: [
          { label: 'Clerk privacy policy', href: 'https://clerk.com/legal/privacy' },
          { label: 'AWS data privacy information', href: 'https://aws.amazon.com/compliance/data-privacy-faq/' },
          { label: 'BytePlus service-specific terms', href: 'https://docs.byteplus.com/en/docs/legal/docs-service-specific-terms' },
          { label: 'Voplica privacy policy', href: 'https://voplica.com/privacy-policy' },
          { label: 'Voplica terms and moderation disclosures', href: 'https://voplica.com/terms-of-use' },
        ],
      },
      {
        id: 'training', title: '5. Training and private content',
        paragraphs: [
          'Vela does not use your private uploads or outputs to train its own models. The current product stores references and sends selected material for inference; it does not train a personal face model.',
          'BytePlus’s standard ModelArk terms and Voplica’s private-content policy contain restrictions on training without separate permission. The applicable account settings, optional data programmes and contracts must still be confirmed. Those restrictions do not mean zero retention, no moderation, no operational processing or no human access. We will not silently enrol customer content in an optional training programme.',
        ],
      },
      {
        id: 'likeness', title: '6. Portraits and sensitive information',
        paragraphs: [
          'A photograph can identify a person. Using a photograph is not automatically the same as processing biometric data for unique identification; the purpose and technology matter. Character cards currently organise images and notes and do not verify identity, age or consent.',
          'If a provider requires identity or liveness verification, that separate flow can involve biometric processing. Such a flow is not currently implemented in Vela, and verified real-person video generation through ModelArk is not yet supported. An ordinary photo upload does not verify identity or establish provider permission. Before introducing verification, we must explain the provider, purpose, information collected, retention and required consent or other lawful basis. Do not upload identification documents into ordinary reference fields.',
          'Agencies must give the people depicted appropriate information, establish a lawful basis and obtain permissions required for AI transformation and intended publication. A person depicted in material can contact [PRIVACY EMAIL] even if they do not hold a Vela account.',
        ],
      },
      {
        id: 'transfers', title: '7. Where processing happens',
        paragraphs: [
          'Sign-in, storage, inference and safety services may process data in different countries. Clerk documents US hosting; Voplica describes US and other processing locations. Choosing an EU storage region does not keep every generation or authentication request in the EU.',
          'The final operator must identify the production locations and put in place the transfer safeguards required for the relevant data and countries, such as adequacy decisions or appropriate contractual safeguards with any necessary supplementary measures. This draft does not assert that every required agreement has already been executed. Contact [PRIVACY EMAIL] for the final transfer information once available.',
        ],
      },
      {
        id: 'retention', title: '8. Retention and deletion',
        paragraphs: [
          'The production retention schedule is not yet approved. We must define retention by purpose, avoid keeping data indefinitely by default and account for legal obligations, disputes and security holds. The table below states current implementation limits, not a completed production deletion commitment.',
        ],
        table: {
          headers: ['Data', 'Current implementation'],
          rows: [
            ['Project media', 'Deletion may be refused while projects, saved versions or active requests depend on an asset. Once deletion is accepted, the asset is hidden from normal use. Eligible unreferenced media can be purged by a maintenance task after a seven-day grace period; that task is not yet an automatic deletion guarantee.'],
            ['Projects, prompts and records', 'No complete account-erasure workflow or approved expiry schedule yet covers all database records, token ledgers and administrator audits. A deletion request needs review across these systems.'],
            ['Legal-confirmation evidence', 'Kept separately from editable profile data to preserve the original confirmation. The production retention period and controlled erasure process must be established according to applicable obligations and dispute needs; no indefinite-retention entitlement is claimed.'],
            ['Provider copies', 'Temporary Voplica reference cleanup is attempted after terminal requests. Provider run history, outputs, safety holds and ModelArk task records have separate retention; deleting an item in Vela does not prove every provider copy has been erased.'],
            ['Browser recovery drafts', 'Remain until acknowledged saving, explicit discard, applicable account-change/sign-out cleanup, or browser storage removal. There is no time-based expiry.'],
            ['Backups and operational logs', 'Production retention, access and deletion propagation must be established before launch.'],
          ],
        },
      },
      {
        id: 'security', title: '9. Security',
        paragraphs: [
          'The application checks ownership before delivering private media and uses authenticated access to project records. Cloud storage can use private S3 objects and encryption at rest. Uploaded images are normalised and embedded image metadata is removed by the current image pipeline.',
          'These safeguards are not end-to-end encryption and do not eliminate every security risk. Providers must be able to process content to perform requested generations. Keep sensitive information out of prompts when it is not needed, and secure any device that stores local drafts.',
        ],
      },
      {
        id: 'rights', title: '10. Your requests and choices',
        paragraphs: [
          'Depending on applicable law, you may have rights to access, correct, delete or obtain a copy of personal data; restrict or object to processing; withdraw consent for consent-based processing; and complain to a competent data-protection authority. Withdrawal does not undo processing that was lawful before it.',
          'Send a request to [PRIVACY EMAIL]. We may ask for proportionate information to verify the requester and protect other people’s data. We will respond within the applicable legal period and explain any lawful restriction or extension. The contact channel and operating procedure must be established before this draft is adopted.',
          'For content processed on an agency’s instructions, we may need to work with that agency to resolve the request. Downloading an output is not a complete personal-data export, and deleting a Clerk sign-in identity alone does not delete all Vela records.',
        ],
      },
      {
        id: 'children', title: '11. Children and automated decisions',
        paragraphs: [
          'The proposed service is restricted to adults aged 18 or older. We do not intend to collect children’s data. Contact the privacy address if a child has submitted data or is depicted in material that violates our policy.',
          'Generation providers may automatically screen requests and reject content. The current Vela implementation does not establish an automated decision system for legal or similarly significant decisions about people. You may request review of an account restriction through the support contact.',
        ],
      },
      {
        id: 'updates', title: '12. Browser storage and notice updates',
        paragraphs: [
          'The separate browser-storage notice describes sign-in technology and local recovery drafts. Material changes to purposes, recipients or sensitive-data processing must be explained before they are introduced, with consent where required. The effective date and previous versions must be available when this notice becomes final.',
        ],
        links: [{ label: 'Cookies & browser storage', href: '/cookies' }],
      },
    ],
  },
  'acceptable-use': {
    title: 'Acceptable use',
    summary: 'Rules for references, character cards, prompts and generated content.',
    sections: [
      {
        id: 'scope', title: '1. Use Vela responsibly',
        paragraphs: [
          'This proposed policy applies to uploads, prompts, character references, generation requests and use of results. Vela is intended for lawful creative work, including social content for creators and agencies. The service is proposed for adults aged 18 or older.',
          'Follow the law, these rules and restrictions disclosed for the selected model. An available model or an administrator-enabled permission is not permission to ignore those restrictions.',
        ],
      },
      {
        id: 'people', title: '2. Respect people and their likenesses',
        bullets: [
          'Use identifiable people only with permission covering the relevant AI processing and intended use. Keep evidence when acting for a client. A public profile, client relationship or downloaded photograph is not sufficient by itself.',
          'Do not create non-consensual intimate imagery or sexual deepfakes without consent, revenge content, coercive content or sexual exploitation. Do not sexualise minors or people whose adult age is uncertain, including synthetic depictions.',
          'Do not deceptively impersonate a person, fabricate their endorsement or create false evidence of their actions. Do not use outputs for harassment, stalking, blackmail, fraud or discriminatory abuse.',
          'Do not put identity documents, unrelated sensitive information or private third-party records into ordinary prompts or reference fields.',
        ],
      },
      {
        id: 'adult-content', title: '3. Restricted adult content',
        paragraphs: [
          'An adult-content feature may be used only if Vela has expressly enabled that use, all participants are adults with appropriate consent, and the selected provider permits the specific content. Availability is not promised. An “NSFW” account setting alone does not establish age, consent, model rights or legal permission.',
          'If any applicable policy prohibits a request, do not submit it or try to route around that restriction. Content involving minors, uncertain age, coercion or non-consensual sexual depiction is always prohibited.',
        ],
      },
      {
        id: 'prohibited', title: '4. Other prohibited activity',
        bullets: [
          'Illegal activity, credible threats, exploitation, terrorist recruitment or assistance, and content that encourages targeted violence or hateful abuse.',
          'Copyright, trademark, privacy, publicity or confidentiality violations. Obtain rights for all references, logos, music or other material included in your intended publication.',
          'Scams, forged evidence, misleading commercial claims and deceptive political or public-interest impersonation. Clearly identify synthetic content when law or platform rules require it.',
          'Bypassing authentication, moderation, regional restrictions or token charges; exploiting vulnerabilities; disrupting infrastructure; or accessing another user’s projects.',
          'Reselling access to Vela or the underlying provider API without an express agreement. Using permitted outputs in your client deliverables is distinct from selling account or API access and remains subject to the model’s commercial-use conditions.',
        ],
      },
      {
        id: 'publication', title: '5. Before you publish',
        paragraphs: [
          'Review the complete result, check likeness permissions and any rights in incorporated material, and follow the destination platform’s rules. Preserve provenance metadata, labels or watermarks where required. Do not describe an AI output as independently verified evidence or promise that a depicted person did something they did not do.',
          'A successful generation is not a rights clearance or a guarantee of suitability for Instagram, Shorts or another platform.',
        ],
      },
      {
        id: 'reports', title: '6. Reports, restrictions and review',
        paragraphs: [
          'Report suspected infringement, non-consensual imagery or other abuse to [SUPPORT EMAIL]. Include the relevant project, asset or request identifier if available, a description of the issue, your relationship to the affected rights and a way to contact you. Do not send unnecessary sensitive documents or copies of illegal material.',
          'We may restrict access or pause processing while investigating credible reports. We may preserve limited evidence where legally required or reasonably necessary to address abuse. Where safe and lawful, we will give the affected account an explanation and a way to request review through [SUPPORT EMAIL].',
          'The production reporting channel, moderation process and response responsibilities must be operational before this policy takes effect. Nothing here claims that every upload is manually reviewed or that automated screening is infallible.',
        ],
        links: [{ label: 'Terms of service', href: '/terms' }, { label: 'Privacy notice', href: '/privacy' }],
      },
    ],
  },
  refunds: {
    title: 'Tokens, payments & refunds',
    summary: 'How token quotes and reservations work, and the proposed rules for future paid purchases.',
    sections: [
      {
        id: 'current-status', title: '1. Current checkout status',
        paragraphs: [
          'Checkout is currently simulated. No card payment, bank payment or cryptocurrency payment is collected. A test purchase credits a test token balance; it is not a deposit of real funds. Displayed package prices are preparation for a future checkout, not proof that a charge has occurred.',
          'There are no live subscriptions or automatic renewals. Sections about paid purchases below are proposed rules for a future paid service and are not a claim that payments or cash refunds are already implemented.',
        ],
      },
      {
        id: 'token-value', title: '2. What tokens represent',
        paragraphs: [
          'Tokens are non-transferable service units assigned to a Vela account. They are not money, cryptocurrency, a financial product or an investment. You cannot send them to another user or withdraw a balance as cash. Refund rights for an actual purchase are a separate matter.',
          'Promotional grants, administrator adjustments and test balances have no cash refund value. An administrator’s grant is not a customer deposit. The current system has no time-based token expiry; any future package with an expiry would need a clear pre-purchase disclosure and lawful terms, without retroactively confiscating existing paid balances.',
        ],
      },
      {
        id: 'quotes', title: '3. Generation quotes',
        paragraphs: [
          'The studio shows the token cost for the selected model and settings before you submit a generation. The quote can depend on image or video mode, references, duration, resolution and output count. A reference does not automatically incur a surcharge for every model; the displayed quote governs.',
          'The accepted price is fixed for that request. New prices and discounts can affect later requests. We do not retrospectively raise a submitted request’s charge because the provider’s final cost is higher than estimated.',
        ],
      },
      {
        id: 'reservations', title: '4. Reservations, completion and errors',
        table: {
          headers: ['Situation', 'Token treatment'],
          rows: [
            ['Request accepted', 'The quoted amount is reserved so the same balance cannot fund multiple simultaneous requests.'],
            ['Output completed', 'The corresponding reserved amount is captured. For multiple requested outputs, completion is tracked per output.'],
            ['Confirmed failure', 'The corresponding reservation is released; failed outputs are not charged as successful outputs.'],
            ['Cancellation accepted before provider work starts', 'The eligible reservation is released. Cancellation after dispatch may not stop the provider and does not guarantee a release.'],
            ['Provider outcome uncertain', 'The reservation can remain pending while the outcome is reconciled. Contact support with the request identifier; uncertainty is not permission to charge twice.'],
            ['Duplicate or incorrect charge', 'Report it for investigation and correction. Keep the request or transaction identifier, not secret credentials.'],
          ],
        },
      },
      {
        id: 'paid-purchases', title: '5. Future paid purchases',
        paragraphs: [
          'Before real payments are enabled, checkout must identify the seller, package, token amount, total price, currency, applicable taxes, payment processor and any expiry. A confirmed payment must produce a receipt and exactly one token credit. Account-specific discounts must be reflected before purchase or generation confirmation.',
          'Payments must be handled through the disclosed payment flow. Vela support will not ask for your full card number, private key or authentication password. Any change to recurring billing would require a separate, explicit subscription offer; these drafts do not authorise it.',
        ],
      },
      {
        id: 'refund-policy', title: '6. Proposed paid-token refund policy',
        paragraphs: [
          'Proposed voluntary policy for a future live checkout: request a refund of a wholly unused paid token purchase within 14 days of purchase through [SUPPORT EMAIL]. Include the purchase identifier and account email. Approved refunds return to the original payment method where possible. This rule must be confirmed and implemented before real payments begin.',
          'If a purchase is partially used, support will assess the request under applicable law and the circumstances. An output that completed as requested is not automatically refundable merely because the creative result is not to your taste. This does not exclude remedies for a defective, misdescribed or non-conforming digital service.',
          'A token reservation release is not a cash refund. A confirmed failed generation normally restores the reserved service units. Mandatory rights to a payment refund, price reduction or other remedy remain available where applicable.',
        ],
      },
      {
        id: 'statutory-rights', title: '7. Consumer rights and account closure',
        paragraphs: [
          'Nothing in this policy removes mandatory consumer rights, including applicable withdrawal and digital-service conformity rights. Where immediate delivery affects a withdrawal right, the live checkout must obtain the specific requests, consent and acknowledgements required by law and provide the required confirmation. Accepting general terms alone is not a blanket waiver.',
          'If Vela ends the service or closes an account, unused paid balances and pending requests must be reconciled under applicable law. Suspension is not an automatic forfeiture of all unused paid value. Fraudulent transactions or legal restrictions may require separate investigation and lawful holds.',
        ],
        links: [{ label: 'Terms of service', href: '/terms' }],
      },
    ],
  },
  cookies: {
    title: 'Cookies & browser storage',
    summary: 'Authentication technology and local recovery of your work, without an invented advertising-cookie consent flow.',
    sections: [
      {
        id: 'scope', title: '1. Current scope',
        paragraphs: [
          'Vela uses browser technology for sign-in and to recover unsaved work. The reviewed application does not include its own advertising pixels or analytics tracker. That is not a claim that authentication providers use no cookies or technical data.',
          'This draft must be completed with an inventory from the deployed domain, sign-in settings and provider SDK version before production. Cookie names, domains and lifetimes must be verified there rather than guessed from a development environment.',
        ],
      },
      {
        id: 'inventory', title: '2. Storage used by the current application',
        table: {
          headers: ['Category', 'Purpose', 'Lifetime / qualification'],
          rows: [
            ['Clerk authentication cookies and session technology', 'Sign-in, session continuity and account security.', 'Controlled by the deployed Clerk configuration and SDK. Exact names, domains and durations require a production-browser audit.'],
            ['Local recovery drafts, including vela:recovery:v2:', 'Recover unsaved project and character edits on the same browser. Drafts may contain prompts, notes and reference identifiers.', 'No automatic time expiry. Removed on acknowledged saving, explicit discard, applicable account-change/sign-out cleanup, or manual removal of browser data. Older recovery keys may exist after an upgrade.'],
            ['Ordinary browser caching', 'Deliver application files and local preview media efficiently.', 'Browser and HTTP caching rules apply. The reviewed application has no custom service worker or IndexedDB store.'],
          ],
        },
      },
      {
        id: 'control', title: '3. Your choices',
        paragraphs: [
          'You can clear cookies and site storage in your browser. Blocking authentication storage can prevent sign-in. Clearing local recovery drafts can remove unsaved work; save or export what you need first.',
          'Local drafts are stored on your device and are not end-to-end encrypted by Vela. Other people with access to the same browser profile may be able to inspect them. Clearing browser storage does not delete project records or provider copies held elsewhere.',
        ],
      },
      {
        id: 'optional-tracking', title: '4. Optional tracking',
        paragraphs: [
          'If non-essential analytics, advertising or personalisation technology is introduced, we must explain it and obtain prior consent where required, with an accessible way to refuse and later withdraw. The current legal pages do not activate such tracking or record consent to it.',
          'A cookie choice is not permission to create a synthetic likeness or process biometric information. Those purposes require their own information and legal basis.',
        ],
      },
      {
        id: 'contact', title: '5. Questions',
        paragraphs: ['Contact [PRIVACY EMAIL] about browser storage or personal data. The operator and contact channel must be finalised before this notice takes effect.'],
        links: [{ label: 'Privacy notice', href: '/privacy' }, { label: 'Clerk privacy policy', href: 'https://clerk.com/legal/privacy' }],
      },
    ],
  },
}
