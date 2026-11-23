# Tokens, payments & refunds

> **Draft — not yet in effect.**
> Working documents for review. The operator, contact details and launch territories are not final. These drafts do not establish a live payment service, worldwide model availability or an agreement you have accepted.

Version: 2026-11-23-draft-1

How token quotes and reservations work, and the proposed rules for future paid purchases.

<!-- Generated from frontend/app/entities/legal/documents.ts. Edit that source, then run pnpm legal:export. -->

## 1. Current checkout status

Checkout is currently simulated. No card payment, bank payment or cryptocurrency payment is collected. A test purchase credits a test token balance; it is not a deposit of real funds. Displayed package prices are preparation for a future checkout, not proof that a charge has occurred.

There are no live subscriptions or automatic renewals. Sections about paid purchases below are proposed rules for a future paid service and are not a claim that payments or cash refunds are already implemented.

## 2. What tokens represent

Tokens are non-transferable service units assigned to a Vela account. They are not money, cryptocurrency, a financial product or an investment. You cannot send them to another user or withdraw a balance as cash. Refund rights for an actual purchase are a separate matter.

Promotional grants, administrator adjustments and test balances have no cash refund value. An administrator’s grant is not a customer deposit. The current system has no time-based token expiry; any future package with an expiry would need a clear pre-purchase disclosure and lawful terms, without retroactively confiscating existing paid balances.

## 3. Generation quotes

The studio shows the token cost for the selected model and settings before you submit a generation. The quote can depend on image or video mode, references, duration, resolution and output count. A reference does not automatically incur a surcharge for every model; the displayed quote governs.

The accepted price is fixed for that request. New prices and discounts can affect later requests. We do not retrospectively raise a submitted request’s charge because the provider’s final cost is higher than estimated.

## 4. Reservations, completion and errors

| Situation | Token treatment |
| --- | --- |
| Request accepted | The quoted amount is reserved so the same balance cannot fund multiple simultaneous requests. |
| Output completed | The corresponding reserved amount is captured. For multiple requested outputs, completion is tracked per output. |
| Confirmed failure | The corresponding reservation is released; failed outputs are not charged as successful outputs. |
| Cancellation accepted before provider work starts | The eligible reservation is released. Cancellation after dispatch may not stop the provider and does not guarantee a release. |
| Provider outcome uncertain | The reservation can remain pending while the outcome is reconciled. Contact support with the request identifier; uncertainty is not permission to charge twice. |
| Duplicate or incorrect charge | Report it for investigation and correction. Keep the request or transaction identifier, not secret credentials. |

## 5. Future paid purchases

Before real payments are enabled, checkout must identify the seller, package, token amount, total price, currency, applicable taxes, payment processor and any expiry. A confirmed payment must produce a receipt and exactly one token credit. Account-specific discounts must be reflected before purchase or generation confirmation.

Payments must be handled through the disclosed payment flow. Vela support will not ask for your full card number, private key or authentication password. Any change to recurring billing would require a separate, explicit subscription offer; these drafts do not authorise it.

## 6. Proposed paid-token refund policy

Proposed voluntary policy for a future live checkout: request a refund of a wholly unused paid token purchase within 14 days of purchase through [SUPPORT EMAIL]. Include the purchase identifier and account email. Approved refunds return to the original payment method where possible. This rule must be confirmed and implemented before real payments begin.

If a purchase is partially used, support will assess the request under applicable law and the circumstances. An output that completed as requested is not automatically refundable merely because the creative result is not to your taste. This does not exclude remedies for a defective, misdescribed or non-conforming digital service.

A token reservation release is not a cash refund. A confirmed failed generation normally restores the reserved service units. Mandatory rights to a payment refund, price reduction or other remedy remain available where applicable.

## 7. Consumer rights and account closure

Nothing in this policy removes mandatory consumer rights, including applicable withdrawal and digital-service conformity rights. Where immediate delivery affects a withdrawal right, the live checkout must obtain the specific requests, consent and acknowledgements required by law and provide the required confirmation. Accepting general terms alone is not a blanket waiver.

If Vela ends the service or closes an account, unused paid balances and pending requests must be reconciled under applicable law. Suspension is not an automatic forfeiture of all unused paid value. Fraudulent transactions or legal restrictions may require separate investigation and lawful holds.

- [Terms of service](terms.md)
