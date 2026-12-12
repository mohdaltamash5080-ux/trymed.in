# TRYMED — Architecture (Phases 1–2)

**Tagline:** Medicines. Minutes away.
**Market:** India · **Model:** hyperlocal pharmacy marketplace (no own inventory)

> Legal note: implementing these features does not make the platform legally compliant. Drug-licence, pharmacist, online-sale, data-protection (DPDP Act) and payment rules need professional legal, pharmacy and cybersecurity review before any real dispensing.

## 1. System architecture

```
 Customer web (Next.js PWA)   Pharmacy dash*   Admin*   Mobile apps (Expo)*
            \                      |             |          /
             \_____________ REST + WebSocket (NestJS API) __/
                                   |
        +--------------------------+---------------------------+
        |                          |                           |
  PostgreSQL + PostGIS          Redis                 Object storage*, FCM*,
  (system of record,        (OTP rate limits,         Cashfree*, SMS/OTP*,
   geospatial queries)       cache, queues)           Maps*
```
`*` = later phases / external credentials.

Phases 1–2 deliver: customer web app, NestJS API, PostgreSQL/PostGIS schema, auth, addresses, nearby-pharmacy discovery, medicine search.

## 2. Monorepo layout

```
trymed/
  docs/ARCHITECTURE.md
  db/migrations/        # ordered SQL migrations
  db/seeds/             # fictional Delhi demo data (labelled)
  apps/api/             # NestJS (auth, users, addresses, pharmacies, medicines, categories)
  apps/web/             # Next.js + Tailwind customer site
  .env.example
  README.md
```
Phases 3–7 add `apps/pharmacy`, `apps/admin`, `apps/mobile`, `apps/delivery` sharing the same API.

## 3. Database relationships (Phase 1–2 tables)

- `users` 1—1 `customer_profiles`; `users` 1—N `patient_profiles`, `addresses`, `sessions`
- `pharmacies` 1—N `pharmacy_licences`, `pharmacists`, `pharmacy_inventory`
- `medicine_categories` 1—N `medicines`
- `medicines` 1—N `pharmacy_inventory` (per-pharmacy price/stock), `pharmacy_inventory` 1—N `medicine_batches`
- `service_areas` (PIN codes / polygons) gate serviceability
- `consent_records`, `audit_logs` attach to `users`

Geospatial: `pharmacies.location` and `addresses.location` are `geography(Point,4326)` with GiST indexes; nearby query uses `ST_DWithin` and `ST_Distance`, filtered by each pharmacy's own `delivery_radius_m`.

Eligibility rule for a pharmacy to appear: `verification_status = 'approved'`, not paused, within its coverage radius, open now (or opening later today), and has a licence on file. Demo pharmacies are flagged `is_demo = true` and never described as verified real businesses.

## 4. Auth design

- Mobile OTP: 6-digit code, hashed, 5-min expiry, 5 attempts, per-number and per-IP rate limits. Without an SMS provider configured the API runs in clearly labelled **demo mode** (code returned only when `OTP_DEMO_MODE=true`, never in production).
- Email + password: argon2id hashing.
- Sessions: short-lived JWT access token + rotating refresh token stored hashed server-side, delivered as httpOnly, SameSite cookies; logout revokes.
- RBAC roles: customer, pharmacy_owner, pharmacist, pharmacy_staff, delivery_partner, admin.
- Google sign-in: optional, requires `GOOGLE_CLIENT_ID`; disabled otherwise.

## 5. Design system

| Token | Value | Use |
|---|---|---|
| Primary green | #146C43 | Primary actions |
| Dark green | #0D4F32 | Hover, headings on tint |
| Mint | #EAF5EE | Tinted surfaces |
| Cream | #FAFAF7 | Page background |
| Charcoal | #202420 | Text, footer, dark surfaces |
| Secondary text | #6B7280 | Meta text |
| Accent orange | #E88B32 | Delivery time, highlights only |
| Error red | #DC2626 | Errors |
| Border | #E5E7EB | Subtle borders |

Inter font, 6px radius on cards/buttons, Lucide line icons, no gradients, minimal shadows.

## 6. External services needing credentials

| Service | Env vars | Phase |
|---|---|---|
| PostgreSQL + PostGIS | `DATABASE_URL` | 2 |
| Redis | `REDIS_URL` | 2 |
| JWT secrets | `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | 2 |
| SMS/OTP sender (android-sms-gateway) | `SMS_GATEWAY_USER`, `SMS_GATEWAY_PASSWORD` | 2 (demo mode otherwise) |
| Google sign-in | `GOOGLE_CLIENT_ID` | 2 (optional) |
| Maps (Mapbox/Google) | `NEXT_PUBLIC_MAPS_KEY` | 2 (map picker) |
| Cashfree | `CASHFREE_APP_ID/SECRET_KEY/ENV` | 5 |
| FCM | `FCM_*` | 5/7 |
| Object storage | `STORAGE_*` | 3/4 |
