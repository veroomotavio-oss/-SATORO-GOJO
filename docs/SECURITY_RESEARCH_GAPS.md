# SATORO GOJO — security & research gaps: design, code, owner decisions

Free / code-only slice. Nothing here spends money, configures a secret, or
claims a live capability. Each gap now has code + tests; the remaining step
in every case is an **owner decision** (bottom of each section), not more
code. Until that decision is made, the honest labels below stay in force.

| Gap | Code | Honest label today |
| --- | --- | --- |
| Distributed rate limiting | `src/rate-limit.mjs` (+ `.d.mts`, tests) | Local fallback only: `distributed: false` |
| Backup encryption | `src/backup-crypto.mjs` (+ `.d.mts`, tests) | Works where WebCrypto exists; `blocked` elsewhere |
| Research provider | `src/research-provider.mjs` (+ `.d.mts`, tests) | No key: `hypothesis_only`, zero network calls |

Existing related code, unchanged by this slice: the fixed-window policy in
`src/security-backup.mjs` (`DEFAULT_RATE_LIMIT_POLICY`, already
`distributed: false`), the per-process limiter and Brave call in
`backend/server.mjs`, checksummed (not encrypted) workspace export/import in
`src/security-backup.mjs`, evidence rules in `src/discovery-evidence.mjs`,
and `docs/MARKET_RESEARCH.md`. Wiring the new modules into the backend/app
is a follow-up integration step, listed per gap below.

## 1. Distributed rate limiting — `src/rate-limit.mjs`

**Design.** Token bucket (burst `capacity`, sustained `refillPerSecond`;
`bucketFromWindowPolicy()` converts the existing window policy) behind a
store interface, so call sites never change when the store does:

```text
store.consume(key, bucket, cost, nowMs) -> decision   // required, ATOMIC
store.peek(key, bucket, nowMs)                        // optional
store.reset(key)                                      // optional
store.kind / store.distributed                        // explicit, validated
```

- **Atomicity is the contract.** A shared store must refill + check +
  deduct in one atomic step (Redis Lua script, Postgres transaction /
  advisory lock, or equivalent). A get-then-set from two instances races
  and over-admits. `validateRateLimitStore()` enforces the shape and
  rejects false claims (e.g. `local_memory` claiming `distributed: true`,
  or a missing flag), but it cannot detect a racy implementation — a store
  may claim `distributed: true` only after its atomicity is reviewed.
  `consumeTokens()` is the pure reference math the Lua/SQL version must
  reproduce; the tests pin burst, refill, cost, clock-skew and
  impossible-cost behaviour.
- **Local fallback, labelled.** With no store, `createRateLimiter()` uses
  a bounded per-process memory store and stamps `distributed: false` +
  `storeKind: 'local_memory'` on every decision. It resets on restart and
  does not coordinate across instances — it is a safety net, not
  distributed protection, and must never be reported as such. Memory is
  bounded (`maxKeys`, full buckets pruned, new key at capacity refused
  fail-closed rather than evicting a live bucket).
- **Failure mode.** If a shared store errors, the default is fail-closed
  (`allowed: false`, `reason: 'store_unavailable'`) so an outage never
  silently means "unlimited". `fail_open` exists for low-risk read paths
  only and is still labelled in the decision.
- **Keys.** Callers pass opaque ids; hash IP/account-derived keys before
  they reach a shared store, and never log raw keys. Bucket state is never
  returned to callers, only the decision (`allowed`, `remaining`,
  `retryAfterMs`, `reason`, `distributed`, `storeKind`).

**Owner decision needed.** Pick the shared store when the backend runs
more than one instance (e.g. Redis/Upstash vs a Postgres table in the
existing Supabase project — check current pricing/limits first; do not
enable a paid tier silently), approve implementing its atomic `consume`,
and approve replacing `rateAllowed()` in `backend/server.mjs` with
`createRateLimiter()`. Until then: single-instance, `distributed: false`.

## 2. Backup encryption — `src/backup-crypto.mjs`

**Design.** Authenticated envelope encryption over the existing workspace
export, WebCrypto only, no new dependencies:

```text
passphrase --PBKDF2(SHA-256, 600k iterations default, 16-byte random salt)-->
  AES-GCM-256 key --(12-byte random IV, header bound as AAD)--> ciphertext
envelope = { kind, version, createdAt, plaintextKind,
             kdf: { name, hash, iterations, salt },
             cipher: { name, keyBits, iv }, ciphertext }   // base64 fields
```

- Wrong passphrase and tampering (ciphertext, salt, IV, or weakened KDF
  parameters in the file) all fail identically as `decryption_failed` —
  AES-GCM cannot distinguish them and neither does the UI.
