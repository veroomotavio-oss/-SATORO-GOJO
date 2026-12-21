# SATORO GOJO

A black-and-purple business workspace for web and Android, built with Expo and React Native.

## Functional MVP features

- Capture business opportunities with a target audience, customer problem and proposed solution.
- Approve an opportunity to create a project and three starter validation tasks.
- Create projects and assign prioritized tasks to them.
- Track open and completed work.
- Open a dedicated project workspace with an evidence-first six-step launch playbook.
- Save and organize research, customer insights, decisions, finance and marketing notes.
- Live dashboard counts for projects, opportunities and tasks.
- Local persistence through AsyncStorage.

## Run the project

```bash
npm install
npx expo start
```

Press `w` for web, or scan the Expo QR code with Expo Go for Android development.

## Build outputs

- Web static export: `npm run build:web`
- Android preview APK: `npm run build:android`

Android cloud builds use Expo Application Services (EAS) and require an EAS account/login. The preview profile is configured to produce an APK.

## Validation

```bash
npm run typecheck
```

A GitHub Actions workflow is configured to run the TypeScript check on pushes and pull requests.

## Current boundaries

This is a functional local-first MVP, not yet the full autonomous AI platform. It currently has no AI model/backend, user accounts, cloud sync, multi-user collaboration, external app integrations, payment processing or deployed public website. Data stays in the browser or device where it was entered; it does not automatically sync between web and Android. The launch playbook is a reusable planning template, not AI-generated market research.

## App identity

- Expo name: SATORO GOJO
- Expo slug: `satoro-gojo`
- Android application ID: `com.satorogojo.app`
