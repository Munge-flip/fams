# FAMS Session Context Handoff

Last updated: 2026-12-15

## Project

Financial Assistance Management System (FAMS), BSIT capstone for Surigao del Norte State University.
Stack: React + Vite + Tailwind (client), Node/Express + Mongoose + MongoDB (server), JWT in httpOnly cookie `fams_token`.

Read `AGENTS.md` and `GEMINI.md` before project work. Do not commit unless explicitly requested.

## Commands

Run from the relevant package directory; there is no root `package.json`.

```bash
cd server
npm run check
npm test

cd client
npm run build
```

Current verification status: `npm run check` passes, `npm test` passes **16/16**, `npm run build` passes.

## Implemented Scopes

### SaaS subscriptions and barangay onboarding

Backend:
- `server/models/Barangay.js`
  - Added `plan` (`trial` | `standard`, default `trial`)
  - Added `subscriptionStatus` (`trialing` | `active` | `expired`, default `trialing`)
  - Added `trialEndsAt` (default +14 days)
  - Added `currentPeriodEnd` (default `null`)
- `server/models/SubscriptionInvoice.js`
  - Fields: `invoiceNumber` (unique/required), `barangay`, `plan`, `amount` (default 250), `paymentMethod` (`GCash` | `Maya` | `Bank Transfer`), `referenceNo`, `status` (`paid`), `periodStart`, `periodEnd`, `paidAt`.
- `server/utils/subscription.js`
  - `hasActiveSubscription(barangay)`
  - `SUBSCRIPTION_PRICE = 250`
  - `TRIAL_DAYS = 14`, `BILLING_PERIOD_DAYS = 30`
  - `TRIAL_EXPIRED_MESSAGE`
  - `generateInvoiceNumber()` => `INV-YYYY-XXXX`
  - date helpers and `PAYMENT_METHODS`.
- `POST /api/barangays/register` (`server/controllers/barangayController.js`, rate-limited with `registerLimiter`)
  - Accepts `barangayId` (preferred) and fallback `barangayName`.
  - Strips leading `Barangay ` / `Brgy. ` prefixes case-insensitively.
  - Resolves by `barangayId` or normalized `name + city + province`.
  - Returns `409` `"This barangay already has a registered administrator."` if admin exists.
  - Creates admin with `role: 'admin'`, `barangay`, `verificationStatus: 'verified'`.
  - Trial or Standard (`₱250` + 30 days + invoice).
  - Sets httpOnly cookie and returns `{ user, barangay, invoice? }`.
  - Clear 400 messages for missing fields, weak password, missing payment reference.
- `GET /api/barangays`
  - Runs `syncSurigaoBarangays()` if fewer than 54 active barangays.
  - Returns `_id`, `name`, `city`, `province`, `hasAdmin`, alphabetically sorted.
  - `hasAdmin` checks `User` with `role: 'admin'` referencing that barangay.
- `GET /api/admin/subscription` and `POST /api/admin/subscription/checkout` (`server/controllers/adminController.js`, admin protected)
  - Checkout activates/extends Standard for 30 days and records invoice.
- Subscription enforcement:
  - `createProgram` and `updateApplicationStatus` return `403` with `TRIAL_EXPIRED_MESSAGE` when the admin's barangay subscription is inactive.
  - `server/middleware/auth.js` populates barangay subscription fields.
  - Existing tests use stub admin objects without subscription fields; controllers intentionally only enforce when `barangay.subscriptionStatus !== undefined`.
- `PATCH /api/applications/:id/status` added alongside existing `PUT`.
- `server/scripts/migrate-saas-tenants.js`
  - Backfills missing barangay `plan`/`trialEndsAt` with 14-day trial.
  - Backfills `AidProgram.barangayName` for existing programs.
- `server/scripts/seed-screenshots.js`
  - Washington: `standard` / `active`, `currentPeriodEnd` +28 days, two `SubscriptionInvoice` records (`₱250` GCash and `₱250` Maya).
  - Mabuhay: `trial` / `trialing`, `trialEndsAt` +11 days.
  - Deletes old invoices for seeded barangays before inserting (idempotent).

Frontend:
- Public landing `/` (`client/src/pages/Landing.jsx`) — SaaS hero, capabilities, 2-card pricing (`14-Day Free Trial` ₱0 / 14 days and `Barangay Standard` ₱250/month), CTAs.
  - Hero CTAs are aligned buttons: `Register your barangay`, `Sign in`, `Resident sign-up`.
  - Latest update: removed **Built for mobile** card; capabilities grid is `grid-cols-1 md:grid-cols-3` (3 cards).
  - Copy is barangay/resident-focused; no student/school/mobile wording.
- Barangay sign-up `/register-barangay` (`client/src/pages/auth/RegisterBarangay.jsx`)
  - Province, City/Municipality, and Barangay dropdowns populated from `GET /api/barangays`.
  - Disables `hasAdmin` barangays with label `"{name} — Admin already registered"`.
  - Shows `Loading barangays...`; submits `barangayId`.
  - Supports trial and Standard simulated payment methods.
- Admin subscription/billing `/admin/subscription` (`client/src/pages/admin/AdminSubscription.jsx`)
  - Plan/status badge, days remaining/next billing date, Subscribe/Renew modal, Billing History table.
  - Sidebar item `Subscription` between `Users` and `Settings`.
  - Expired-trial banner in `AdminLayout.jsx` with link to `/admin/subscription`.
- `← Back to Home` link to `/` on Login, Register, and RegisterBarangay pages.
- Services:
  - `client/src/services/barangayService.js` (`getBarangays`, `registerBarangay`)
  - `client/src/services/subscriptionService.js` (`getAdminSubscription`, `checkoutSubscription`)
- `AuthContext` exposes `registerBarangay`, which signs the admin in after registration.

### Readable barangayName on AidProgram

- `server/models/AidProgram.js`
  - `barangay` remains the authoritative tenant `ObjectId` ref.
  - Added `barangayName: { type: String, trim: true }`.
  - Added `pre('validate')` hook resolving `barangayName` via `Barangay.findById(this.barangay)` when new or `barangay` modified.
- `server/controllers/programController.js`
  - `listPrograms` and `getProgram` populate `barangay` (`name city province`).
  - `createProgram` sets both `barangay` and `barangayName` from `req.user.barangay`.
- `server/scripts/migrate-saas-tenants.js` and `server/scripts/seed-screenshots.js` backfill/set `barangayName`.
- Admin Programs table (`client/src/pages/admin/AdminPrograms.jsx`) added **Barangay** column showing `program.barangayName || program.barangay?.name`.

## Tests Added

- `server/verify-resident-released.test.js` — existing regression suite (updated `User.find` stub for `hasAdmin`).
- `server/subscription.test.js` — trial/standard barangay registration, expired trial blocking, checkout restoring program creation.
- `server/barangay-directory.test.js` — `GET /api/barangays` 54 barangays + `hasAdmin` flags, barangayId registration for Luna/Taft, prefix normalization, 409 conflict, 400 validation messages.
- `server/program-barangay-name.test.js` — controller stores both `barangay` and `barangayName`; model pre-validate hook resolves name.

## Things To Remember

- `getBarangays()` public response now includes `hasAdmin`; resident registration `/register` still works unchanged.
- Barangay admin dropdown registration requires `barangayId`; server still supports fallback `barangayName`.
- Existing unit tests stub Mongoose models; avoid requiring real DB connections or uncatchable query chains.
- `npm test` runs all `server/*.test.js` files with node:test.
- No commits have been made; working tree contains all implementation changes plus `SESSION_CONTEXT.md`.
