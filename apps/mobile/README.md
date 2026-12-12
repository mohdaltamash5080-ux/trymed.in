# TRYMED mobile (Expo)

Customer and delivery-partner app. Pharmacy and admin tools stay on the web dashboard (they handle prescriptions, payments and settings); those accounts see a "use the web dashboard" screen.

## Run

```bash
cd apps/mobile
npm install --legacy-peer-deps
EXPO_PUBLIC_API_URL=http://<api-host>:4000 npx expo start
```

- Android emulator: `http://10.0.2.2:4000`. Physical phone: your computer's LAN IP. The default is `http://localhost:4000` (works for the web preview only).
- The API must be running (`OTP_DEMO_MODE=true` in development shows the OTP on screen).
- Demo accounts: `demo-customer@trymed.test` and `demo-delivery@trymed.test`, password `DemoPass#2026` (development seed only).

## What is verified, and what is not

Verified here: `tsc --noEmit` is clean; `expo export` bundles for web and Android; the customer flow (login, PIN, search, cart, COD checkout, order page) and the delivery dashboard (go online, jobs, earnings) were exercised in the web build against the real API.

**Not verified: any real phone or emulator.** Native-only behaviour (GPS, secure storage, image picker, push, background state) is untested.

## Known limits

- Payments: cash on delivery and the labelled demo gateway only. Live Razorpay needs a development build with the native SDK; it is not wired here.
- Push notifications need an EAS project id (`extra.eas.projectId` in `app.json`) and a physical device. Without it the in-app Notifications list still works.
- Prescription upload takes photos only (camera or gallery). PDFs and family-member profiles are managed on the website.
- Delivery partner location is shared only while the app is open (no background tracking).
- The tracking map is schematic (no map tiles).
