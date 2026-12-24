# Slice 14 — web/Android release checklist

Release acceptance for the web build and the Android APK. Nothing here is
complete until each box has direct evidence (workflow run, artifact, device
test record). Current state: EAS workflow exists, no APK built yet, no
physical-device test recorded. Project status remains NOT DONE.

## 1. Web workflow verification

- [ ] Validation workflow passes on the exact commit being released:
      dependency install, backend syntax check, full `npm test` (backend +
      account-validation + slices 10–13 suites once wired into the script),
      TypeScript typecheck, Expo web export.
- [ ] Deployment smoke workflow passes on the same commit: backend health
      and web availability.
- [ ] Render (or current host) confirms backend and web deploys live on that
      exact commit; record deploy ids in `docs/PROJECT_STATUS.md`.
- [ ] Manual web pass in a real browser: login/session, dashboard loads with
      real records, loading/empty/success/error states render per the
      white/black minimal UX spec in `docs/SLICES_10_14.md`, no console
      errors on main routes.
- [ ] Record workflow run links + commit SHA; do not treat an older green
      run as evidence for a newer commit.

## 2. Android APK build (owner action required)

The manual workflow `.github/workflows/android-apk.yml` already: installs
deps (Node 22), installs pinned EAS CLI, fails early if `EXPO_TOKEN` is
missing, links the Expo project under owner `satorogojo`, builds the preview
APK, validates and downloads the artifact, checks archive/size/manifest, and
uploads `satoro-gojo-preview.apk` (artifact `satoro-gojo-preview-apk`,
14-day retention). It does not publish to Google Play.

Owner actions (only the owner can do these):

- [ ] Create/confirm the Expo account access for owner `satorogojo`.
- [ ] Create an Expo access token and store it as the GitHub Actions
      repository secret `EXPO_TOKEN`. Never commit it or paste it into chat,
      issues, logs or source. The workflow only checks presence.
- [ ] Confirm EAS project link and Android build credentials are valid.

Build steps (after the secret exists):

1. GitHub → Actions → **Build SATORO GOJO Android APK** → Run workflow.
2. Wait for EAS build + artifact verification steps to pass.
3. Download the `satoro-gojo-preview-apk` artifact from the run.
4. Record: commit SHA, workflow run link, EAS build id, APK file size.
5. Transfer the APK to the phone in a form that actually installs (direct
   download link opened on the phone; a chat attachment that arrives like a
   document does not count as delivered).

## 3. Device test script — TECNO SPARK 10 (owner's phone)

Record device model, Android version, APK build id, commit SHA and date
before starting. Mark each step pass/fail; log failures in section 4.

### Install and first launch
- [ ] APK installs without error; app icon/name correct.
- [ ] First launch renders (white background, black text, gray borders);
      no crash, no endless loading.
- [ ] Kill and relaunch; return from background; rotate if supported.

### Login / account
- [ ] Sign up / log in with the owner's account; wrong password shows a
      readable error, not a crash.
- [ ] Session survives app restart; logout works and returns to login.
- [ ] Offline launch: app opens, local data visible, sync state shown
      honestly (not "synced" when offline).

### AI
- [ ] Send a chat message; a real AI reply arrives (record response time).
- [ ] CEO planning / specialist draft generation returns a draft labelled
      as a draft; nothing claims to have published/sent/spent anything.
- [ ] AI failure case (airplane mode): readable error + retry, no hang.

### Discovery
- [ ] Run opportunity discovery; results are labelled hypotheses unless
      real sources are attached.
- [ ] Approve an opportunity; it becomes a project.

### Projects / tasks
- [ ] Create a project and tasks; complete a task; counts update.
- [ ] Add a customer/lead and a manual cashbook income + expense entry;
      dashboard figures match the entries and are labelled manual.
- [ ] Create an approval request; approve/reject it; confirm nothing
      external executes from the approval alone.

### Sync
- [ ] With cloud configured: change data on phone, confirm it appears in
      the web app (and vice versa).
- [ ] Conflict case: edit the same record in two places; conflict is
      surfaced and preserved, never silently overwritten.
- [ ] Export workspace JSON; import it back; record counts match
      (restore drill, slice 13).

### Small screen / accessibility
- [ ] All main screens readable on the TECNO display: no clipped text, no
      overlapping buttons, tap targets easy to hit.
- [ ] Largest system font size: layout still usable, text not cut off.
- [ ] TalkBack (if available): main buttons/headings are announced.
- [ ] Contrast: black text on white and gray secondary text remain legible
      in bright light.
- [ ] Loading / empty / success / error states seen on at least one panel
      each, matching the UX spec.

## 4. Crash / broken-button log template

Copy one block per defect; keep the log in `docs/PROJECT_STATUS.md` or a
linked issue until fixed and retested on device.

```text
Date/time:
Device / Android version:
APK build id / commit SHA:
Screen / button:
Steps to reproduce:
Expected:
Actual (crash / no response / wrong result / visual):
Screenshot or screen recording attached: yes/no
Severity: blocker / major / minor
Status: open / fixed in <commit> / retested on device <date>
```

## Honest incomplete list (slice 14)

- No APK artifact exists yet; `EXPO_TOKEN` setup is an owner action.
- No physical-device test has been run; emulator or web success does not
  substitute for the TECNO test above.
- Voice wake/tap-to-talk, push/alarm approvals and other device
  capabilities are not implemented (see capability specs, slice 12), so
  they are not part of this release's acceptance until built.
- Google Play submission is out of scope for the preview APK workflow.
- Release is NOT DONE until web verification, APK build and the full
  device script pass with recorded evidence.
