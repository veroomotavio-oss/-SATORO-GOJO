# Item 11 — Expo / EAS free setup (owner steps)

Status: NOT DONE until the owner creates the free Expo account, links the
project, stores `EXPO_TOKEN` as a GitHub secret, and item 12 produces a
real APK. No account or token was created by Satoro. No money needed.

## Facts checked 2026-12-24

1. Expo Free plan: $0, up to 15 Android + 15 iOS cloud builds/month,
   low-priority queue (can wait 90+ min at peak), 45-minute build cap.
   Treat builds as scarce: batch changes, one preview APK per test round.
2. `app.json` already set: name `SATORO GOJO`, slug `satoro-gojo`,
   Android package `com.satorogojo.app`, owner `satorogojo`.
   Warning: if the owner's Expo username is not `satorogojo`, change
   `expo.owner` to the real username before linking, or linking fails.
3. `eas.json` already set: `preview` = internal APK (phone test),
   `production` = app-bundle (Play Store later). `development` profile
   added in this change for a dev-client APK if ever needed.
4. No `extra.eas.projectId` yet: project is not linked. That is the
   one-time owner step below.
5. `node scripts/eas-config-check.mjs` validates the config offline,
   no account/token/network, and rejects any committed token.

## Owner steps (numbered)

1. Open expo.dev in Chrome, Sign up free with your email. No card.
2. Pick a username. If it is not `satorogojo`, tell Satoro the exact
   username so `app.json` owner is fixed before linking.
3. Expo dashboard → profile → Settings → Access Tokens → Create token.
   Name it `SATORO-GOJO-GitHub`. Copy it once. Never send it in chat.
4. GitHub repo `-SATORO-GOJO` → Settings → Secrets and variables →
   Actions → New repository secret.
5. Name: `EXPO_TOKEN`. Secret: paste the token. Add secret.
6. Tell Satoro "done". Satoro verifies the secret name exists (value
   stays hidden), then item 12 runs the existing manual workflow
   **Build SATORO GOJO Android APK**, which links/initializes the EAS
   project under your account and builds the preview APK.
7. Download the `satoro-gojo-preview-apk` artifact from the workflow
   run, install on the TECNO (item 13 device test).

## Honest limits

1. Free queue can be slow; a build is not instant.
2. 15 Android builds/month cap; failed builds may still count.
3. EAS stores the Android signing keystore on Expo servers once
   generated; keep the Expo account safe, it owns future updates.
4. This step alone does not prove the app works on the phone.
