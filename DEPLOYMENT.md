# Deployment guide

This is a checklist for a first staging/production setup. Nothing here has been run on real infrastructure.

## Components
- PostgreSQL 14+ with PostGIS (managed service recommended, with automated backups and point-in-time recovery)
- API (`apps/api`): Node 22, one or more instances. Socket.IO live tracking needs sticky sessions or a Redis adapter if you run more than one instance (not configured).
- Web (`apps/web`): Next.js, proxies `/api/*` to the API.
- Private file storage for prescriptions and documents (`STORAGE_DIR`: persistent, private, backed up; object storage with encryption is the right long-term home and is not implemented).
- Mobile: build with EAS (`apps/mobile`).

## Steps
1. Create the database and apply migrations in order: `db/migrations/001` through `011` (`psql -f` each). Do **not** load `db/seeds` (fictional demo data) or run `seed-demo-accounts.js` (it refuses in production).
2. Generate secrets: `openssl rand -hex 32` for `DATA_ENCRYPTION_KEY`; long random values for `JWT_ACCESS_SECRET`. Store them in a secrets manager, not in the repo. Back up the encryption key separately: losing it makes encrypted bank and MFA data unrecoverable.
3. Set environment (see `.env.example`): `NODE_ENV=production`, `DATABASE_URL`, `WEB_ORIGIN=https://your-domain`, the SMS settings (see "Mobile OTP by SMS" below), `STORAGE_DIR`, and `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY` and `CASHFREE_ENV` (`sandbox` for test money, `production` for real money) for online payments. `OTP_DEMO_MODE` must be unset or false. The API will refuse to start if these are wrong.
4. Mobile OTP is sent by `auth/sms.service.ts` (Fast2SMS or an Android phone; see below). Without the two SMS values, mobile OTP stays off and email sign-in still works.
5. Terminate TLS in front of both services and set HSTS. Restrict the database to the API's network.
6. Create the first super-admin directly in the database, enrol MFA at first login, then create other staff from `/admin/staff`.
7. In the Cashfree dashboard (Developers → Webhooks) add the endpoint `https://<your-api>/payments/webhook` for payment and refund events. Payments are confirmed with Cashfree directly even without it; the webhook covers customers who close the page early and finishes refunds.
8. Mobile: set `EXPO_PUBLIC_API_URL` to the public API, add an EAS project id for push, and build with EAS. Live Cashfree in the app needs the native SDK and a development build.
9. Settings (`/admin/settings`): set the commission rate before creating settlements.

## Operations you still need to build or decide
- Monitoring, alerting and centralised logs; uptime checks on `/health`.
- Backups tested by restore; retention and deletion policy for health-related data.
- Payout automation to pharmacies and delivery partners (COD hand-overs are recorded in `/admin/cod`, but the cash itself moves outside the system).
- A real SMS provider, email sender, product photography and policy text (terms, privacy, refunds) reviewed by counsel.
- Load testing; the PostGIS queries are indexed but have only been run on demo-sized data.

## One-server quick start (Docker + automatic HTTPS)
Files are in `deploy/`. **These were written and syntax-checked (`docker compose config`) but never run, because the build environment had no Docker daemon.** Expect to fix small things on the first run. The API itself was started in production mode and its startup checks behave as described.

Needs a Linux server with Docker, ports 80 and 443 open, and your domain's DNS **A record pointing at the server's IP** (Caddy cannot get a certificate until it does).

```bash
git clone <your repo> trymed && cd trymed
cp deploy/.env.example deploy/.env      # fill DOMAIN, DB_PASSWORD, JWT_ACCESS_SECRET, DATA_ENCRYPTION_KEY
docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d --build
LOAD_SEED=1 ./deploy/migrate.sh         # applies migrations; LOAD_SEED=1 also loads the fictional demo pharmacies/medicines
docker compose -f deploy/docker-compose.yml --env-file deploy/.env exec -e ADMIN_EMAIL=you@example.com -e ADMIN_NAME="Your Name" -e ADMIN_PASSWORD='a-long-password' api node scripts/create-admin.js
```
Then open `https://your-domain`, sign in as that admin, and set up your authenticator app (mandatory for admins).

What this setup does and does not give you:
- **Email sign-in works; mobile OTP is switched off** (the login page hides it) until an SMS sender is configured. Cash on delivery works; online payment needs the Cashfree keys.
- **No demo logins.** The shared demo password must never exist on a public site. To see the pharmacy side: register a pharmacy through the site, then approve it from the admin dashboard. The seeded demo pharmacies have no owner accounts.
- If you load the demo catalogue on a public domain, anyone can browse it (it is labelled fictional). To keep a preview private, enable the `basic_auth` line in `deploy/Caddyfile` and set `PREVIEW_PASSWORD_HASH`.
- `TRUST_PROXY_HOPS=1` (already in the compose file) makes the API use the real visitor IP, which Caddy sets. Without it every visitor shares one rate-limit bucket; with too high a value, visitors could spoof their IP. Keep it equal to the number of proxies in front of the API.
- Back up the `dbdata` and `private` volumes and keep `DATA_ENCRYPTION_KEY` safe.
- Mobile app: build with `EXPO_PUBLIC_API_URL=https://your-domain/api`. Caddy sends `/api/*` and `/socket.io/*` straight to the API; the app derives the live-tracking address from the domain.

