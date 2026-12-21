# SATORO GOJO

A black-and-purple business workspace for web and Android, built with Expo and React Native.

## Current MVP features

- Opportunity capture with audience, problem and proposed solution.
- Approve an opportunity to create a project and starter validation tasks.
- Create projects and add prioritized tasks.
- Track open and completed tasks.
- Save and organize business research and notes.
- Dashboard metrics update from workspace data.
- Local persistence using AsyncStorage (data stays on the device/browser where it was entered).

## Run locally

```bash
npm install
npx expo start
```

Press `w` for web or scan the Expo QR code with Expo Go for Android development.

## Type checking

```bash
npm run typecheck
```

## Important limitations

This is an early functional MVP. It does not yet include user accounts, cloud synchronization between devices, an AI model/backend, external app integrations, payments, or a production Android APK. Local workspace data is stored on the current device/browser and is not automatically shared across platforms.

## App identity

- Expo name: SATORO GOJO
- Android application ID: `com.satorogojo.app`
- Expo slug: `satoro-gojo`
