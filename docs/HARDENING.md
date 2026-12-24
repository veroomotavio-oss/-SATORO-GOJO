# Review-blocker hardening

Status: **NOT DONE** until implemented AND verified end-to-end.

Implemented in `src/hardening.mjs` (+ tests, wired into checklist screen):
full-payload single-use approval binding; owner != requester;
account-scoped store keys + workspace account assertion; worker
anti-starvation selection; lease clock-skew guard; async store adapter;
executor payload allowlists; account/business idempotency fingerprint;
connection account/business binding; sync tombstones; serialized sync
queue; workspace schema validation; minimal public health;
proxy-aware rate-limit key (X-Forwarded-For only from trusted peers).

Still blocked (owner/server): server-side approval receipt
storage/consumption + signing secret; persistent worker deployment
(Render/Supabase SKIP LOCKED claim in production); official
Meta/WhatsApp/payment accounts + backend secrets; Supabase env on
Render + live login/AI/two-device sync verification; Expo/EAS token +
APK build + TECNO device test. No merge/deploy/spend without owner
basic yes.
