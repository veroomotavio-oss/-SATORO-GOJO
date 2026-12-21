# SATORO GOJO

A black-and-purple business workspace for web and Android, built with Expo and React Native.

## Current foundation

- Capture business opportunities with a target audience, customer problem and proposed solution.
- Approve an opportunity to create a project and starter validation tasks.
- Create projects and assign prioritized tasks.
- Track open and completed work.
- Save and organize research, customer insights, decisions, finance and marketing notes.
- Local persistence through AsyncStorage.
- **GOJO AI Agent workspace (foundation mode):** task intake, project assignment and a visible work queue.

## Free-first AI-agent roadmap

The current Agent screen is an honest foundation, not a connected AI agent yet. It does not claim to generate AI answers or execute external actions. We will keep development free until the product starts earning, then evaluate paid providers based on quality, reliability and total cost.

Planned stages:
1. Secure server-side AI gateway with provider-neutral configuration; never place API secrets in the mobile app.
2. AI conversation, task planning and structured outputs.
3. Business CRM, offers, invoices and reporting.
4. Official email/messaging/payment integrations, added one at a time.
5. Approval-controlled automation, audit history and spending limits.

External actions must use official APIs, user-granted permissions and explicit approval for sensitive operations. Payment providers process payments; the app must not store raw card details.

## Run the project

```bash
npm install
npx expo start
```

Press `w` for web, or scan the Expo QR code with Expo Go for Android development.

## Build outputs

- Web static export: `npm run build:web`
- Android preview APK: `npm run build:android`

Android cloud builds use Expo Application Services (EAS) and require an EAS account/login.

## Validation

```bash
npm run typecheck
npm run build:web
```

## Current boundaries

Workspace data is stored locally on the device/browser and does not automatically sync. There is currently no live AI backend, user accounts, cloud sync, multi-user collaboration, external app integrations or payment processing. These are roadmap items, not completed features.

## App identity

- Expo name: SATORO GOJO
- Expo slug: `satoro-gojo`
- Android application ID: `com.satorogojo.app`
