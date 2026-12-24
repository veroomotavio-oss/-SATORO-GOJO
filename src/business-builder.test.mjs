import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBusinessDraft, selectBusinessName, updateCatalogueItem, addCatalogueItem,
  setVerificationItem, draftReadiness, requestPublishApproval, applyApprovalDecision,
  markPublished, markConnected, toProject, slugify, suggestBusinessNames,
} from './business-builder.mjs';

const NOW = '2026-12-24T09:00:00.000Z';
const approved = {
  id: 'opp-1', title: 'Fresh Juice Bar', audience: 'gym members in Nakuru',
  problem: 'no healthy drinks nearby', idea: 'Cold-pressed juice subscriptions',
  status: 'Approved', createdAt: NOW,
};

function readyDraft() {
  let draft = createBusinessDraft(approved, { now: NOW, id: 'biz-1' });
  draft = selectBusinessName(draft, draft.nameOptions[0].name, { now: NOW });
  draft = updateCatalogueItem(draft, 'item-1', { priceMinor: 35000 }, { now: NOW });
  for (const item of draft.verificationChecklist) {
    if (item.state !== 'done') draft = setVerificationItem(draft, item.key, true, { now: NOW });
  }
  return draft;
}

test('refuses to build from a non-approved opportunity', () => {
  assert.throws(() => createBusinessDraft({ ...approved, status: 'New' }), /must be Approved/);
  assert.throws(() => createBusinessDraft({ ...approved, status: 'Archived' }), /must be Approved/);
});

test('draft is clearly unpublished and unconnected, with no invented price', () => {
  const draft = createBusinessDraft(approved, { now: NOW, id: 'biz-1' });
  assert.equal(draft.state, 'draft');
  assert.equal(draft.website.state, 'draft');
  assert.equal(draft.website.publishedUrl, null);
  assert.deepEqual(draft.connections, {
    hosting: 'not_connected', domain: 'not_connected',
    checkout: 'not_connected', orders: 'spec_only',
  });
  assert.equal(draft.website.catalogueItems[0].priceMinor, null);
  assert.equal(draft.website.checkoutFlow.state, 'spec_only');
  assert.equal(draft.website.checkoutFlow.provider, null);
  assert.equal(draft.orderConnection.state, 'spec_only');
  assert.ok(draft.nameOptions.length >= 3);
  assert.ok(draft.nameOptions.every((n) => n.availability === 'unchecked'));
  assert.ok(draft.plan.sections.some((s) => s.key === 'pricing' && s.status === 'needs_input'));
  assert.ok(draft.domainHostingChecklist.some((i) => i.key === 'register_domain' && i.requiresSpend && i.requiresApproval));
});

test('slugify and name suggestions are deterministic', () => {
  assert.equal(slugify('Fresh Juice Bar!'), 'fresh-juice-bar');
  assert.deepEqual(suggestBusinessNames(approved), suggestBusinessNames(approved));
});

test('readiness blocks approval until name, price and verification are done', () => {
  const draft = createBusinessDraft(approved, { now: NOW });
  const { readyToRequestApproval, blockers } = draftReadiness(draft);
  assert.equal(readyToRequestApproval, false);
  assert.ok(blockers.some((b) => b.includes('name')));
  assert.ok(blockers.some((b) => b.includes('price')));
  assert.throws(() => requestPublishApproval(draft, { now: NOW }), /not ready/);
  assert.equal(draftReadiness(readyDraft()).readyToRequestApproval, true);
});

test('approval gate: request -> approve still does not publish', () => {
  const { draft, approvalRequest } = requestPublishApproval(readyDraft(), { now: NOW, approvalId: 'appr-1' });
  assert.equal(approvalRequest.status, 'Pending');
  assert.equal(draft.approvalGate.status, 'pending');
  assert.throws(() => requestPublishApproval(draft, { now: NOW }), /already pending/);
  assert.throws(
    () => applyApprovalDecision(draft, { id: 'other', status: 'Approved' }),
    /does not match/,
  );
  const decided = applyApprovalDecision(draft, { id: 'appr-1', status: 'Approved', decidedAt: NOW });
  assert.equal(decided.state, 'approved_to_publish');
  assert.equal(decided.website.state, 'approved_to_publish');
  assert.equal(decided.website.publishedUrl, null);
  assert.equal(decided.connections.hosting, 'not_connected');
});

test('rejection keeps the draft unpublished', () => {
  const { draft } = requestPublishApproval(readyDraft(), { now: NOW, approvalId: 'appr-2' });
  const decided = applyApprovalDecision(draft, { id: 'appr-2', status: 'Rejected', decidedAt: NOW });
  assert.equal(decided.state, 'draft');
  assert.equal(decided.approvalGate.status, 'rejected');
});

test('markPublished needs approval and https evidence', () => {
  const evidence = { url: 'https://freshjuice.example.co.ke', verifiedAt: NOW };
  assert.throws(() => markPublished(readyDraft(), evidence), /approval has not been granted/);
  const { draft } = requestPublishApproval(readyDraft(), { now: NOW, approvalId: 'appr-3' });
  const approvedDraft = applyApprovalDecision(draft, { id: 'appr-3', status: 'Approved', decidedAt: NOW });
  assert.throws(() => markPublished(approvedDraft, { url: 'http://x.example', verifiedAt: NOW }), /https/);
  assert.throws(() => markPublished(approvedDraft, { url: 'https://x.example' }), /verifiedAt/);
  const published = markPublished(approvedDraft, evidence, { now: NOW });
  assert.equal(published.state, 'published');
  assert.equal(published.website.publishedUrl, evidence.url);
});

test('checkout cannot be marked connected without a verified test payment', () => {
  const { draft } = requestPublishApproval(readyDraft(), { now: NOW, approvalId: 'appr-4' });
  const approvedDraft = applyApprovalDecision(draft, { id: 'appr-4', status: 'Approved', decidedAt: NOW });
  assert.throws(
    () => markConnected(approvedDraft, 'checkout', { detail: 'provider X', verifiedAt: NOW }),
    /test payment/,
  );
  const connected = markConnected(approvedDraft, 'checkout', {
    detail: 'provider X, KES 1 test paid and refunded', verifiedAt: NOW, testPaymentVerified: true,
  }, { now: NOW });
  assert.equal(connected.connections.checkout, 'connected');
  assert.equal(connected.orderConnection.state, 'connected');
});

test('catalogue validation and toProject shape', () => {
  let draft = createBusinessDraft(approved, { now: NOW });
  assert.throws(() => addCatalogueItem(draft, { name: 'X', priceMinor: -5 }), /priceMinor/);
  assert.throws(() => addCatalogueItem(draft, { name: 'X', priceMinor: 10.5 }), /priceMinor/);
  draft = addCatalogueItem(draft, { id: 'item-2', name: 'Weekly plan', priceMinor: 150000 }, { now: NOW });
  assert.equal(draft.website.catalogueItems.length, 2);
  const project = toProject(selectBusinessName(draft, 'Fresh Juice Bar', { now: NOW }), { now: NOW, projectId: 'proj-1' });
  assert.deepEqual(Object.keys(project).sort(), ['createdAt', 'description', 'id', 'name', 'opportunityId', 'status']);
  assert.equal(project.status, 'Planning');
  assert.equal(project.opportunityId, 'opp-1');
});

test('functions do not mutate the input draft', () => {
  const draft = createBusinessDraft(approved, { now: NOW });
  const before = JSON.stringify(draft);
  selectBusinessName(draft, 'Fresh Juice Bar', { now: NOW });
  assert.equal(JSON.stringify(draft), before);
});
