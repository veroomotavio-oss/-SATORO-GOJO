# SATORO GOJO — project status

Last verified: 2026-12-24

## Repository checkpoint
- Repository: https://github.com/veroomotavio-oss/-SATORO-GOJO
- Current main checkpoint before this status update: `26ef7e2c6de6a5fab4d2dd3ca9500dbf6869eda5`.
- PR #19 merged: manual Android EAS preview-APK artifact workflow with token preflight, pinned EAS CLI, build polling, artifact URL/build identity checks, APK integrity/manifest validation and 14-day artifact upload.
- PR #21 merged: revision-guarded cloud workspace saves, stale-write rejection, same-record conflict detection, safe local/remote preservation and migration documentation.
- PR #22 merged: optional source-backed opportunity discovery, source metadata persistence/display, bounded backend search and server-side safety screening.
- Latest main CI run `51526332391` passed: backend syntax, all backend tests, TypeScript typecheck and web export.
- Earlier PR validation runs: #21 `51525398162` and #22 `51526076267` both passed.
- Temporary and superseded PRs #17, #18 and #20 were closed after their implementations were rebased and merged through #21 and #22.

## Render deployment checkpoint
- Backend: https://satoro-gojo-backend.onrender.com — Render reports deployment `dep-dcmblf15efls73ans42g` **live** on commit `26ef7e2c6de6a5fab4d2dd3ca9500dbf6869eda5`.
- Web: https://satoro-gojo-web.onrender.com — Render reports deployment `dep-dcmblf15efls73ans40g` **live** on commit `26ef7e2c6de6a5fab4d2dd3ca9500dbf6869eda5`.
- Backend logs confirm the Node service started and Render reported it live.
- Direct public HTTP smoke tests could not be completed from the available network tools. Do not treat Render's live deployment status as proof that `/health`, authenticated `/api/status`, browser loading or live provider connectivity has passed.
- The Render services deploy from `main`; backend health-check path is `/health`.

## Supabase checkpoint
Live project was inspected and the following migrations were applied:
- `20261224061318_revoke_direct_workspace_client_writes`
- `20261224061817_add_revision_guarded_workspace_rpc`

Post-migration checks confirmed:
- `gojo_workspaces.revision` exists, is NOT NULL, has a default and a positive-value constraint.
- Authenticated users retain owner-scoped SELECT but do not have direct INSERT/UPDATE or workspace-sequence USAGE.
- `service_role` retains the required table and sequence privileges.
- `gojo_save_workspace(uuid, jsonb, bigint)` is executable only by `service_role`, is SECURITY INVOKER and has an empty search_path.
- A service-role stale-revision probe completed safely without matching or modifying a row.
- The live workspace table contains zero rows.
- Supabase security, performance and health checks completed; one informational unused-index finding remains.
- A full database backup was not created through the connected tooling. The workspace table had zero rows at migration time, and the schema/migrations are preserved in the repository. Future changes to populated production data still require a verified backup and restore plan.

## Implemented foundation
- Expo/React Native web and Android application shell.
- GOJO chat, CEO planning and specialist draft generation through the backend AI gateway.
- Automatic three-option, zero-capital-first opportunity hypotheses.
- Optional Brave Search source leads with explicit coverage status; source metadata is retained with saved opportunities.
- Server-side bounds for search count, result count, response size and timeout; HTTPS/source URL validation and category safety screening.
- Project creation, prioritized tasks and completion tracking.
- Customer/lead records, manual cashbook, owner approval register and dashboard metrics.
- Local-first workspace persistence and owner-scoped Supabase cloud workspace and specialist-run history.
- Revision-based cloud compare-and-swap writes; stale writes return HTTP 409 rather than silently overwriting newer data.
- Backend authentication, bounded request handling, AI retry handling, strict browser-origin allowlisting and baseline browser security response headers.
- GitHub validation workflow and merged manual Android APK artifact workflow.

## Important capability and cost boundaries
- `BRAVE_SEARCH_API_KEY` is not configured. Live opportunity discovery remains hypothesis-only and makes no external search requests until the owner deliberately configures a provider key after reviewing current pricing and quotas.
- Search snippets, when enabled, are source leads—not proof of demand, prices, income or legal compliance. Original pages and local requirements still require human review.
- AI specialist runs produce internal drafts and analyses only. The app does not yet publish websites, send messages, hire people, spend money or operate external accounts.
- The approval register records decisions; approving a record does not itself perform an external action.
- Provider API usage may incur charges. Keep all provider and Supabase service-role keys on the backend, never in the app or repository.

## Remaining acceptance work — status is NOT DONE
1. **Live HTTP and account tests:** test web root, backend `/health`, authenticated `/api/status`, signup/login/refresh, live AI and owner-scoped cloud reads/writes from a real client. The available network tools could not directly open the public Render URLs.
2. **Multi-device acceptance:** use two real signed-in clients/devices to verify current-revision saves, stale HTTP 409 rejection, offline edits, conflict preservation/recovery and cross-user isolation. Automated mocked tests are not a substitute.
3. **Android release:** verify the private `EXPO_TOKEN` secret and Expo project access, run the manual EAS workflow, confirm the APK artifact, install it on the target Android device, and test launch/navigation/auth/network/offline flows. No real EAS build or APK artifact has been verified.
4. **Live market research:** if the owner chooses to configure a paid or quota-limited provider, verify real source behavior and review original pages. Without the key, the app correctly remains hypothesis-only.
5. **Autonomous operations:** implement durable background workers, scheduling, monitoring, retries/recovery and an auditable activity trail. Current specialist runs are synchronous internal draft generation.
6. **External integrations:** implement official publishing, messaging and account integrations individually, with scoped permissions, audit logs and explicit owner approval for consequential actions. No external publishing or messaging is implemented.
7. **Production resilience/security:** persistent distributed rate limiting, monitoring, backup/restore drills, account recovery review, multi-device conflict resolution UI and independent security review remain outstanding.

## Android build blocker
The merged manual workflow `.github/workflows/android-apk.yml` requires a GitHub Actions secret named `EXPO_TOKEN` and access to the configured Expo owner/project. Secret presence, a completed EAS build and an APK artifact have not been verified. Never report an APK as built until a successful workflow run and artifact are confirmed.

## Acceptance rule
SATORO GOJO is **not DONE** until live HTTP and authenticated flows pass, cloud sync is verified on multiple real clients, the Android APK is built and tested on a physical device, live research is accurately configured or explicitly left hypothesis-only, and advertised autonomous/external capabilities are implemented or clearly scoped with security and operational checks. Never describe AI-generated ideas as verified market research or internal drafts as completed external actions.
