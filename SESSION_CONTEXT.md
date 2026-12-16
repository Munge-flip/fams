# FAMS Session Context Handoff

Last updated: 2026-12-17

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

Current verification status: `npm run check` passes, `npm test` passes **20/20**, `npm run build` passes.

## Implemented Scopes

### SaaS subscriptions, pricing, capacity limits, and barangay onboarding

Backend:
- `server/utils/subscription.js` — centralized pricing/capacity rules:
  - `TRIAL_DAYS = 7`, `TRIAL_MAX_RESIDENTS = 15`, `TRIAL_MAX_PROGRAMS = 2`.
  - `STANDARD_BASE_PRICE = 299`, `STANDARD_BASE_RESIDENTS = 50`, `STANDARD_BASE_PROGRAMS = 3`.
  - `RESIDENT_STEP = 25`, `RESIDENT_STEP_PRICE = 50`; `PROGRAM_STEP = 1`, `PROGRAM_STEP_PRICE = 50`.
  - `calculateStandardPrice({ maxResidents, maxPrograms })` validates limits and computes `299 + ((maxResidents - 50) / 25) * 50 + (maxPrograms - 3) * 50`.
  - `getEffectiveLimits(barangay)` returns `{ maxResidents, maxPrograms, monthlyPrice }` based on plan.
  - Keeps `hasActiveSubscription`, `trialEndFrom`, `billingPeriodEndFrom`, `generateInvoiceNumber`, `PAYMENT_METHODS`, `TRIAL_EXPIRED_MESSAGE` (now 7-day / `₱299`).
- `server/models/Barangay.js`
  - `plan` (`trial` | `standard`, default `trial`).
  - `subscriptionStatus` (`trialing` | `active` | `expired`, default `trialing`).
  - `trialEndsAt` defaults to +7 days; `currentPeriodEnd` defaults `null`.
  - Added `maxResidents` (default `15`), `maxPrograms` (default `2`), `monthlyPrice` (default `0`).
- `server/models/SubscriptionInvoice.js`
  - Fields: `invoiceNumber` (unique/required), `barangay`, `plan`, `amount` (required; no hardcoded `250` default), `maxResidents` (required), `maxPrograms` (required), `paymentMethod` (`GCash` | `Maya` | `Bank Transfer`), `referenceNo`, `status` (`paid`), `periodStart`, `periodEnd`, `paidAt`.
- `POST /api/auth/register` (`server/controllers/authController.js`)
  - Counts existing `role: 'resident'` users in the selected barangay.
  - Rejects with `403` `"This barangay has reached its resident user limit. Please contact your barangay administrator."` when `residentCount >= limits.maxResidents`.
- `POST /api/programs` (`server/controllers/programController.js`)
  - In addition to active-subscription check, counts `status: 'active'` programs in the admin's barangay.
  - Rejects with `403` `"You have reached your active aid program limit. Increase your program limit in Subscription & Billing."` when `activeProgramCount >= limits.maxPrograms`.
- `POST /api/barangays/register` (`server/controllers/barangayController.js`, rate-limited with `registerLimiter`)
  - Accepts `barangayId` (preferred) and fallback `barangayName`.
  - Strips leading `Barangay ` / `Brgy. ` prefixes case-insensitively.
  - Resolves by `barangayId` or normalized `name + city + province`.
  - Returns `409` `"This barangay already has a registered administrator."` if admin exists.
  - Creates admin with `role: 'admin'`, `barangay`, `verificationStatus: 'verified'`.
  - Trial: `plan: 'trial'`, `subscriptionStatus: 'trialing'`, `trialEndsAt: +7 days`, limits `15/2`, `monthlyPrice: 0`.
  - Standard: validates `maxResidents`/`maxPrograms` (defaults `50/3`), computes price, sets `plan: 'standard'`, `subscriptionStatus: 'active'`, `currentPeriodEnd: +30 days`, limits, `monthlyPrice`, and logs an invoice with exact amount/limits.
  - Sets httpOnly cookie and returns `{ user, barangay, invoice? }`.
  - Clear 400 messages for missing fields, weak password, missing payment reference, invalid limits.
- `GET /api/barangays`
  - Runs `syncSurigaoBarangays()` if fewer than 54 active barangays.
  - Returns `_id`, `name`, `city`, `province`, `hasAdmin`, alphabetically sorted.
  - `hasAdmin` checks `User` with `role: 'admin'` referencing that barangay.
- `GET /api/admin/subscription` and `POST /api/admin/subscription/checkout` (`server/controllers/adminController.js`, admin protected)
  - `GET` returns current `residentCount`, `maxResidents`, `activeProgramCount`, `maxPrograms`, `monthlyPrice`, subscription status/dates, and invoice history.
  - `POST` accepts `{ maxResidents, maxPrograms, paymentMethod, referenceNo }`, validates/computes updated monthly price, updates barangay limits/`monthlyPrice` (`plan: 'standard'`, `subscriptionStatus: 'active'`, `currentPeriodEnd: +30 days`), and records a `SubscriptionInvoice`.
  - Defaults to base `50/3` limits when limits are omitted.
- Subscription enforcement:
  - `createProgram` and `updateApplicationStatus` return `403` with `TRIAL_EXPIRED_MESSAGE` when the admin's barangay subscription is inactive.
  - `server/middleware/auth.js` populates barangay fields including `plan`, `subscriptionStatus`, `trialEndsAt`, `currentPeriodEnd`, `maxResidents`, `maxPrograms`, `monthlyPrice`.
  - Existing tests use stub admin objects without subscription fields; controllers intentionally only enforce subscription expiry when `barangay.subscriptionStatus !== undefined`.
