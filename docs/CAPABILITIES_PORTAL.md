# Capabilities & Customer Portal — implementation spec

Owner checklist items covered: voice wake/tap-to-talk/spoken briefing, push/alarm
approval alerts, calendar/reminders/meeting booking, file storage, customer
portal (demo/invoice/progress). Real phone call stays later/paid/approved.

## Honest status (read this first)

Implemented now, code-only, no secrets, no spend — `src/capabilities.mjs`
(+ `.d.mts`, tests in `src/capabilities.test.mjs`):

- Capability detection model: platform × build × feature × permission ×
  backend-configured flags → per-action `allowed` / `blocked`, where every
  block carries the **exact owner action** that unblocks it.
- Permission states: `granted | denied | undetermined | blocked | unavailable`.
- Calendar event/reminder model (validation, IANA timezone, reminder offsets,
  conflicts, proposed meeting slots, RFC 5545 `.ics` generation).
- File metadata validation + access decisions (allowlist, size cap, no paths,
  no executable/HTML/SVG, internal storage keys only, customer scoping).
- Customer-portal view/access-token model: **hashed token only** (SHA-256),
  expiry (exclusive), revocation, rotation, max-uses, view scoping, and a
  portal-view builder that drops other customers' records and secret fields.
- Spoken-briefing text chunking; notification/alarm *plans*.

**Not implemented / not delivered — do not advertise any of these yet:**
no native modules were added, no packages installed, `app.json`/`package.json`
unchanged by this slice. Nothing records audio, speaks, sends push, rings an
alarm, syncs a calendar, uploads a file, or hosts a portal. A capability is
`verified` in the model only with recorded passed evidence
(`{passed, testedAt, testedOn}`) from a real device/host; detection alone is
`ready_to_attempt`, and `deliveryClaim` is always `false` in this module.

## How adapters must use the model

1. Build an environment descriptor from real platform APIs (never hard-code
   `true`): `platform`, `isPhysicalDevice`, `nativeBuild` (false in Expo Go),
   `secureContext` (web), `features{}`, `permissions{}`, `backend{}` booleans,
   `ownerApprovals{}`. Missing values default to false/`unavailable`.
2. Before any action call `gateCapabilityAction(...)`. If `blocked`, show
   `ownerAction` verbatim and stop — do not retry-loop permission prompts.
3. If `allowed`, the adapter may *attempt* the action. Record the real result
   (scheduled id, push receipt, sync ref, storage key + hash) before claiming
   anything happened. Plans/records in this module stay `scheduled:false`,
   `syncState:'internal_only'`, `uploadState:'not_uploaded'`,
   `hosted:false` until an adapter replaces them with evidence.

## Expo / Android implementation steps (next slice, needs owner go-ahead)

Packages to add then (versions pinned to the installed Expo SDK 54 at that
time; none added now): `expo-notifications`, `expo-calendar`,
`expo-document-picker`, `expo-file-system`, `expo-speech`, `expo-device`,
`expo-constants` (already present). Speech recognition and wake word have no
first-party Expo module: use a maintained config-plugin module (e.g.
`expo-speech-recognition`) for tap-to-talk, and a permitted on-device
wake-word engine for wake — both require a **development/production build**,
not Expo Go. Evaluate licence/cost before choosing a wake-word engine; a
paid engine needs explicit owner approval. Interim: tap-to-talk first.

`app.json` additions when those modules land (illustrative, not applied):

```json
{
  "expo": {
    "plugins": ["expo-notifications", "expo-calendar", "expo-document-picker"],
    "android": {
      "permissions": [
        "android.permission.RECORD_AUDIO",
        "android.permission.POST_NOTIFICATIONS",
        "android.permission.READ_CALENDAR",
        "android.permission.WRITE_CALENDAR"
      ]
    }
  }
}
```

- **Voice:** request mic permission at first use (`undetermined` → system
  prompt; `denied/blocked` → owner action points to Settings, per the model).
  Wake listening must run in a foreground service with a visible notification
  on Android; expect OEM battery killers (TECNO included) — test on the real
  phone, add a battery-optimisation exemption prompt only if the owner agrees.
  Spoken briefing: feed `chunkSpeechText()` output to `expo-speech`; briefing
  content from real records only.
- **Push (remote):** `expo-notifications` + EAS project; Android needs FCM
  credentials and iOS APNs credentials in EAS/backend secrets (never in app
  code or git). Register the Expo push token per device on the backend, send
  via Expo Push API from the backend only, store receipts/tickets, prune
  `DeviceNotRegistered` tokens. Local notifications (reminders/approvals
  scheduled on-device) need no backend — the model gates them separately.
- **Alarm alerts:** Android exact alarms need `SCHEDULE_EXACT_ALARM`
  (user-grantable in Settings > Alarms & reminders; Android 13+ defaults it
  off for most apps) — `USE_EXACT_ALARM` is Play-policy-restricted to
  alarm-clock/calendar apps, do not claim it. Fallback when not granted:
  inexact notification + in-app banner, labelled as such. iOS/web: no exact
  alarm; use a normal notification (model returns `platform_unsupported`).
