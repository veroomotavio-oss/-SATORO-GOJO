// Official integration executors — gated, never fake.
// Free/code-only slice: each executor knows its official route, validates its
// payload, derives an idempotency key, and then refuses to act unless the
// integration is verified-connected AND an approval receipt matches the exact
// action scope AND a real official transport has been injected. Until the
// owner connects an account and supplies that transport, every call returns
// blocked_not_connected / blocked_no_approval with executed:false. No message
// is sent, no post is published, no money moves from this module alone.

import { getIntegration, connectionStatus, findSecretKeys } from './integrations.mjs';
import { canExecuteWithApproval, checksum } from './operations.mjs';

const isRecord = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const nonEmpty = (v) => typeof v === 'string' && v.trim().length > 0;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const E164 = /^\+[1-9]\d{6,14}$/;
const CURRENCY = /^[A-Z]{3}$/;

// Payload validators return a list of human-readable errors (empty = valid).
const v = {
  whatsappSend(p) {
    const e = [];
    if (!E164.test(p.to ?? '')) e.push('to must be an E.164 phone number (e.g. +2547...)');
    if (!nonEmpty(p.body) && !nonEmpty(p.templateName)) e.push('body or templateName is required');
    if (nonEmpty(p.body) && p.body.length > 4096) e.push('body must be at most 4096 characters');
    return e;
  },
  instagramPublish(p) {
    const e = [];
    if (!nonEmpty(p.caption)) e.push('caption is required');
    if (nonEmpty(p.caption) && p.caption.length > 2200) e.push('caption must be at most 2200 characters');
    if (!nonEmpty(p.mediaUrl)) e.push('mediaUrl is required (official API publishes from a hosted media URL)');
    else if (!/^https:\/\//.test(p.mediaUrl)) e.push('mediaUrl must be an https URL');
    return e;
  },
  facebookPublish(p) {
    const e = [];
    if (!nonEmpty(p.message) && !nonEmpty(p.link)) e.push('message or link is required');
    if (p.link != null && !/^https:\/\//.test(p.link)) e.push('link must be an https URL');
    return e;
  },
  emailSend(p) {
    const e = [];
    if (!EMAIL.test(p.to ?? '')) e.push('to must be a valid email address');
    if (!nonEmpty(p.subject)) e.push('subject is required');
    if (!nonEmpty(p.body)) e.push('body is required');
    return e;
  },
  paymentInitiate(p) {
    const e = [];
    if (!Number.isFinite(p.amount) || p.amount <= 0) e.push('amount must be a positive number');
    if (!CURRENCY.test(p.currency ?? '')) e.push('currency must be a 3-letter ISO code (e.g. KES)');
    if (!nonEmpty(p.payerRef)) e.push('payerRef is required (who is being charged/requested)');
    if (!nonEmpty(p.description)) e.push('description is required');
    return e;
  },
  paymentRefund(p) {
    const e = [];
    if (!nonEmpty(p.paymentRef)) e.push('paymentRef is required (original provider payment id)');
    if (!Number.isFinite(p.amount) || p.amount <= 0) e.push('amount must be a positive number');
    if (!CURRENCY.test(p.currency ?? '')) e.push('currency must be a 3-letter ISO code (e.g. KES)');
    return e;
  },
  shippingCreate(p) {
    const e = [];
    if (!nonEmpty(p.recipientName)) e.push('recipientName is required');
    if (!nonEmpty(p.address)) e.push('address is required');
    if (!Number.isFinite(p.parcelWeightKg) || p.parcelWeightKg <= 0) e.push('parcelWeightKg must be a positive number');
    return e;
  },
};

const spec = (providerId, actions) => {
  const registry = getIntegration(providerId);
  return Object.freeze({
    providerId,
    label: registry.label,
    officialRoute: registry.officialRoute,
    approvalCategory: registry.approvalCategory,
    officialOnly: true,
    actions: Object.freeze(actions),
    status: 'not_connected', // until a verified connection record says otherwise
  });
};

export const EXECUTOR_SPECS = Object.freeze([
  spec('whatsapp', ['send_message']),
  spec('instagram', ['publish_post']),
  spec('facebook', ['publish_post']),
  spec('email', ['send_email']),
  spec('payments', ['initiate_payment', 'refund_payment']),
  spec('shipping', ['create_shipment']),
]);

export const EXECUTOR_PROVIDER_IDS = Object.freeze(EXECUTOR_SPECS.map((s) => s.providerId));

const VALIDATORS = Object.freeze({
  'whatsapp:send_message': v.whatsappSend,
  'instagram:publish_post': v.instagramPublish,
  'facebook:publish_post': v.facebookPublish,
  'email:send_email': v.emailSend,
  'payments:initiate_payment': v.paymentInitiate,
  'payments:refund_payment': v.paymentRefund,
  'shipping:create_shipment': v.shippingCreate,
});

export function getExecutorSpec(providerId) {
  return EXECUTOR_SPECS.find((s) => s.providerId === providerId) ?? null;
}

export function validateExecutorPayload(providerId, action, payload) {
  const errors = [];
  const executorSpec = getExecutorSpec(providerId);
  if (!executorSpec) return { ok: false, errors: [`unknown executor provider: ${providerId}`] };
  if (!executorSpec.actions.includes(action)) {
    return { ok: false, errors: [`unknown action for ${providerId}: ${action} (allowed: ${executorSpec.actions.join(', ')})`] };
  }
  if (!isRecord(payload)) return { ok: false, errors: ['payload must be an object'] };
  for (const key of findSecretKeys(payload)) errors.push(`secret-like field must not be in payload: ${key}`);
  errors.push(...VALIDATORS[`${providerId}:${action}`](payload));
  return { ok: errors.length === 0, errors };
}

const canonical = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
};

/**
 * Deterministic idempotency key for one exact provider/action/payload, so a
 * retry of the same intent reuses the key and the provider can dedupe. An
 * explicit caller key is honoured after a charset/length check.
 */
export function deriveIdempotencyKey(providerId, action, payload, explicitKey = null) {
  if (explicitKey != null) {
    if (typeof explicitKey !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/.test(explicitKey)) {
      throw new TypeError('idempotencyKey must be 8-128 chars of [A-Za-z0-9._:-]');
    }
    return explicitKey;
  }
  const digest = checksum(canonical({ providerId, action, payload: payload ?? {} }));
  const digest2 = checksum(canonical({ payload: payload ?? {}, action, providerId }));
  return `${providerId}:${action}:${digest}${digest2}`;
}

/**
 * The exact approval scope for an executor call. The owner approves THIS
 * (via operations.createApprovalRequest/decideApprovalRequest); any change
 * to target or amount afterwards voids the approval.
 */
export function approvalActionFor(providerId, action, payload = {}, businessId = null) {
  const executorSpec = getExecutorSpec(providerId);
  if (!executorSpec) throw new TypeError(`unknown executor provider: ${providerId}`);
  const target = payload.to ?? payload.payerRef ?? payload.paymentRef
    ?? payload.recipientName ?? payload.mediaUrl ?? null;
  return {
    title: `${executorSpec.label}: ${action}`,
    category: executorSpec.approvalCategory,
    target: target != null ? String(target) : null,
    amount: Number.isFinite(payload.amount) ? payload.amount : null,
    businessId: businessId ?? null,
  };
}

const blocked = (status, providerId, action, idempotencyKey, reason, extra = {}) => ({
  status, providerId, action, idempotencyKey,
  executed: false, externalEffectConfirmed: false, evidenceRef: null, reason, ...extra,
});

/**
 * Build one gated executor. `connectionRecord` is the owner-recorded,
 * verified connection metadata (integrations.mjs); `transport` is the real
 * official-API client, injected only once the owner has connected the
 * account — it receives {providerId, action, payload, idempotencyKey} and
 * must return {evidenceRef} with the provider's message/post/payment id.
 * Without both, execute() blocks and never calls anything.
 */
export function createIntegrationExecutor(providerId, { connectionRecord = null, transport = null } = {}) {
  const executorSpec = getExecutorSpec(providerId);
  if (!executorSpec) throw new TypeError(`unknown executor provider: ${providerId}`);
  const completed = new Map(); // idempotencyKey -> evidenceRef (this process)
  const inFlight = new Map(); // idempotencyKey -> Promise<result>

  async function execute({
    action, payload = {}, approvalReceipt = null, businessId = null,
    idempotencyKey: explicitKey = null, at,
  } = {}) {
    let idempotencyKey;
    try {
      idempotencyKey = deriveIdempotencyKey(providerId, action, payload, explicitKey);
    } catch (err) {
      return blocked('invalid_payload', providerId, action ?? null, null, err.message);
    }
    const validation = validateExecutorPayload(providerId, action, payload);
    if (!validation.ok) {
      return blocked('invalid_payload', providerId, action, idempotencyKey, 'payload_validation_failed', { errors: validation.errors });
    }
    if (completed.has(idempotencyKey)) {
      return blocked('duplicate', providerId, action, idempotencyKey, 'already_executed_with_this_idempotency_key', {
        evidenceRef: completed.get(idempotencyKey),
      });
    }
    if (inFlight.has(idempotencyKey)) return inFlight.get(idempotencyKey);

    const run = (async () => {
      // Gate 1: verified connection for THIS provider. A transport alone, or
      // an unverified/manual record, is not a connection.
      if (!isRecord(connectionRecord) || connectionRecord.providerId !== providerId
        || connectionStatus(connectionRecord).state !== 'connected') {
        return blocked('blocked_not_connected', providerId, action, idempotencyKey, `${providerId} is not verified-connected`);
      }
      // Gate 2: approval receipt bound to this exact action scope.
      const approval = canExecuteWithApproval(
        approvalReceipt, approvalActionFor(providerId, action, payload, businessId), at,
      );
      if (!approval.allowed) {
        return blocked('blocked_no_approval', providerId, action, idempotencyKey, approval.reason);
      }
      // Gate 3: a real official transport must have been injected.
      if (typeof transport !== 'function') {
        return blocked('blocked_not_connected', providerId, action, idempotencyKey, 'official_transport_not_configured');
      }
      let output;
      try {
        output = await transport({ providerId, action, payload, idempotencyKey });
      } catch (err) {
        // Not cached: the caller may retry with the SAME idempotency key and
        // the provider dedupes if the first attempt actually landed.
        return blocked('failed', providerId, action, idempotencyKey,
          err instanceof Error ? err.message : String(err), { retryable: true });
      }
      const evidenceRef = isRecord(output) ? output.evidenceRef ?? output.providerRef ?? null : null;
      if (!(typeof evidenceRef === 'string' && evidenceRef.trim())) {
        return blocked('failed_no_evidence', providerId, action, idempotencyKey,
          'transport returned no evidenceRef; success not claimed', { retryable: true });
      }
      completed.set(idempotencyKey, evidenceRef);
      return {
        status: 'executed', providerId, action, idempotencyKey,
        executed: true, externalEffectConfirmed: true, evidenceRef, reason: 'provider_evidence_received',
      };
    })();

    inFlight.set(idempotencyKey, run);
    try {
      return await run;
    } finally {
      inFlight.delete(idempotencyKey);
    }
  }

  return Object.freeze({
    providerId,
    spec: executorSpec,
    actions: executorSpec.actions,
    connectionState: () => (isRecord(connectionRecord) && connectionRecord.providerId === providerId
      ? connectionStatus(connectionRecord).state
      : 'not_connected'),
    validate: (action, payload) => validateExecutorPayload(providerId, action, payload),
    approvalActionFor: (action, payload, businessId) => approvalActionFor(providerId, action, payload, businessId),
    execute,
  });
}

/** All six gated executors; per-provider options keyed by providerId. */
export function createAllExecutors(optionsByProvider = {}) {
  return Object.freeze(Object.fromEntries(
    EXECUTOR_PROVIDER_IDS.map((id) => [id, createIntegrationExecutor(id, optionsByProvider[id] ?? {})]),
  ));
}
