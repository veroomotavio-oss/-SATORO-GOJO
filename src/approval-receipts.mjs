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
export const APPROVAL_RECEIPTS_TABLE_SQL = `-- Supabase: gojo_approval_receipts (owner action: run in SQL editor)
create table if not exists public.gojo_approval_receipts (
  id uuid primary key, action text not null, payload_hash text not null,
  requester_id uuid not null, owner_id uuid not null,
  status text not null check (status in ('pending','approved','declined','expired','consumed')),
  signature text, created_at timestamptz not null default now(),
  expires_at timestamptz not null, decided_by uuid, consumed_at timestamptz);
alter table public.gojo_approval_receipts enable row level security;
-- Owner-only read; writes via backend service role only. No client insert/update policy.`;
