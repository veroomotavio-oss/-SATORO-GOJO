# Item 8 — Meta official integration (free route)

Status: **NOT DONE** until the owner steps below are finished and one real
approved publish returns a provider post id (evidence). Code alone is not a
connection. No account was created and no secret was handled by the agent.

## What is built

1. `backend/meta.mjs` — official transports only, server-side.
2. Instagram: `POST graph.instagram.com/{version}/{ig-user-id}/media`
   (container from a public https media URL), then `media_publish`.
3. Facebook Page: `POST graph.facebook.com/{version}/{page-id}/feed`.
4. Both match the `src/integration-executors.mjs` transport signature and
   return `{ evidenceRef }` (provider post id) or throw — success is never
   claimed without evidence.
5. Tokens come from backend env only; config status reports env **names**
   present/absent, never values. Errors are sanitized (no token in messages).
6. Tests: `backend/meta.test.mjs` (fake fetch; no live Meta call in CI).

## Free-route facts (checked 2026-12-24)

1. Publishing to your **own** professional Instagram account / Page you
   manage works at **Standard Access** — free, no App Review, no Business
   Verification.
2. Publishing for **other businesses** (clients) needs **Advanced Access**:
   App Review per permission + Business Verification + privacy policy,
   terms and data-deletion URLs. That is a later step, only with a client.
3. Instagram account must be professional (business or creator). @orvanta.ke
   is already a creator account.
4. Instagram Login scopes: `instagram_business_basic`,
   `instagram_business_content_publish` (old `business_*` names deprecated
   2025-01-27). Facebook Login scopes: `pages_show_list`,
   `pages_read_engagement`, `pages_manage_posts`, `instagram_basic`,
   `instagram_content_publish`.
5. WhatsApp is item 9, separate from this item.

## Owner steps (numbered, ~15 min)

1. Open developers.facebook.com and log in with your Facebook account.
2. Tap **Create App**.
3. Choose use case **Other**, app type **Business**, name it `SATORO GOJO`,
   add your contact email, create the app.
4. In the app dashboard, add the **Instagram** product (Set up).
5. Open Instagram → API setup with Instagram login.
6. Add your Instagram account @orvanta.ke as an Instagram tester/role if
   asked, accept the invite in the Instagram app, then **Generate token**
   for @orvanta.ke. Copy the token and the Instagram user ID shown.
7. Never send the token or app secret in chat.
8. Open Render → `satoro-gojo-backend` → Environment → add variables:
   `META_IG_USER_ID` (the ID from step 6), `META_IG_ACCESS_TOKEN` (the
   token from step 6), `META_GRAPH_VERSION` = `v21.0`.
9. Optional Facebook Page later: add **Facebook Login for Business**,
   get a Page access token for a Page you manage, then add `META_PAGE_ID`
   and `META_PAGE_ACCESS_TOKEN` in Render the same way.
10. Save in Render and Manual Deploy the backend.
11. Tell Satoro "done" — Satoro verifies config names are present, then one
    owner-approved test publish runs and the returned post id is recorded
    as evidence. Only then is item 8 ticked done.
12. Later, only for client accounts: Business Verification + App Review
    (Advanced Access) with privacy/terms/data-deletion pages and a
    screencast per permission. Do not start this before a paying client.