---

## Option B: website on Vercel, API and database on Render

Nothing in this section has been run against real Vercel or Render accounts (this workspace cannot reach them). The Render migration runner was tested against a blank local PostgreSQL; everything else is configuration to check on first deploy.

### 1. Render: database and API
1. Push the repository to GitHub. In Render choose **New, Blueprint** and select the repo. It reads `render.yaml` and creates a PostgreSQL 16 database and the API service (Docker, with a 5 GB persistent disk at `/data/private` for prescription files).
2. Fill in the values the Blueprint asks for:
   - `WEB_ORIGIN`: your final site address, for example `https://trymed.in` (must be https).
   - `DATA_ENCRYPTION_KEY`: run `openssl rand -hex 32`. **Back it up somewhere safe.** Without it stored documents cannot be read.
   - Cashfree and SMS values can stay empty for now. The API starts with a warning, online payment is hidden and OTP login is off.
3. On first start the API applies all migrations itself (`RUN_MIGRATIONS=1`). The database needs the `postgis`, `pg_trgm`, `pgcrypto` and `citext` extensions. If migration 001 fails on `postgis`, check Render's current docs for PostGIS support on your database plan, or use a database host that has it.
4. Open `https://<your-api>.onrender.com/health`. It should return `{"status":"ok"}`.
5. Create the first admin from the Render **Shell** tab of the API service: `ADMIN_EMAIL=you@example.com ADMIN_NAME="Your Name" ADMIN_PASSWORD='<12+ characters>' node scripts/create-admin.js`. Sign in at `/login` and set up two-step sign-in, which is compulsory for admins.
6. Do **not** set `LOAD_SEED`. The demo catalogue and demo accounts are for a clearly labelled test site only, and the script refuses them in production unless `ALLOW_DEMO_SEED=1`.

### 2. Vercel: website
1. **Add New Project**, import the repo, set **Root Directory** to `apps/web`. Framework: Next.js.
2. Environment variables:
   - `API_URL` = `https://<your-api>.onrender.com`. The site proxies `/api/*` to it, which keeps login cookies on your own domain.
   - Leave `NEXT_PUBLIC_WS_URL` **unset**. Live tracking then refreshes every 10 seconds instead of over a socket, because a socket cannot go through Vercel's proxy and a cookie on another domain would not be sent.
3. Deploy, then add your domain under **Settings, Domains** and follow the DNS instructions. Set the same address as `WEB_ORIGIN` on Render and redeploy the API.

### 3. Things to check on the first deploy
- **Client IP and rate limits.** `TRUST_PROXY_HOPS=2` assumes Vercel then Render's proxy. After deploying, call `/api/health` twice from two networks and check the API's logged or throttled IPs differ. If every user appears with the same IP, the value is wrong, and one person's abuse would lock out everyone.
- **Prescription uploads.** Up to 5 photos of 5 MB go through Vercel's proxy. If large uploads fail with a 413 or similar, tell me and I will add an upload path straight to the API host.
- **Cold starts.** Paid Render services stay on. Free ones sleep, which is not acceptable for orders.
- **Region.** Render's nearest region to India (Singapore at the time of writing) adds latency. For real customer data in India, check your own legal advice on where it may be stored.
- **Backups.** Turn on Render's database backups and snapshot the disk. The disk is the only copy of uploaded prescriptions.

## Google Maps (map pin picker)

The pin-on-map location picker (header location, checkout address, pharmacy registration) switches on when the website has `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`. Without it the app falls back to GPS and PIN code.

1. In Google Cloud, create a project and turn on billing (Maps has a free monthly allowance).
2. Enable **Maps JavaScript API**, **Places API (New)** and **Geocoding API**.
3. Create an API key and restrict it: **HTTP referrers** = `https://trymed.in/*`, `https://www.trymed.in/*`, `https://trymed.vercel.app/*`; **API restrictions** = the three APIs above. Set a daily quota/budget alert.
4. Add the key to Vercel as `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` (production and preview) and redeploy. The key is public in the browser by design, so the referrer restriction is what protects it.

### Delivery time from Google (nearest-pharmacy dispatch)

The server ranks pharmacies by road time using Google's **Routes API**. In the same Google Cloud project: enable **Routes API**, create a second key (not the browser key), restrict it to the Routes API, and add it on Render as `GOOGLE_MAPS_SERVER_KEY`. Google bills per route element; results are cached for 10 minutes per customer location and at most 8 pharmacies are asked per request. Without the key everything still works using straight-line estimates, shown as "estimate".


