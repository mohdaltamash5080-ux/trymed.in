# Security notes

This describes what the code does today and what it does not. It is not a security audit or a compliance certification. Independent penetration testing and legal review are required before handling real patients, prescriptions or money.

## What is implemented
- **Passwords:** argon2id. OTP codes and delivery codes are stored hashed or encrypted, with attempt limits (delivery code: 5 attempts).
- **Sessions:** short-lived access JWT plus rotating refresh sessions. Web uses httpOnly cookies; the mobile app sends `X-Client: mobile` and keeps tokens in the platform secure store (Expo SecureStore).
- **Roles:** every route is guarded by role. Pharmacy data is scoped to the caller's pharmacy. Only registered pharmacists review prescriptions. Delivery partners never see medicine names or prescriptions.
- **Admin:** TOTP multi-factor authentication is required for every admin endpoint (secret encrypted at rest, replay protection, lockout after 5 failures, hashed recovery codes). Admin roles (`super_admin`, `verifier`, `finance`, `support`) limit what each staff account can do; an endpoint with no role annotation is super-admin only. Staff cannot change or deactivate their own account. Pharmacy and delivery accounts can opt in to the same authenticator-app MFA; once on, every request in a session is refused until the code is entered, and a super admin can reset it for a locked-out user.
- **Data at rest:** bank account numbers, MFA secrets and delivery codes are AES-256-GCM encrypted with `DATA_ENCRYPTION_KEY`. Uploaded documents and prescriptions are stored outside the web root, type-checked by content, and only served to authorised users.
- **Payments:** the server computes all prices; the client never sends amounts. Cashfree payments are confirmed by asking Cashfree directly (never from the browser), and webhooks are verified with HMAC. Card and UPI details never reach this system. The demo gateway refuses to run in production.
- **Transport and headers:** `helmet` defaults, strict CORS to `WEB_ORIGIN`, global rate limiting plus tighter limits on login, OTP, payment verification and order placement, request validation that rejects unknown fields.
- **Privacy:** notifications and push payloads use generic wording (no medicine names). Prescriptions are shared with exactly one pharmacy after recorded consent.
- **Startup checks:** in production the API refuses to start with placeholder or short JWT secrets, a malformed encryption key, `OTP_DEMO_MODE=true`, a non-https or localhost `WEB_ORIGIN`, or a missing SMS key (`apps/api/src/config/validate-env.ts`, unit-tested).
- **Tests:** 120 automated tests (API end to end against a real database) cover auth, MFA, role boundaries, prescriptions, payments, refunds, delivery, settlements and notifications.

## Known gaps (do not launch without addressing)
- No penetration test or dependency/SAST scanning pipeline has been run.
- MFA is mandatory for admins only. Pharmacy and delivery accounts can opt in (`/mfa`), but it is not enforced; customers have none. Decide whether to make it mandatory for pharmacy owners and pharmacists before launch.
- Rotating `DATA_ENCRYPTION_KEY` or JWT secrets has no tooling; there is a single key and no key-versioning.
- Uploaded files have no antivirus scan.
- No phone-number masking between customer and delivery partner.
- Access-token revocation relies on short expiry; there is no deny-list.
- Audit logging exists for settings, staff and refunds but is not tamper-evident and has no log shipping.
- Prescription-only vs restricted classification is seed data and needs review by a qualified regulatory professional.
- Backups, retention and deletion policies for personal and health data are not implemented (see `DEPLOYMENT.md`).
- Compliance with the Digital Personal Data Protection Act, Drugs and Cosmetics rules and e-pharmacy regulation has not been assessed.

## Reporting
Until a contact is set up, report issues to the repository owner privately. Do not post vulnerabilities publicly.
