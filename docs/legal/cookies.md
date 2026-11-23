# Cookies & browser storage

> **Draft — not yet in effect.**
> Working documents for review. The operator, contact details and launch territories are not final. These drafts do not establish a live payment service, worldwide model availability or an agreement you have accepted.

Version: 2026-11-24-draft-2

Authentication technology and local recovery of your work, without an invented advertising-cookie consent flow.

<!-- Generated from frontend/app/entities/legal/documents.ts. Edit that source, then run pnpm legal:export. -->

## 1. Current scope

Vela uses browser technology for sign-in and to recover unsaved work. The reviewed application does not include its own advertising pixels or analytics tracker. That is not a claim that authentication providers use no cookies or technical data.

This draft must be completed with an inventory from the deployed domain, sign-in settings and provider SDK version before production. Cookie names, domains and lifetimes must be verified there rather than guessed from a development environment.

## 2. Storage used by the current application

| Category | Purpose | Lifetime / qualification |
| --- | --- | --- |
| Clerk authentication cookies and session technology | Sign-in, session continuity and account security. | Controlled by the deployed Clerk configuration and SDK. Exact names, domains and durations require a production-browser audit. |
| Local recovery drafts, including vela:recovery:v2: | Recover unsaved project and character edits on the same browser. Drafts may contain prompts, notes and reference identifiers. | No automatic time expiry. Removed on acknowledged saving, explicit discard, applicable account-change/sign-out cleanup, or manual removal of browser data. Older recovery keys may exist after an upgrade. |
| Ordinary browser caching | Deliver application files and local preview media efficiently. | Browser and HTTP caching rules apply. The reviewed application has no custom service worker or IndexedDB store. |

## 3. Your choices

You can clear cookies and site storage in your browser. Blocking authentication storage can prevent sign-in. Clearing local recovery drafts can remove unsaved work; save or export what you need first.

Local drafts are stored on your device and are not end-to-end encrypted by Vela. Other people with access to the same browser profile may be able to inspect them. Clearing browser storage does not delete project records or provider copies held elsewhere.

## 4. Optional tracking

If non-essential analytics, advertising or personalisation technology is introduced, we must explain it and obtain prior consent where required, with an accessible way to refuse and later withdraw. The current legal pages do not activate such tracking or record consent to it.

A cookie choice is not permission to create a synthetic likeness or process biometric information. Those purposes require their own information and legal basis.

## 5. Questions

Contact [PRIVACY EMAIL] about browser storage or personal data. The operator and contact channel must be finalised before this notice takes effect.

- [Privacy notice](privacy.md)
- [Clerk privacy policy](https://clerk.com/legal/privacy)