## Mobile OTP by SMS

`auth/sms.service.ts` sends the login code. Mobile login stays hidden on the website until a sender is configured. Email sign-in always works.

### Option A (recommended): Fast2SMS, a hosted API (no phone needed)

India requires app-sent SMS to go through a registered sender and approved message template (DLT). One-time steps:

1. Create a Fast2SMS account and recharge the wallet.
2. Register on a DLT portal as a business (entity), register a 6-letter **sender ID / header** (for example `TRYMED`), and register an **OTP template** with exactly one variable, for example: `{#var#} is your TRYMED login code. It is valid for 5 minutes. Do not share it with anyone.` Fast2SMS says its DLT support helps with this. Registration costs money (about ₹5,900 a year with GST was quoted by one source) and approval can take days.
3. In Fast2SMS, note the **API key** (Dev API) and the approved template's **message ID**.
4. On Render, set `FAST2SMS_API_KEY`, `FAST2SMS_SENDER_ID` and `FAST2SMS_TEMPLATE_ID`, then redeploy. All three are needed together. Never paste the key in chat or commit it.
5. Check `GET /auth/config`: `otpAvailable` becomes `true` and the login page shows the mobile tab. Test with your own number first.

Fast2SMS also offers a "Quick SMS" route without DLT, but its messages can be held for review before delivery and it is meant for testing and internal alerts, so it is not used for login codes.

### Testing with Fast2SMS's free credit (no DLT yet)

Fast2SMS says new accounts get a free ₹50 credit for **Quick SMS**. To try mobile login with that:

1. In Fast2SMS, open Settings > API Key, copy the key and turn on **Quick API Access**. Their page also says a first recharge of ₹100 or more may be needed before the first Quick SMS; try the free credit first.
2. On Render, set `FAST2SMS_API_KEY` and `FAST2SMS_ROUTE=q` (nothing else), then redeploy. The API logs a warning that this is the test route.
3. Test with your own number. The text shows the sender as "RANDOM", may be held for review before it arrives, and Fast2SMS does not say whether login codes are allowed on this route, so it may be rejected. Pending or rejected messages appear in the Fast2SMS panel under Delivery Report > Pending SMS.
4. Before real customers, remove `FAST2SMS_ROUTE` and finish the DLT setup in Option A.

### Option B: your own Android phone (pilot only)

[android-sms-gateway](https://github.com/capcom6/android-sms-gateway) in Cloud Server mode: install the APK from its Releases page, switch on Cloud Server, start the service, and set `SMS_GATEWAY_USER` and `SMS_GATEWAY_PASSWORD` (optional `SMS_GATEWAY_URL` for a private server). The phone must stay on, charged and online, carriers may throttle or block app-sent texts from a normal SIM, so use it only for a pilot.

If both are configured, `SMS_PROVIDER` (`fast2sms` or `sms-gate`) picks one; the default is Fast2SMS. `SMS_MAX_PER_HOUR` (default 60) caps total codes per hour. A failed send returns a friendly 503 that mentions email sign-in, and the code is never logged.


## Medicine name list
The API image contains `db/data/indian_medicine_data.csv.gz` (MIT licence, attribution in `db/data/`). To load it into the catalogue set `IMPORT_MEDICINES=1` on the API service and redeploy: it runs in the background after the migrations, takes a minute or two, and adds roughly 170 MB to the database (check your plan's disk limit first). It is safe to repeat, so remove the variable afterwards. Imported medicines are all prescription-only; an admin can mark genuinely over-the-counter ones in the catalogue.

### Creating or recovering the super admin without a shell (free Render plan)
In the API service's Environment settings, add `CREATE_ADMIN=1`, `ADMIN_EMAIL`, `ADMIN_NAME` and `ADMIN_PASSWORD` (12+ characters), then save. On start the API creates a super admin only if none exists and the email is free. Afterwards delete all four variables so the password does not stay stored.


## Email OTP (MojoAuth)

The "Email OTP" tab on the login page sends a code to the person's email and signs them in, or creates a customer account for a new email. MojoAuth sends the email and checks the code; TRYMED never sees or stores the code.

1. Create a MojoAuth account and an application, and copy its API key.
2. On Render, open the API service, Environment, and add `MOJOAUTH_API_KEY` with that key. Saving restarts the API. Never paste the key in chat or commit it.
3. Optional: `EMAIL_OTP_MAX_PER_HOUR` (default 100) caps codes per hour across all users to protect the MojoAuth quota.

Until the key is set the tab is hidden. Administrator accounts cannot use email codes; they sign in with a password and an authenticator code. Each email can request 3 codes in 10 minutes and has 5 wrong tries per code.
