# TRYMED — Medicines. Minutes away.

Hyperlocal pharmacy marketplace for India. **Status: all 8 phases built (demonstration build)** (customer site, backend, auth, location discovery, medicine search, pharmacy partner platform, prescriptions and ordering, payments, delivery and live tracking, admin operations). See `docs/ARCHITECTURE.md`.

> Demonstration build. All pharmacies, stock and prices are fictional seed data. Implementing these features does not make the platform legally compliant; legal, pharmacy and cybersecurity review is required before any real dispensing.

## What works now
- Customer site (Next.js): homepage, categories, search with filters/autocomplete/typo tolerance, product page, nearby pharmacies, local cart, login (mobile OTP, email+password, password reset), account + saved addresses, account deletion.
- API (NestJS): auth with rotating refresh sessions in httpOnly cookies, rate limiting, validation, PostGIS nearby-pharmacy discovery (approved pharmacies only, per-pharmacy radius, open hours, workload-based ETA estimate), inventory-backed search.
- PostgreSQL/PostGIS schema + migrations + Delhi demo data.
- **Pharmacy partners (Phase 3):** application form (bank account stored AES-256-GCM encrypted), private document upload (file type checked by content, never served publicly), admin verification queue with enforced workflow (submitted → under verification → approved/rejected/more documents needed → suspended), approval blocked without a valid licence, registered pharmacist and the two required documents, every decision and document view audit-logged. Owner dashboard with real inventory stats, pause/resume orders, inventory CRUD, stock adjustments with history, batch/expiry rules (expired stock can't be listed or sold), CSV import/export matched to the admin-managed catalogue. Role checks: owner/pharmacist edit prices; all staff can correct stock; one pharmacy can never touch another's inventory.
- Pages: `/partner`, `/partner/register`, `/partner/dashboard`, `/partner/inventory`, `/admin/pharmacies`.
- **Prescriptions and ordering (Phase 4):**
  - *Prescription upload:* JPG/PNG/PDF checked by content. It is shared with exactly one pharmacy the customer picks, after an explicit consent that is recorded. Family profiles are supported.
  - *Pharmacist review:* only a registered pharmacist (a row in `pharmacists`) of an approved pharmacy can review. Owners and staff who are not pharmacists get 403. Workflow: awaiting review, under review, clarification required, approved, rejected, expired. Clarification messages are exchanged with the customer. Every file view is audit-logged and no customer contact details are shown to the pharmacist.
  - *Quotations:* priced from the pharmacy's own inventory. Restricted products can't be quoted. Substitutes must be flagged with a note and the customer must explicitly approve them.
  - *Checkout:* prices are computed on the server. Prescription-only and restricted items are blocked from cart checkout and can only be bought through an accepted quotation on an approved, unexpired prescription. Stock is reserved at checkout (guarded against overselling under concurrency), deducted when the pharmacy accepts, and restored on cancellation. Fees are previewed before ordering. Order status history is recorded. Checkout is idempotent.
  - *Pharmacy orders:* accept, reject (with reason), packing, ready for pickup. Callback requests ("I don't have a prescription") go to pharmacists only.
  - *Pages:* `/prescriptions`, `/prescriptions/new`, `/prescriptions/[id]`, `/callback`, `/cart`, `/checkout`, `/orders`, `/orders/[id]`, `/partner/prescriptions`, `/partner/orders`, `/partner/callbacks`.

- **Payments, delivery and tracking (Phase 5):**
  - *Medicine catalogue:* about 245,000 Indian medicine names (manufacturer, pack size, composition) come from the MIT-licensed [Indian Medicine Dataset](https://github.com/junioralive/Indian-Medicine-Dataset), loaded with `node apps/api/scripts/import-medicines.js` (on Render: set `IMPORT_MEDICINES=1` once, then remove it). The list has no prescription information, so **every imported medicine is prescription-only** and injections/vials/insulin/vaccines are blocked as cold-chain until an admin reviews them. Pharmacies search the list, then enter the MRP from the pack, their own selling price (never above the MRP) and their stock. Customers only see medicines a nearby pharmacy actually stocks.
  - *Sign-in and areas:* one browser holds one sign-in. Admin, pharmacy partner and delivery areas show a "signed in with a different account" panel with a Switch account button when the wrong kind of account opens them. Login returns to the page that asked for it (`?next=`), and otherwise lands on the account's own home (admin panel, pharmacy dashboard, delivery app). Pharmacy applications are login first: sign in or sign up, fill the application, wait for admin approval, then log in to the dashboard.
  - *Admin motion:* dashboard numbers count up, cards and bars settle in once on load, admin pages fade between sections, and the theme toggle switches with a circular reveal from the button (View Transitions API; plain switch elsewhere and with reduced motion).
  - *Cart:* a bar follows the customer while shopping (item count, items total, progress to free delivery, from `GET /settings/delivery`), the cart page opens with the delivery time estimate, shows a progress bar and fee lines per pharmacy, and has an empty state and loading skeletons. Signed-in customers also get "Order again" cards (home and cart) built from their last three delivered orders, priced at today's stock and prices; prescription medicines are never repeated. No deal timers, savings nudges or invented badges; the only saving shown is the real gap between the printed MRP and the pharmacy's price.
  - *Nearest-pharmacy dispatch:* partner pharmacies work like dark stores. For orders delivered as soon as possible, the customer's address is ranked against every open, licensed pharmacy that delivers there and has all items in stock, by estimated delivery time (preparation + queue + ride). The nearest gets the order first and its staff are notified; if it does not accept within 60 seconds (`DISPATCH_OFFER_SECONDS`) or declines, the order moves to the next nearest, up to 5 pharmacies (`DISPATCH_MAX_OFFERS`), then is cancelled and refunded. Prices are each pharmacy's own: a pharmacy that would charge more than the total the customer confirmed is skipped, and a paid online order only moves to a pharmacy with the same total. After choosing a location the customer sees a popup naming the nearest pharmacy. Ride time comes from Google's Routes API (two-wheeler) when `GOOGLE_MAPS_SERVER_KEY` is set (enable Routes API on that key, restrict it to the server's IPs); without it, or if Google is slow, the straight-line distance at 18 km/h is used and the screens say "estimate". Booked (scheduled) orders and prescription quotes still go to one chosen pharmacy.
  - *Unanswered orders:* if a pharmacy does not accept a new order within 10 minutes (`ORDER_ACCEPT_MINUTES`; booked orders may wait until an hour before their window) it is cancelled, stock is released, a paid order is refunded and the customer is notified.
  - *Product photos:* pharmacies upload a photo per product (shrunk in the browser to under 200 KB, type checked by content). Photos are stored in the database, stay private until a verifier approves them in Admin → Photos, and only then replace the icon for every customer.
  - *Scheduled delivery:* at checkout a customer can pick a one-hour window up to 2 days ahead, inside the pharmacy's opening hours (weekly timetable and special days apply), at least 90 minutes from now. Booked orders pay the normal delivery fee even in busy times and do not count towards busy-time demand until 45 minutes before the window. The pharmacy can accept a booked order at once but can start packing only 45 minutes before the window, so delivery partners are called at the right time.
  - *Online payment:* orders start as "waiting for payment" with stock held for 15 minutes; unpaid orders expire and release stock. The pharmacy sees an online order only after payment. Cashfree is supported (order creation, server-side payment confirmation with Cashfree, signed and de-duplicated webhooks, amount check). Without Cashfree keys a clearly labelled **demo gateway** is used (refused in production). Retry after failure works. A payment that arrives after an order was cancelled is refunded automatically.
  - *Refunds:* cancelling or rejecting a paid order creates exactly one refund and shows "refund initiated" then "refunded". Admins list and process refunds (`/admin/refunds`). Orders can be refunded by admin for failed deliveries.
  - *Invoice:* `/orders/:id/invoice` is an order summary after the pharmacy confirms. It shows no tax breakup (see gaps).
  - *Delivery partners:* application with documents, admin approval (identity and licence required), online/offline with location. Partners see a nearby job pool (within 5 km of the pharmacy), first to accept wins (enforced by a unique index; concurrent accepts tested). They never see medicine names, prescriptions or customer name beyond first name. Pickup, start, 4-digit delivery code (encrypted, shown only to the customer, 5 attempts), failed-delivery report, release before pickup, earnings.
  - *Tracking:* Socket.IO (`/live`, cookie-authenticated, per-order rooms) with a 10 s polling fallback and a schematic SVG view (not a street map). ETA appears only once a partner has a location, and is labelled an estimate.
  - *Cold-chain* products (`medicines.requires_cold_chain`) are blocked at checkout.
  - *Pages:* `/orders/[id]/pay`, `/delivery`, `/admin/delivery`, `/admin/orders`, `/admin/refunds`.

- **Admin operations (Phase 6):**
  - *Dashboard* (`/admin`): real counts from this database: items needing attention (pharmacy and partner reviews, refunds, tickets, orders waiting for a partner), orders, delivered value, cancellation/failure rate, average time to deliver, orders per day, status mix, top pharmacies and products. Nothing is estimated or invented.
  - *Settings* (`/admin/settings`): delivery fee, free-delivery threshold, platform fee, partner earning and commission rate are now editable with limits and audit logging. Environment variables are only defaults.
  - *Settlements* (`/admin/settlements`): per pharmacy, delivered and not-yet-settled orders are totalled (items value, of which COD, commission, net). Creating a settlement locks those orders so they can't be settled twice; it is refused until a commission rate is set. Admin records the bank transfer reference when paid. Pharmacy owners see their own settlements at `/partner/settlements`.
  - *Support* (`/support`, `/admin/support`): customers raise tickets (optionally linked to an order) and reply; admins reply and move tickets through open, in progress, resolved, closed. Tickets are private to their owner.

- **Admin multi-factor authentication:** administrators must use an authenticator app (TOTP, RFC 6238). Every admin endpoint refuses a session that has not passed MFA (`403 mfa_required`); verification survives token refresh but a new login starts unverified. First login forces enrolment (QR code or manual key); 8 one-time recovery codes are shown once and stored only as hashes. The TOTP secret is encrypted at rest, a used code can't be replayed, and 5 wrong codes lock verification for 15 minutes. Pages: `/admin/mfa`. Demo admin has a fixed dev-only secret `JBSWY3DPEHPK3PXP` (seeded only outside production) so tests and demos can pass MFA.

- **Installable web app (PWA):** the website can be added to a phone's home screen, has an app-style bottom tab bar on phones, an offline page, and never caches private data. The native `apps/mobile` app is optional and paused; the web app covers customer and delivery-partner use.
- **Hosting:** `render.yaml` (API and database on Render) plus the Vercel steps in `DEPLOYMENT.md`. SMS OTP login is off until a sender is added.

## Demo accounts (development only; shared password `DemoPass#2026`)
`demo-customer@`, `demo-owner@` (owns Demo Pharmacy – Jamia Nagar), `demo-pharmacist@`, `demo-delivery@`, `demo-admin@` — all `@trymed.test`.

## Known gaps in Phase 6
- Admin MFA is implemented (see above). There is no self-service MFA reset or disable: a locked-out admin with no recovery code needs a database-level reset by another admin or engineer. Pharmacy and delivery staff accounts do not use MFA.
- No automated payout: settlements are a ledger; transfers happen outside the system. COD cash hand-overs from delivery partners are recorded in `/admin/cod`, but the cash itself moves outside the system.
- Commission is a platform-wide rate with an optional per-pharmacy override (set on `/admin/settlements`; no per-category rates). Analytics have no export, no pharmacy-level or cohort views.
- Support is text only: no attachments, SLAs, assignment to agents, or email/SMS notifications. Staff-side pharmacy and partner support are not built.
- Admin accounts are all-powerful; there are no finer admin roles (finance, support, verifier).

## Known gaps in Phase 5
- **Cashfree calls are written to the documented API but have not been run against the live service** (no credentials here). Signature and webhook verification are tested against a fake server. Test with Cashfree sandbox keys before launch and set `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY` and `CASHFREE_ENV`.
- No GST/tax breakup on the invoice: it needs the pharmacy's tax configuration. The pharmacy's own tax invoice is the legal document.
- Refund completion in live mode relies on the `refund.processed` webhook. Settlements and payouts to pharmacies and partners are not built; partner earnings are a flat `PARTNER_EARNING_PAISE` (default 3000).
- Customer–partner phone masking is not built. Cold-chain delivery is unsupported. Delivery failure refunds are an admin action. The partner app is a mobile web page, not a native app.
- Assignment is first-come from a pool; no automatic dispatch, batching or rider rating.
- WebSocket origin is `NEXT_PUBLIC_WS_URL` (default http://localhost:4000).

## Known gaps in Phase 4
- COD legality for medicines must be confirmed in the legal review. (Payments and delivery arrived in Phase 5.)
- Notifications (push, SMS, email, in-app) are not implemented. Customers and pharmacists see updates by refreshing; pages auto-refresh every 15–20 seconds.
- Callback phone masking and secure real-time chat need a telephony and messaging provider. Clarification messages are text only and polled.
- Controlled-substance (`is_restricted`) policy is a flag only; the real list and rules must come from legal and pharmacy review. Optional OCR is not built and must never auto-approve.
- Multiple pharmacies in one cart are checked out one pharmacy at a time. The fee settings are environment variables (`DELIVERY_FEE_PAISE`, `FREE_DELIVERY_ABOVE_PAISE`, `PLATFORM_FEE_PAISE`) until the admin settings screen exists.

## Known gaps in Phase 3
- Admin multi-factor authentication was added later (see above).
- Document storage is local private disk; production needs private object storage with expiring signed URLs and malware scanning.
- Staff invitations and the Customers/Staff/Reports/Settlements/Support dashboard sections are not built. Orders, prescriptions and callbacks stats appear with their phases.
- Admin catalogue management (adding medicines) is not built; the catalogue is seeded.

- **Admin roles, catalogue and notifications:**
  - *Roles:* `super_admin`, `verifier` (pharmacy, delivery and catalogue verification), `finance` (refunds, settlements, settings read, orders), `support` (tickets, orders). Staff are managed at `/admin/staff` (super admin only). The nav shows only what a role can use.
  - *Catalogue* (`/admin/catalogue`): add, edit and deactivate medicines. Inactive items disappear from search, checkout and quotations. Restricted items always require a prescription.
  - *Notifications:* order and prescription status changes create generic-wording notifications (no medicine names). In-app list and bell on web and mobile; Expo push is sent by an outbox loop when configured and respects the user's preference.
- **Mobile app (`apps/mobile`, Expo):** customer (location, search, cart, COD/demo checkout, prescription upload with consent, pharmacist messages and quotation approval, reorder, order tracking, notifications, support) and delivery partner (apply with document photos, online/offline, jobs, deliver with code, earnings). Pharmacy and admin stay on the web. See `apps/mobile/README.md`. **Not tested on a real phone or emulator.**
- **Hardening and docs (Phase 8):** startup configuration checks in production, axe accessibility pass on 12 pages (0 violations; see `ACCESSIBILITY.md`), `SECURITY.md`, `DEPLOYMENT.md`.

- **Reorder:** "Order again" on any past order (web and mobile) re-adds what is still available at the same pharmacy at today's prices; prescription, cold-chain and unavailable items are skipped and listed.
- **Information pages:** About, Contact, Help, FAQs and Grievance are real; Privacy, Terms, Refund and Prescription policies are drafts describing how the service works today, each with a visible "draft for legal review" banner. They are not legal advice and are not adopted policies. The grievance officer and contact details are still to be named.
- **Optional MFA for pharmacy and delivery accounts** (`/mfa`, or Account → Two-step sign-in): authenticator app, recovery codes, enforced on every request once on, can be turned off with a code; a super admin can reset it for a locked-out user. The mobile app asks for the code at sign-in. Admin MFA stays mandatory.
- **COD cash reconciliation** (`/admin/cod`, finance): per delivery partner, cash collected on delivered COD orders vs hand-overs recorded by finance, with a reference. Deposits cannot exceed the outstanding balance. Partners see what they still owe in the web and mobile apps. Cash itself moves outside the system.

## Not built yet (clearly labelled in the UI)
Street map picker, Google sign-in, SMS sending, product photography, policy text, payout automation, tax breakup on invoices, live Cashfree in the mobile app, push without an EAS project id. MFA is optional (not mandatory) for pharmacy and delivery accounts. Footer links to unbuilt areas open an honest "coming soon" page.

## Run locally
Requires Node 22, PostgreSQL 14+ with PostGIS.
```bash
createdb trymed
psql trymed -f db/migrations/001_core.sql -f db/migrations/002_password_resets.sql -f db/migrations/003_partner.sql -f db/migrations/004_orders_prescriptions.sql -f db/migrations/005_payments_delivery.sql -f db/migrations/006_payments_delivery_tables.sql -f db/migrations/007_admin_ops.sql -f db/migrations/008_admin_mfa.sql -f db/migrations/009_admin_roles.sql -f db/migrations/010_catalogue_active.sql -f db/migrations/011_notifications.sql -f db/migrations/012_pharmacy_commission.sql -f db/migrations/013_cod_deposits.sql
psql trymed -f db/seeds/001_demo_data.sql        # fictional demo data only
cp .env.example apps/api/.env                    # edit DATABASE_URL, secrets, DATA_ENCRYPTION_KEY (openssl rand -hex 32)
cd apps/api && node scripts/seed-demo-accounts.js   # DEV ONLY: demo logins (refuses in production)
cd apps/api && npm i && npm run build && npm start      # :4000
cd apps/web && npm i && npm run build && npm start      # :3000 (proxies /api to :4000)
```
Tests: `cd apps/api && npx jest --runInBand` (e2e tests need the seeded database).

## Demo mode
`OTP_DEMO_MODE=true` returns the OTP in the API response because no SMS provider is connected. It is ignored when `NODE_ENV=production`. In production, set `SMS_GATEWAY_USER` and `SMS_GATEWAY_PASSWORD` (see DEPLOYMENT.md, "Mobile OTP by SMS").

## Credentials needed later
Maps (Mapbox/Google), Cashfree, FCM, SMS provider, object storage, Google client ID. See `docs/ARCHITECTURE.md`.

## Notes
- Demo pharmacies are open during their listed hours (IST); outside them the site correctly shows "currently closed".
- NestJS is pinned to v11 (CommonJS) and TypeScript to 5.9 in `apps/web` for tool compatibility.
