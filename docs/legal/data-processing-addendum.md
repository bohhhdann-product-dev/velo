# Vela — customer data-processing addendum

**Draft for counsel and commercial review. Not executed. Version: 2026-11-23-draft-1.**

This proposed addendum is for an agency or other customer that determines the purposes of processing personal data in its reference materials. It must not be presented as an agreement already signed with customers or providers. Complete the annexes, verify the actual roles and supply the required safeguards before use.

## 1. Parties and scope

Controller/customer: **[CUSTOMER LEGAL NAME AND ADDRESS]**. Processor: **[VELA LEGAL ENTITY AND ADDRESS]**. Effective date and authorised signatories: **[COMPLETE]**.

The addendum covers Vela's processing of customer-controlled personal data to store projects and reference material, organise character cards, request enabled image/video generations and deliver outputs. It does not change Vela's separate controller responsibilities for its own account administration, security and legally required records. If the customer is itself a processor, its authority from the upstream controller and the corresponding subprocessor obligations must be confirmed.

## 2. Instructions and lawful collection

The customer instructs Vela through the agreed service configuration and authorised requests. Vela will process covered data only on documented instructions, including instructions for transfers, unless applicable law requires otherwise. It will notify the customer of a compulsory processing requirement where legally permitted and inform the customer if an instruction appears to infringe applicable data-protection law.

The customer provides appropriate notices and establishes the lawful basis for collection, AI transformation and disclosure. It obtains likeness and other permissions required for intended publication. A general agency engagement is not automatically authority for synthetic depictions. Neither party may treat a reference approval button as proof of identity or consent.

Special-category information or biometric verification is outside the initial scope unless expressly documented in an amended annex with an appropriate legal basis and safeguards. Ordinary photographs must not automatically be classified as biometric identification data without considering the processing purpose and technology.

## 3. Confidentiality and security

Personnel permitted to process covered data must be subject to confidentiality obligations and access limited to their duties. Vela will maintain risk-appropriate technical and organisational measures described in Annex B and assess material changes. The final annex must describe implemented controls, not proposed controls as though already operating.

Vela will not publish private customer materials or use them for its own model training. Provider processing must follow the approved contracts and instructions. A provider's safety or legally required processing must be assessed separately rather than hidden under an unrestricted training licence.

## 4. Subprocessors and other recipients

Annex C must identify each authorised subprocessor, purpose, location and transfer mechanism. A generation provider is not automatically a subprocessor for every purpose; identify any independent-controller activity and give the required information separately.

Proposed authorisation mechanism: general authorisation of the completed list, with at least **30 days' advance notice** of a new or replacement subprocessor, except a documented urgent security or continuity change requiring prompt notice. The customer may raise a reasoned data-protection objection. The parties must seek an alternative or allow termination of the affected processing if the objection cannot reasonably be resolved. This notice system is a proposed contractual obligation and must be implemented before adoption.

Vela will impose equivalent applicable data-protection obligations on subprocessors and remain responsible for their performance as required by applicable law. Provider commercial permission to supply generations is a separate prerequisite; this addendum cannot grant a right a provider has withheld.

## 5. Requests, incidents and assistance

Vela will promptly forward relevant data-subject requests received for customer-controlled data and assist the customer with access, correction, erasure, restriction and portability, taking account of the nature of processing. Vela will not make a binding response on the customer's behalf without instructions unless law requires it.

Vela will notify the customer **without undue delay** after becoming aware of a personal-data breach affecting covered data. The notice will give information then available about the event, affected data and people, likely consequences, mitigation and a contact, with updates as facts become known. This does not substitute for a controller's separate statutory reporting deadline or a provider's specific incident obligations.

Vela will reasonably assist with security obligations, impact assessments and regulator consultations based on information available to it and the nature of processing. The parties must designate operational contacts and a tested escalation procedure before launch.

## 6. Return, deletion and audits

At the end of processing, Vela will return or delete covered data at the customer's choice, unless law requires retention. The final retention annex must identify completion periods, backup treatment, legal holds and downstream deletion. Data under a lawful hold must be restricted to that purpose. The current application does not yet implement complete account erasure; signing a deadline before that workflow exists would create an unsupported promise.

Vela will provide information necessary to demonstrate compliance with this addendum and permit proportionate audits or inspections required by applicable law, with confidentiality and safeguards for other customers. Certifications or reports can support, but cannot unlawfully replace, these rights.

## 7. International transfers and precedence

No transfer is authorised merely because this draft mentions a foreign provider. Annex C must identify the relevant legal transfer basis and any additional safeguards. Where required, execute the applicable standard contractual clauses or other approved mechanism with completed parties, modules, annexes and governing provisions. This document is not itself a set of executed SCCs.

Mandatory transfer clauses prevail where they conflict with this addendum; the addendum prevails over general service terms for the processing it covers. Other service terms and mandatory rights remain in force.

## Annex A — processing description

| Item | Proposed scope / information to complete |
| --- | --- |
| Subject and duration | Customer projects, references and outputs during the agreed service period, followed by the approved deletion/retention period. |
| Operations | Upload, formatting, storage, retrieval, transmission to authorised inference/safety providers, generation, display, delivery and deletion. |
| People | Adult customer personnel and consenting adult creators or other people depicted in customer materials. |
| Data | Images and likenesses, prompts/notes containing personal information, character reference relationships, generated results and necessary request metadata. |
| Sensitive data | Not enabled by this draft. Record any permitted sensitive or biometric purpose separately before use. |
| Customer instructions | Approved models, permitted territories, provider settings, retention and support access. **[COMPLETE]** |
| Contacts | Customer privacy contact **[COMPLETE]**; Vela privacy/security contact **[COMPLETE]**. |

## Annex B — controls to verify before signature

Existing code supplies owner-based access checks, private authenticated media delivery, server-side provider credentials and image metadata removal. S3 encryption at rest applies when that storage mode is configured. These are not end-to-end encryption or a security certification.

**Still to document and test:** production infrastructure, encryption in transit and backups, privileged access, incident escalation, subprocessor notices, log minimisation/retention, consent evidence, export/erasure and recovery testing. Browser recovery data has separate device-security implications.

## Annex C — recipients and transfers

Use the [provider review](provider-and-privacy-review.md) as research, not as a signed authorisation list. Complete legal entities, contracted roles, actual countries and safeguards for the storage host and selected generation/safety providers. Clerk primarily handles account identity; do not put customer portraits or biometric information into its metadata. Attach the final inventory and contractual evidence here: **[PENDING]**.

## Annex D — signatures and commercial dependencies

Customer: **[NAME / TITLE / SIGNATURE / DATE]**. Vela: **[NAME / TITLE / SIGNATURE / DATE]**.

Before signature: complete operator identity; confirm provider SaaS/resale permission and territories; execute provider DPAs; finish retention and erasure; establish incident and rights-request operations. This draft does not certify that those conditions are met.