- `PATCH /api/applications/:id/status` added alongside existing `PUT`.
- `server/scripts/migrate-saas-tenants.js`
  - Backfills missing barangay `plan`/`trialEndsAt` with 7-day trial and trial limits `15/2/₱0`; backfills missing limits on existing trial/standard tenants.
  - Sets `Barangay Washington` to Standard `50` residents / `3` programs / `₱299`, normalizes/creates `₱299` invoice records, and refreshes `Barangay Mabuhay` to 7-day trial `15/2/₱0` when present.
  - Backfills `AidProgram.barangayName` for existing programs.
- `server/scripts/seed-screenshots.js`
  - Washington: `standard` / `active`, limits `50/3`, `monthlyPrice: 299`, two `₱299` `SubscriptionInvoice` records with limits.
  - Mabuhay: `trial` / `trialing`, `trialEndsAt` +7 days, limits `15/2`, `monthlyPrice: 0`.
  - Deletes old invoices for seeded barangays before inserting (idempotent).

Frontend:
- Public landing `/` (`client/src/pages/Landing.jsx`)
  - Header now includes `Pricing` link to `/pricing`; pricing CTA links to `/pricing`.
  - Pricing cards updated to 7-Day Free Trial (`₱0 / 7 days`, 15 residents / 2 programs) and Barangay Standard (`₱299/month`, 50 residents / 3 programs, add-ons `₱50` per step).
  - Hero CTAs are aligned buttons: `Register your barangay`, `Sign in`, `Resident sign-up`.
  - Capabilities grid remains `grid-cols-1 md:grid-cols-3`; copy is barangay/resident-focused.
- Public pricing page `/pricing` (`client/src/pages/Pricing.jsx`, registered in `client/src/App.jsx`)
  - Shows only **Plan Price**, **Resident User Limit**, and **Active Aid Programs**.
  - 7-Day Free Trial card (`₱0 / 7 days`, up to 15 resident users, up to 2 active aid programs) with CTA `/register-barangay?plan=trial`.
  - Barangay Standard card starts at `₱299 / month` (`50` resident users, `3` active aid programs) with `-` / `+` steppers (`+25` users for `+₱50/mo`; `+1` program for `+₱50/mo`), live monthly total, and CTA `/register-barangay?plan=standard&residents=<n>&programs=<m>`.
- Shared client pricing helpers in `client/src/utils/subscription.js` mirror server constants/calculation.
- Barangay sign-up `/register-barangay` (`client/src/pages/auth/RegisterBarangay.jsx`)
  - Initializes plan, `maxResidents`, and `maxPrograms` from URL query params.
  - Province, City/Municipality, and Barangay dropdowns populated from `GET /api/barangays`.
  - Disables `hasAdmin` barangays with label `"{name} — Admin already registered"`.
  - Standard plan includes capacity steppers, live monthly total, simulated GCash/Maya/Bank Transfer payment + reference number, and submits limits.
  - Trial UI shows 7-day / 15 residents / 2 programs.
- Admin subscription/billing `/admin/subscription` (`client/src/pages/admin/AdminSubscription.jsx`)
  - Shows current plan/status/dates, `Residents: X / Y` and `Active Programs: X / Y` usage meters.
  - **Adjust Plan Limits & Billing** panel with `-` / `+` steppers for Resident User Limit and Active Aid Program Limit, live monthly total, and simulated `GCash` / `Maya` / `Bank Transfer` checkout modal submitting limits + payment details.
  - Billing History table includes invoice limits/amount.
  - Sidebar item `Subscription` between `Users` and `Settings`.
  - Expired-trial banner in `AdminLayout.jsx` uses 7-day / `₱299` copy.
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

## Tests Added / Updated

- `server/verify-resident-released.test.js` — resident role, `released` status, tenancy; registration test stubs `User.countDocuments`.
- `server/subscription.test.js` — 7-day trial registration/limits, Standard base `₱299` and add-on pricing, server + client `/pricing` calculator steps, expired-trial blocking, trial `15/2` quota blocking, Standard `maxResidents`/`maxPrograms` quota blocking, `GET /api/admin/subscription` usage/limits/invoices, checkout upgrade unlocking resident signup and program creation.
- `server/barangay-directory.test.js` — `GET /api/barangays` 54 barangays + `hasAdmin` flags, barangayId registration for Luna/Taft with 7-day trial limits and `₱299` Standard invoice, prefix normalization, 409 conflict, 400 validation messages.
- `server/program-barangay-name.test.js` — controller stores both `barangay` and `barangayName`; model pre-validate hook resolves name; stubs `AidProgram.countDocuments`.

## Things To Remember

- `getBarangays()` public response includes `hasAdmin`; resident registration `/register` still works unchanged.
- Barangay admin dropdown registration requires `barangayId`; server still supports fallback `barangayName`.
- Existing unit tests stub Mongoose models; avoid requiring real DB connections or uncatchable query chains. Any test calling resident registration or program creation must stub `User.countDocuments` / `AidProgram.countDocuments`.
- `npm test` runs all `server/*.test.js` files with node:test.
- `/pricing`, `/register-barangay`, and `/admin/subscription` must contain zero `student` or `school` references.
- Single-barangay tenant isolation is preserved (`1 barangay = 1 admin workspace`); do not add barangay counts/switchers, notifications, exports, or FAQ pages.
- Browser smoke verification covered `/pricing` (`₱299 -> ₱349 -> ₱399`, CTA query params) and `/register-barangay` query initialization/steppers (`₱399 -> ₱449`).
- No commits have been made; working tree contains all implementation changes plus `SESSION_CONTEXT.md`.
