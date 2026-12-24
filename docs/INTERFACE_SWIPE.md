# Interface swipe navigation

White/black colors unchanged.

- Swipe right: next section. Swipe left: previous section.
  Order: Home → Discover → Build → Business → Workforce → AI Chat → AI Connection → Account → Modules → Checklist → Intelligence.
  Small/vertical swipes are ignored so scrolling still works.
- Bottom nav: Home, Discover, Build, Business, AI, Search (big 52px+ targets).
- Search opens a section finder; type e.g. "token" → AI Connection.
- Cards: panels/items are white cards with soft shadow, larger radius/padding.
- Bigger buttons (58px), inputs/search (56px), loading overlay on section change + reusable `Loading`/`SearchBar` in `src/ui.tsx`.
- Logic + tests: `src/navigation.mjs`, `src/navigation.test.mjs` (runs in `npm test`).

Not merged/deployed until owner says merge/deploy. Verify on TECNO after deploy: swipe, bottom nav, search, scroll still works.