- **Calendar:** internal events/reminders work today as models; schedule
  local notifications from `reminderSchedule()` in the adapter. Device sync
  via `expo-calendar` after permission; external invites only through a
  connected calendar account (official OAuth on backend) + per-invite owner
  approval (`send_meeting_invite` gate). Web route: download `toICalendar()`
  output as `.ics`.
- **Files:** pick with `expo-document-picker`, validate with
  `validateFileMetadata()` *before* upload, upload to a **private** bucket
  via short-lived signed URLs issued by the backend, then `markFileStored()`
  with the internal object key + SHA-256 of contents. Downloads likewise via
  signed expiring URLs after `fileAccessDecision()`. Server must re-validate
  type/size, scan where feasible, and never trust the client MIME type.
  Cover files in export/backup and deletion records (security-backup slice).

## Web implementation steps

- Serve over HTTPS (secure context) — mic, notifications and web push are
  unavailable otherwise; the model blocks with that exact owner action.
- Tap-to-talk: `webkitSpeechRecognition` where present (Chrome-class
  browsers); feature-detect, never assume. Spoken briefing:
  `speechSynthesis`. Wake word: not offered on web.
- Push: service worker + Push API + VAPID keys (private key on backend only),
  subscription stored per browser; respect denied permission (no re-prompt).
- Calendar: `.ics` download/import. Files: `<input type=file>` + same
  metadata validation and signed-URL flow as Android.

## Customer portal — auth & hosting spec (not hosted yet)

Goal: a customer sees only their own demo / invoice / progress, via a link
the owner shares, expiring and revocable. No customer passwords in v1.

### Token lifecycle

1. Backend generates the token with a CSPRNG: 32 random bytes, base64url
   (≥32 chars; model rejects shorter/non-URL-safe). Plaintext token is shown
   to the owner **once** for sharing and never stored or logged.
2. Store only `tokenHash = SHA-256(token)` (`createPortalAccess` enforces
   hashed-only; SHA-256 is fine here because the token is high-entropy —
   never use this for passwords). Record: `id, businessId, customerId,
   views[], createdAt, expiresAt (default 7 days, max 30), maxUses?,
   useCount, revokedAt`.
3. Link format: `https://<portal-host>/p/<accessId>#<token>` — token in the
   URL **fragment** so it is not sent to servers/logs/referrers; the page
   POSTs it once to exchange for a session (below), then strips it from the
   address bar (`history.replaceState`). Never put tokens in query strings.
4. Exchange: `POST /api/portal/session {accessId, token}` → backend hashes,
   constant-time compares (`hashesEqual`), checks status/expiry/scope
   (`verifyPortalAccess`), increments `useCount` atomically
   (`consumePortalAccess` semantics — single UPDATE … WHERE use_count <
   max_uses), sets `HttpOnly; Secure; SameSite=Lax` session cookie scoped to
   that access record (short-lived, e.g. 2h, and never beyond `expiresAt`).
5. Data: `GET /api/portal/view` (cookie auth) returns `buildPortalView()`
   output only — granted views, records matching that business+customer,
   secret-like fields stripped. Every query additionally filtered server-side
   by `business_id` + `customer_id` (RLS or equivalent); client filtering is
   never the security boundary.
6. Revoke/rotate from the owner app (`revokePortalAccess` /
   `rotatePortalAccess`); revocation also invalidates live sessions.
   Expired/exhausted/revoked links show a plain "link expired — ask the
   business for a new one" page, revealing nothing about the customer.

### Hosting / backend requirements

- HTTPS only (HSTS), portal on its own origin/subdomain, separate from any
  admin surface. Security headers: CSP (`default-src 'self'`), 
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`,
  `X-Frame-Options: DENY` (unless embedding a demo is explicitly approved).
- Rate-limit session exchange per IP + per accessId (e.g. 10/min), generic
  error messages (no oracle for valid ids), audit log of access
  created/revoked/used (ids + timestamps, never tokens).
- Data model: `portal_access` table as above with unique `token_hash` index;
  invoices/progress/demo rows carry `business_id` + `customer_id` (the view
  builder drops rows missing either). File downloads from the portal reuse
  signed expiring URLs + `fileAccessDecision` with role `customer`.
- Hosting choice is an owner decision (existing backend host vs. static
  portal + API). Free tiers exist but have limits/cold starts — do not
  promise a free host until the chosen one's current terms are checked.
  Secrets (DB, storage, VAPID, push) live in host/EAS secret stores only.
- Privacy: portal shows the minimum needed; owner can see/revoke every live
  link; deletion of a customer deletes their portal access + sessions.

## Verification checklist before advertising any of this

- [ ] Dev/production Android build installed on the owner's TECNO; each
      capability exercised there (wake, dictation, briefing, local + remote
      push receipt, exact-alarm grant/deny paths, calendar sync, file
      pick→upload→download) and evidence recorded per capability.
- [ ] Permission denied/blocked paths show the model's owner action and
      recover after granting in Settings.
- [ ] Web over HTTPS: dictation/TTS/notification feature-detection verified
      in the owner's browser; `.ics` imports correctly.
- [ ] Portal deployed over HTTPS; token shown once, hash-only in DB, expiry/
      revoke/max-uses enforced, cross-customer access attempts fail, rate
      limiting on, no tokens in logs/URLs.
- [ ] Only then update the completion checklist — per capability, with the
      evidence date/device, not as a blanket "done".