- Passphrase rules: minimum 12 characters, never stored/logged/returned,
  envelope validation rejects passphrase-like fields. **There is no
  recovery if the owner forgets it** — any UI must say so before encrypting.
  Minimum 100k PBKDF2 iterations is enforced on both encrypt and decrypt,
  so a downgraded envelope is refused rather than honoured.
- **Graceful blocking.** Where `crypto.subtle` is unavailable — notably
  React Native/Hermes without a native crypto module, or a non-secure web
  context — encrypt/decrypt return
  `{ ok: false, status: 'blocked', reason: 'webcrypto_unavailable' }`
  instead of throwing or emitting a plaintext file labelled "encrypted".
  The same blocked shape covers weak passphrase, weak KDF parameters,
  empty/oversize (>5 MB, matching `MAX_IMPORT_BYTES`) plaintext and
  malformed envelopes. Callers must surface the reason and must not fall
  back to unencrypted storage while claiming encryption.
- This encrypts the export at rest/in transit as a file; it does not
  replace the restore drill in `security-backup.mjs` — an encrypted backup
  is still unproven until decrypted and drill-restored.

**Owner decision needed.** Where encryption runs (web/backend have
WebCrypto today; the Android app needs a native crypto module decision —
free options exist but adding one is an owner-approved dependency change),
where encrypted backups are stored, and how the passphrase is kept
(password manager recommended). Until then, exports remain
checksum-only and must be treated as readable by anyone holding the file.

## 3. Research provider adapter — `src/research-provider.mjs`

**Design.** One gated adapter spec for Brave Search (`BRAVE_ADAPTER_SPEC`),
matching the existing backend call: HTTPS endpoint, `X-Subscription-Token`
header, env var **name** `BRAVE_SEARCH_API_KEY` (value server-side only),
≤5 results/query, 600-char query cap, 8 s timeout, 300 KB response cap,
`count/country/search_lang/safesearch/text_decorations` params.

- **The gate.** No key ⇒ `status: 'hypothesis_only'`,
  `researchStatus: 'not_configured'`, `sources: []`, `facts: []`, and
  **no network call is made** (test-proven with a fetch that throws if
  called). Blank key = no key. Nothing is fabricated to fill the gap.
- **Normalisation.** `normaliseBraveResults()` keeps only https URLs
  without embedded credentials, strips HTML from titles/excerpts, caps
  lengths, derives `publisher` from the hostname, and dedupes by canonical
  URL (tracking params/fragment stripped) into the `discovery-evidence`
  source shape. Malformed entries are dropped, never repaired.
- **Facts vs assumptions.** Snippets never auto-become facts. Claims are
  separated by `discovery-evidence.separateFactsAndAssumptions()`: only a
  claim citing an attached valid source is a fact, and even then original
  pages still need owner review before anything is "verified".
- **Failure honesty.** HTTP errors (incl. 429 quota), timeouts, invalid
  JSON, oversize responses, non-HTTPS endpoints and missing fetch all
  degrade to `hypothesis_only` with a plain note. Error detail is never
  echoed (it could contain request headers); the key is never returned,
  logged, or present in results — `status()` reports configured-ness only.
- **Placement.** Server-side only: a configured adapter must never ship in
  the client bundle. The app keeps talking to the backend, as today.

**Owner decision needed.** Approve or decline a Brave Search key (check
current plan/pricing/quota first — usage may incur charges; no paid API
without explicit approval), set it as a backend environment variable only,
then wire `createResearchProvider()` into `backend/server.mjs` in place of
the inline `searchMarketEvidence()` call. Until then discovery stays
hypothesis-only, exactly as labelled in the app.

## Verification

```bash
node --test src/rate-limit.test.mjs src/backup-crypto.test.mjs src/research-provider.test.mjs
```

Covered: burst/refill/cost/clock-skew bucket math, `distributed: false`
labelling, bounded local store, false-claim rejection, shared-store
labelling across two limiter instances, fail-closed/open store errors;
encrypt/decrypt round-trip of a real workspace export, plaintext/passphrase
absence from the envelope, wrong-passphrase and tamper equivalence,
blocked results without WebCrypto; spec gating, source normalisation and
dedupe, no-key/no-fetch hypothesis mode, bounded request shape, facts vs
assumptions, and failure degradation without key leakage.

Not covered / not claimed: a real Redis/Postgres store, on-device
(Hermes) crypto, a live Brave call, backend/app wiring of these modules,
monitoring/alerting, or an independent security review. Those remain open
exactly as recorded in `docs/PROJECT_STATUS.md` and
`docs/MISSING_FEATURE_AUDIT.md`.
