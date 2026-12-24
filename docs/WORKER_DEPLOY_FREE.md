# Item 7 — Worker deployment, free route

Status: **prepared, not deployed.** No paid service. A Render background
worker/cron is a paid plan, so it is not used. Free route: GitHub Actions
scheduled workflow (free minutes on this public repo) runs
`node backend/worker.mjs --once` every 15 minutes against Supabase.

What it does per tick: recover expired leases → run ONE due **internal** job
(`heartbeat`/`noop` handlers) with claim/lease/backoff/dead-letter → write a
row in `gojo_worker_heartbeats` (proof of life). **External jobs stay queued
untouched** until Meta/WhatsApp/payment are verified-connected with an
approval receipt (items 8–10). Nothing sends, publishes, or charges.

Honest limits: GitHub cron is best-effort (can be delayed, minimum ~5 min,
scheduled workflows pause after 60 days of repo inactivity). This is a
poller, not a real-time always-on worker. Upgrade path later, only with
owner approval + profit: paid Render worker running `WORKER_LOOP=1`.

## Owner steps (one time, ~5 minutes)

1. **Supabase SQL**: Supabase → SQL Editor → paste and run
   `backend/supabase/migrations/20261224174000_add_worker_jobs.sql`.
   Then run the commented verify + heartbeat-job insert at the bottom
   (uncomment those two statements).
2. **GitHub secrets** (never in chat): GitHub repo → Settings → Secrets and
   variables → Actions → New repository secret, twice:
   - Name `SUPABASE_URL`, value = same project URL already in Render.
   - Name `SUPABASE_SERVICE_ROLE_KEY`, value = same secret key already in Render.
3. **Merge + add workflow file**: merge the PR. The Muse GitHub app has no
   `workflows` permission (verified: 403 writing `.github/workflows/*`), so
   the owner creates this one file in the GitHub UI: repo → Add file →
   Create new file → name `.github/workflows/worker.yml` → paste the YAML at
   the bottom of this doc → Commit. (Alternative: grant the app workflows
   permission and ask Satoro to push it.) Then Actions → "SATORO worker
   (free)" → Run workflow (manual test tick).
4. **Verify**: Supabase → Table Editor → `gojo_worker_heartbeats` has a fresh
   row and the queued `heartbeat` job in `gojo_worker_jobs` is `succeeded`.
   That is item 7 done: heartbeat + job done.

Until step 2 is done the scheduled workflow skips itself with a notice
(no failed-run spam, no cost).

## Workflow file to paste (`.github/workflows/worker.yml`)

```yaml
name: SATORO worker (free)
# Item 7 free route: scheduled poller on GitHub Actions (free for this
# public repo) instead of a paid Render background worker. Runs one tick:
# recover expired leases, run one due INTERNAL job, write a heartbeat.
# External jobs stay queued until items 8-10 connect official integrations.
on:
  schedule:
    - cron: '*/15 * * * *'
  workflow_dispatch:
permissions:
  contents: read
concurrency:
  group: satoro-worker
  cancel-in-progress: false
jobs:
  tick:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - name: Check secrets present (names only, never values)
        id: cfg
        env:
          SUPABASE_URL: ${{ secrets.SUPABASE_URL }}
          SUPABASE_SERVICE_ROLE_KEY: ${{ secrets.SUPABASE_SERVICE_ROLE_KEY }}
        run: |
          if [ -n "$SUPABASE_URL" ] && [ -n "$SUPABASE_SERVICE_ROLE_KEY" ]; then
            echo "ready=true" >> "$GITHUB_OUTPUT"
          else
            echo "ready=false" >> "$GITHUB_OUTPUT"
            echo "::notice::Worker secrets not added yet; skipping tick. See docs/WORKER_DEPLOY_FREE.md"
          fi
      - name: Worker tick
        if: steps.cfg.outputs.ready == 'true'
        env:
          SUPABASE_URL: ${{ secrets.SUPABASE_URL }}
          SUPABASE_SERVICE_ROLE_KEY: ${{ secrets.SUPABASE_SERVICE_ROLE_KEY }}
        run: node backend/worker.mjs --once
```
