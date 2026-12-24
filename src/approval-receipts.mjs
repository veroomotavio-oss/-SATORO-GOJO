// Server-side approval receipts: payload-bound, single-use, owner decides.
// Signing requires APPROVAL_SIGNING_SECRET in backend env; without it receipts
// are explicitly unsigned and must not authorize external actions.
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

export function payloadHash(action, payload) {
  return createHash('sha256').update(JSON.stringify({ action, payload })).digest('hex');
}
function sign(secret, body) { return createHmac('sha256', secret).update(body).digest('hex'); }

export class ApprovalReceiptStore {
  constructor({ secret = null, now = () => Date.now() } = {}) {
    this.secret = secret; this.now = now; this.receipts = new Map();
  }
  request({ action, payload, requesterId, ownerId, ttlMs = 3600000 }) {
    if (!action || !requesterId || !ownerId) throw new Error('action, requesterId, ownerId required');
    if (requesterId === ownerId) throw new Error('owner must differ from requester');
    const r = { id: randomUUID(), action, payloadHash: payloadHash(action, payload),
      requesterId, ownerId, status: 'pending', createdAt: this.now(), expiresAt: this.now() + ttlMs,
      decidedBy: null, consumedAt: null, signature: null };
    this.receipts.set(r.id, r); return { ...r };
  }
  decide(id, { byId, approve }) {
    const r = this.receipts.get(id); if (!r) throw new Error('receipt not found');
    if (r.status !== 'pending') throw new Error('receipt already decided');
    if (byId !== r.ownerId) throw new Error('only owner may decide');
    if (this.now() > r.expiresAt) { r.status = 'expired'; throw new Error('receipt expired'); }
    r.status = approve ? 'approved' : 'declined'; r.decidedBy = byId;
    if (approve && this.secret) r.signature = sign(this.secret, `${r.id}.${r.payloadHash}.${r.ownerId}`);
    return { ...r };
  }
  // Single-use consume: exact payload must match; unsigned receipts never authorize.
  consume(id, { action, payload }) {
    const r = this.receipts.get(id); if (!r) return { ok: false, reason: 'not_found' };
    if (r.status !== 'approved') return { ok: false, reason: r.status };
    if (r.consumedAt) return { ok: false, reason: 'already_consumed' };
    if (this.now() > r.expiresAt) return { ok: false, reason: 'expired' };
    if (!this.secret || !r.signature) return { ok: false, reason: 'unsigned_no_signing_secret' };
    const expect = sign(this.secret, `${r.id}.${r.payloadHash}.${r.ownerId}`);
    if (!timingSafeEqual(Buffer.from(expect), Buffer.from(r.signature))) return { ok: false, reason: 'bad_signature' };
    if (payloadHash(action, payload) !== r.payloadHash) return { ok: false, reason: 'payload_mismatch' };
    r.consumedAt = this.now(); r.status = 'consumed';
    return { ok: true, receiptId: r.id, action: r.action };
  }
}
export const APPROVAL_RECEIPTS_TABLE_SQL = `-- SATORO GOJO item 2: approval receipts table.
-- Owner: copy this WHOLE file into Supabase Dashboard > SQL Editor > New query, then Run.
-- Safe to run again (idempotent). Contains no secrets.
create table if not exists public.gojo_approval_receipts (
  id uuid primary key,
  action text not null,
  payload_hash text not null,
  requester_id uuid not null,
  owner_id uuid not null,
  status text not null check (status in ('pending','approved','declined','expired','consumed')),
  signature text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  decided_by uuid,
  consumed_at timestamptz,
  constraint gojo_approval_owner_differs check (owner_id <> requester_id),
  constraint gojo_approval_consumed_consistent check (
    (status = 'consumed') = (consumed_at is not null)
  )
);

alter table public.gojo_approval_receipts enable row level security;

-- Owner can read own receipts. No client insert/update/delete policy:
-- writes happen only through the backend service role.
drop policy if exists gojo_approval_owner_read on public.gojo_approval_receipts;
create policy gojo_approval_owner_read
  on public.gojo_approval_receipts
  for select
  to authenticated
  using (auth.uid() = owner_id);

revoke insert, update, delete on public.gojo_approval_receipts from anon, authenticated;
grant select on public.gojo_approval_receipts to authenticated;

create index if not exists gojo_approval_owner_status_idx
  on public.gojo_approval_receipts (owner_id, status, created_at desc);

-- Verification: this last query should return 1 row, rls_enabled = true.
select 'gojo_approval_receipts ready' as result,
       relrowsecurity as rls_enabled
from pg_class
where oid = 'public.gojo_approval_receipts'::regclass;`;
