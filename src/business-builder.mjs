// Slice 3 — Business creation & website/store builder (draft layer).
//
// Pure state logic only: no network, no hosting, no domain registration,
// no checkout, no spending. A draft created here is NEVER published or
// connected by this module. Publishing/connecting can only be *recorded*
// after (a) an owner approval and (b) caller-supplied evidence that the
// real external step happened elsewhere and was verified.
//
// Shapes intentionally mirror src/workspace.tsx:
//   Opportunity { id, title, audience, problem, idea, status, createdAt }
//   Project     { id, name, description, status, createdAt, opportunityId? }
//   ApprovalRequest { id, title, description, status, createdAt, decidedAt? }

const clone = (value) => JSON.parse(JSON.stringify(value));

function requireObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${label} must be an object`);
  }
  return value;
}

function requireText(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new TypeError(`${label} must be a non-empty string`);
  }
  return value.trim();
}

function optionalText(value, label) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new TypeError(`${label} must be a string`);
  return value.trim();
}

function nowIso(options) {
  const now = options?.now ?? new Date().toISOString();
  if (typeof now !== 'string' || Number.isNaN(Date.parse(now))) {
    throw new TypeError('options.now must be an ISO date-time string');
  }
  return new Date(now).toISOString();
}

let fallbackCounter = 0;
function makeId(options, prefix) {
  if (options?.idFactory) return requireText(String(options.idFactory(prefix)), 'idFactory result');
  if (options?.id) return requireText(options.id, 'options.id');
  fallbackCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${fallbackCounter.toString(36)}`;
}

/** URL-safe slug, e.g. "Fresh Juice Bar!" -> "fresh-juice-bar". */
export function slugify(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
}

function titleWords(title) {
  return title.replace(/[^a-zA-Z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);
}

/**
 * Deterministic name options derived from the opportunity title.
 * These are suggestions only — availability (domain, social handles,
 * business registration) is NOT checked here and must be verified
 * before use. Each option says so.
 */
export function suggestBusinessNames(opportunity) {
  requireObject(opportunity, 'opportunity');
  const title = requireText(opportunity.title, 'opportunity.title');
  const words = titleWords(title);
  const base = words.slice(0, 3).join(' ') || title;
  const compact = words.slice(0, 2).join('') || base.replace(/\s+/g, '');
  const candidates = [
    base,
    `${compact} Co`,
    `${base} Studio`,
    `${compact} KE`,
    `The ${base}`,
  ];
  const seen = new Set();
  const options = [];
  for (const name of candidates) {
    const slug = slugify(name);
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    options.push({
      name,
      slug,
      domainCandidates: [`${slug}.co.ke`, `${slug}.com`],
      availability: 'unchecked',
      note: 'Availability not checked. Verify domain, social handles and business-name registration before use.',
    });
  }
  return options;
}

function planSections(opportunity) {
  const idea = optionalText(opportunity.idea, 'opportunity.idea');
  const audience = optionalText(opportunity.audience, 'opportunity.audience');
  const problem = optionalText(opportunity.problem, 'opportunity.problem');
  const section = (key, title, body) => ({
    key,
    title,
    body,
    status: body ? 'draft' : 'needs_input',
  });
  return [
    section('offer', 'Offer', idea),
    section('audience', 'Target audience', audience),
    section('problem', 'Problem being solved', problem),
    section('pricing', 'Pricing', ''),
    section('channels', 'Sales channels', ''),
    section('operations', 'Operations & fulfilment', ''),
    section('risks', 'Risks & checks before spending', ''),
    section('first_30_days', 'First 30 days', ''),
  ];
}

function websiteDraft(opportunity) {
  const idea = optionalText(opportunity.idea, 'opportunity.idea');
  const audience = optionalText(opportunity.audience, 'opportunity.audience');
  const problem = optionalText(opportunity.problem, 'opportunity.problem');
  return {
    state: 'draft', // 'draft' | 'approved_to_publish' | 'published' (evidence-gated)
    publishedUrl: null,
    pages: [
      { key: 'home', title: 'Home', path: '/', status: 'draft', purpose: 'Landing page: headline, offer, proof, call to action.' },
      { key: 'catalogue', title: 'Catalogue', path: '/catalogue', status: 'draft', purpose: 'Products/services with prices once the owner sets them.' },
      { key: 'about', title: 'About', path: '/about', status: 'draft', purpose: 'Who runs the business and why customers can trust it.' },
      { key: 'contact', title: 'Contact', path: '/contact', status: 'draft', purpose: 'Enquiry form / WhatsApp / phone — channel chosen by owner.' },
      { key: 'checkout', title: 'Checkout', path: '/checkout', status: 'spec_only', purpose: 'Checkout flow spec only; no payment provider is connected.' },
    ],
    landing: {
      headline: idea || '',
      subheadline: problem ? `For ${audience || 'customers'}: ${problem}` : '',
      callToAction: 'Enquire now',
      status: idea ? 'draft' : 'needs_input',
    },
    catalogueItems: [
      {
        id: 'item-1',
        name: idea || 'First offer (name it)',
        description: problem,
        kind: 'service_or_product',
        priceMinor: null, // owner must set a real price; never invented here
        currency: 'KES',
        status: 'draft',
        stock: null, // null = not tracked / not applicable
      },
    ],
    checkoutFlow: {
      state: 'spec_only',
      provider: null,
      steps: [
        { key: 'cart', label: 'Customer reviews items and total', state: 'spec_only' },
        { key: 'details', label: 'Customer gives name and contact', state: 'spec_only' },
        { key: 'payment', label: 'Payment (provider not connected; M-Pesa/manual proof is a later slice)', state: 'not_connected' },
        { key: 'confirmation', label: 'Order confirmation shown and recorded', state: 'spec_only' },
        { key: 'fulfilment', label: 'Owner fulfils and updates order status', state: 'spec_only' },
      ],
      note: 'Specification only. No payment can be taken until a provider is connected with owner approval and tested end to end.',
    },
  };
}

function domainHostingChecklist() {
  const item = (key, label, requiresApproval, requiresSpend) => ({
    key, label, state: 'todo', requiresApproval, requiresSpend,
  });
  return [
    item('choose_name', 'Owner picks a business name from the options (or supplies one)', false, false),
    item('check_name_availability', 'Check domain, social handles and business-name availability', false, false),
    item('choose_hosting', 'Choose hosting (free tier first; paid only with owner approval)', true, false),
    item('register_domain', 'Register domain (spends money — approval required first)', true, true),
    item('connect_domain', 'Point domain at hosting and verify HTTPS loads', true, false),
    item('connect_checkout', 'Connect a payment provider and test a real small payment + refund path', true, true),
    item('legal_pages', 'Add terms, privacy and refund/contact details (Kenya compliance check)', false, false),
    item('publish', 'Publish the site and verify every page on a real phone', true, false),
  ];
}

function verificationChecklist() {
  const item = (key, label) => ({ key, label, state: 'todo' });
  return [
    item('name_selected', 'Business name selected by owner'),
    item('offer_priced', 'At least one catalogue item has a real owner-set price'),
    item('landing_reviewed', 'Landing headline/offer reviewed by owner'),
    item('contact_channel', 'A real contact channel (phone/WhatsApp/email) is set'),
    item('no_fake_claims', 'No unverified claims, reviews, prices or stock on any page'),
    item('mobile_check', 'Draft reviewed at small-screen Android width'),
  ];
}

/**
 * How orders/activity WOULD connect to the existing workspace collections
 * once a real store exists. Spec only — nothing is wired by this module.
 */
export function orderConnectionSpec() {
  return {
    state: 'spec_only',
    orderStates: ['new', 'awaiting_payment', 'paid', 'fulfilling', 'completed', 'cancelled', 'refunded'],
    events: [
      { event: 'order.created', writesTo: 'customers (Lead/Customer) + project activity', state: 'spec_only' },
      { event: 'order.paid', writesTo: 'financeEntries (Income) after payment proof verified', state: 'spec_only' },
      { event: 'order.completed', writesTo: 'project activity + customer stage Customer', state: 'spec_only' },
      { event: 'enquiry.received', writesTo: 'customers (Lead) + follow-up task', state: 'spec_only' },
    ],
    note: 'No store, webhook or payment connection exists yet. Do not present orders/revenue as real until a provider is connected and a test order is verified.',
  };
}

/**
 * Create a business project draft from an APPROVED opportunity.
 * Throws if the opportunity is not Approved — discovery/approval is the
 * owner's gate and is not bypassed here.
 */
export function createBusinessDraft(opportunity, options = {}) {
  requireObject(opportunity, 'opportunity');
  requireText(opportunity.id, 'opportunity.id');
  requireText(opportunity.title, 'opportunity.title');
  if (opportunity.status !== 'Approved') {
    throw new Error(
      `Cannot build a business draft from an opportunity with status "${opportunity.status ?? 'unknown'}"; it must be Approved first.`,
    );
  }
  const createdAt = nowIso(options);
  const draft = {
    id: makeId(options, 'business'),
    opportunityId: opportunity.id,
    state: 'draft', // overall: 'draft' | 'approved_to_publish' | 'published'
    createdAt,
    updatedAt: createdAt,
    nameOptions: suggestBusinessNames(opportunity),
    selectedName: null,
    branding: {
      status: 'draft',
      tone: '',
      palette: [], // owner/agent fills real choices; none invented as "final"
      logoBrief: '',
      logoState: 'not_created',
    },
    plan: { status: 'draft', sections: planSections(opportunity) },
    website: websiteDraft(opportunity),
    domainHostingChecklist: domainHostingChecklist(),
    verificationChecklist: verificationChecklist(),
    orderConnection: orderConnectionSpec(),
    connections: {
      hosting: 'not_connected',
      domain: 'not_connected',
      checkout: 'not_connected',
      orders: 'spec_only',
    },
    approvalGate: {
      requiredFor: ['publish', 'spend', 'register_domain', 'connect_checkout'],
      status: 'not_requested', // 'not_requested' | 'pending' | 'approved' | 'rejected'
      approvalId: null,
      decidedAt: null,
    },
    activity: [{ at: createdAt, actor: 'system', event: 'draft_created', detail: `Draft created from approved opportunity ${opportunity.id}. Nothing published or connected.` }],
  };
  return draft;
}

function touch(draft, options, event, detail, actor = 'owner') {
  draft.updatedAt = nowIso(options);
  draft.activity.push({ at: draft.updatedAt, actor, event, detail });
  return draft;
}

export function selectBusinessName(draft, name, options = {}) {
  const next = clone(requireObject(draft, 'draft'));
  next.selectedName = requireText(name, 'name');
  markVerification(next, 'name_selected');
  return touch(next, options, 'name_selected', `Selected name: ${next.selectedName}. Availability still unchecked.`);
}

export function updateBranding(draft, patch, options = {}) {
  requireObject(patch, 'patch');
  const next = clone(requireObject(draft, 'draft'));
  if (patch.tone !== undefined) next.branding.tone = optionalText(patch.tone, 'patch.tone');
  if (patch.logoBrief !== undefined) next.branding.logoBrief = optionalText(patch.logoBrief, 'patch.logoBrief');
  if (patch.palette !== undefined) {
    if (!Array.isArray(patch.palette) || patch.palette.some((c) => typeof c !== 'string')) {
      throw new TypeError('patch.palette must be an array of colour strings');
    }
    next.branding.palette = patch.palette.map((c) => c.trim()).filter(Boolean);
  }
  next.branding.status = 'draft';
  return touch(next, options, 'branding_updated', 'Branding basics updated (still draft).');
}

export function updatePlanSection(draft, key, body, options = {}) {
  const next = clone(requireObject(draft, 'draft'));
  const section = next.plan.sections.find((s) => s.key === key);
  if (!section) throw new Error(`Unknown plan section: ${key}`);
  section.body = optionalText(body, 'body');
  section.status = section.body ? 'draft' : 'needs_input';
  return touch(next, options, 'plan_section_updated', `Plan section "${key}" updated.`);
}

export function addCatalogueItem(draft, item, options = {}) {
  requireObject(item, 'item');
  const next = clone(requireObject(draft, 'draft'));
  const entry = {
    id: item.id ? requireText(item.id, 'item.id') : makeId(options, 'item'),
    name: requireText(item.name, 'item.name'),
    description: optionalText(item.description, 'item.description'),
    kind: item.kind ? requireText(item.kind, 'item.kind') : 'service_or_product',
    priceMinor: validatePrice(item.priceMinor),
    currency: item.currency ? requireText(item.currency, 'item.currency') : 'KES',
    status: 'draft',
    stock: item.stock === undefined ? null : validateStock(item.stock),
  };
  if (next.website.catalogueItems.some((i) => i.id === entry.id)) {
    throw new Error(`Catalogue item id already exists: ${entry.id}`);
  }
  next.website.catalogueItems.push(entry);
  refreshPricedVerification(next);
  return touch(next, options, 'catalogue_item_added', `Catalogue item added: ${entry.name}.`);
}

export function updateCatalogueItem(draft, itemId, patch, options = {}) {
  requireObject(patch, 'patch');
  const next = clone(requireObject(draft, 'draft'));
  const entry = next.website.catalogueItems.find((i) => i.id === itemId);
  if (!entry) throw new Error(`Unknown catalogue item: ${itemId}`);
  if (patch.name !== undefined) entry.name = requireText(patch.name, 'patch.name');
  if (patch.description !== undefined) entry.description = optionalText(patch.description, 'patch.description');
  if (patch.priceMinor !== undefined) entry.priceMinor = validatePrice(patch.priceMinor);
  if (patch.currency !== undefined) entry.currency = requireText(patch.currency, 'patch.currency');
  if (patch.stock !== undefined) entry.stock = validateStock(patch.stock);
  refreshPricedVerification(next);
  return touch(next, options, 'catalogue_item_updated', `Catalogue item updated: ${entry.name}.`);
}

function validatePrice(priceMinor) {
  if (priceMinor === undefined || priceMinor === null) return null;
  if (!Number.isInteger(priceMinor) || priceMinor < 0) {
    throw new TypeError('priceMinor must be a non-negative integer (minor units, e.g. cents) or null');
  }
  return priceMinor;
}

function validateStock(stock) {
  if (stock === null) return null;
  if (!Number.isInteger(stock) || stock < 0) {
    throw new TypeError('stock must be a non-negative integer or null (untracked)');
  }
  return stock;
}

function markVerification(draft, key) {
  const item = draft.verificationChecklist.find((i) => i.key === key);
  if (item) item.state = 'done';
}

function refreshPricedVerification(draft) {
  const priced = draft.website.catalogueItems.some((i) => i.priceMinor !== null);
  const item = draft.verificationChecklist.find((i) => i.key === 'offer_priced');
  if (item) item.state = priced ? 'done' : 'todo';
}

/** Owner/agent may tick draft verification items only — never connections. */
export function setVerificationItem(draft, key, done, options = {}) {
  const next = clone(requireObject(draft, 'draft'));
  const item = next.verificationChecklist.find((i) => i.key === key);
  if (!item) throw new Error(`Unknown verification item: ${key}`);
  item.state = done ? 'done' : 'todo';
  return touch(next, options, 'verification_updated', `Verification "${key}" -> ${item.state}.`);
}

/** What still blocks asking the owner to approve publishing/spending. */
export function draftReadiness(draft) {
  requireObject(draft, 'draft');
  const blockers = [];
  if (!draft.selectedName) blockers.push('No business name selected.');
  if (!draft.website.catalogueItems.some((i) => i.priceMinor !== null)) {
    blockers.push('No catalogue item has an owner-set price.');
  }
  if (!draft.website.landing.headline) blockers.push('Landing headline is empty.');
  for (const item of draft.verificationChecklist) {
    if (item.state !== 'done') blockers.push(`Verification incomplete: ${item.label}.`);
  }
  return { readyToRequestApproval: blockers.length === 0, blockers };
}

/**
 * Ask for owner approval to publish / spend. Returns the updated draft
 * plus an ApprovalRequest-shaped record for the existing approvals list.
 * Approving does NOT publish anything (see applyApproval / markPublished).
 */
export function requestPublishApproval(draft, options = {}) {
  const next = clone(requireObject(draft, 'draft'));
  const { readyToRequestApproval, blockers } = draftReadiness(next);
  if (!readyToRequestApproval) {
    throw new Error(`Draft is not ready to request approval: ${blockers.join(' ')}`);
  }
  if (next.approvalGate.status === 'pending') {
    throw new Error('A publish/spend approval is already pending for this draft.');
  }
  const createdAt = nowIso(options);
  const approvalRequest = {
    id: options.approvalId ? requireText(options.approvalId, 'options.approvalId') : makeId(options, 'approval'),
    title: `Publish/spend approval: ${next.selectedName}`,
    description:
      'Approve publishing this business draft and any listed spend (domain/hosting/checkout). ' +
      'Approval alone does not publish or connect anything; each external step still needs evidence.',
    status: 'Pending',
    createdAt,
  };
  next.approvalGate = { ...next.approvalGate, status: 'pending', approvalId: approvalRequest.id, decidedAt: null };
  touch(next, options, 'approval_requested', `Publish/spend approval requested (${approvalRequest.id}).`);
  return { draft: next, approvalRequest };
}

/** Record the owner's decision. Approved => 'approved_to_publish', still unpublished. */
export function applyApprovalDecision(draft, approval, options = {}) {
  requireObject(approval, 'approval');
  const next = clone(requireObject(draft, 'draft'));
  if (next.approvalGate.status !== 'pending') {
    throw new Error('No publish/spend approval is pending for this draft.');
  }
  if (approval.id !== next.approvalGate.approvalId) {
    throw new Error('Approval id does not match the pending request for this draft.');
  }
  if (approval.status !== 'Approved' && approval.status !== 'Rejected') {
    throw new Error(`Approval status must be Approved or Rejected, got "${approval.status}".`);
  }
  const decidedAt = approval.decidedAt ? nowIso({ now: approval.decidedAt }) : nowIso(options);
  next.approvalGate = {
    ...next.approvalGate,
    status: approval.status === 'Approved' ? 'approved' : 'rejected',
    decidedAt,
  };
  if (approval.status === 'Approved') {
    next.state = 'approved_to_publish';
    next.website.state = 'approved_to_publish';
  }
  return touch(
    next, options, 'approval_decided',
    approval.status === 'Approved'
      ? 'Owner approved publishing/spending. Still NOT published or connected until evidence is recorded.'
      : 'Owner rejected publishing/spending. Draft remains unpublished.',
  );
}

function requireApprovedGate(draft, action) {
  if (draft.approvalGate.status !== 'approved') {
    throw new Error(`Cannot ${action}: owner publish/spend approval has not been granted.`);
  }
}

/**
 * Record that the site really is live. Requires prior approval AND
 * evidence (a real https URL + when it was verified). This module does
 * not publish; it only records a verified external fact.
 */
export function markPublished(draft, evidence, options = {}) {
  requireObject(evidence, 'evidence');
  const next = clone(requireObject(draft, 'draft'));
  requireApprovedGate(next, 'mark published');
  const url = requireText(evidence.url, 'evidence.url');
  let parsed;
  try { parsed = new URL(url); } catch { throw new TypeError('evidence.url must be a valid URL'); }
  if (parsed.protocol !== 'https:') throw new TypeError('evidence.url must be an https URL');
  const verifiedAt = nowIso({ now: requireText(evidence.verifiedAt, 'evidence.verifiedAt') });
  next.state = 'published';
  next.website.state = 'published';
  next.website.publishedUrl = url;
  next.connections.hosting = 'connected';
  const item = next.domainHostingChecklist.find((i) => i.key === 'publish');
  if (item) item.state = 'done';
  return touch(next, options, 'published_recorded', `Published state recorded from evidence: ${url} verified ${verifiedAt}.`);
}

/**
 * Record a real connection (domain/checkout/hosting) from evidence.
 * Requires approval; checkout additionally requires a tested payment note.
 */
export function markConnected(draft, service, evidence, options = {}) {
  requireObject(evidence, 'evidence');
  const next = clone(requireObject(draft, 'draft'));
  if (!['hosting', 'domain', 'checkout'].includes(service)) {
    throw new Error(`Unknown service: ${service}. Expected hosting, domain or checkout.`);
  }
  requireApprovedGate(next, `mark ${service} connected`);
  const detail = requireText(evidence.detail, 'evidence.detail');
  const verifiedAt = nowIso({ now: requireText(evidence.verifiedAt, 'evidence.verifiedAt') });
  if (service === 'checkout' && evidence.testPaymentVerified !== true) {
    throw new Error('Checkout cannot be marked connected until a real test payment (and refund path) is verified.');
  }
  next.connections[service] = 'connected';
  const checklistKey = { hosting: 'choose_hosting', domain: 'connect_domain', checkout: 'connect_checkout' }[service];
  const item = next.domainHostingChecklist.find((i) => i.key === checklistKey);
  if (item) item.state = 'done';
  if (service === 'checkout') {
    next.website.checkoutFlow.state = 'connected';
    next.orderConnection.state = 'connected';
  }
  return touch(next, options, 'connection_recorded', `${service} marked connected from evidence verified ${verifiedAt}: ${detail}`);
}

/** Project-shaped record for the existing workspace projects list. */
export function toProject(draft, options = {}) {
  requireObject(draft, 'draft');
  const name = draft.selectedName || draft.nameOptions?.[0]?.name || 'Untitled business';
  const offer = draft.plan.sections.find((s) => s.key === 'offer')?.body ?? '';
  return {
    id: options.projectId ? requireText(options.projectId, 'options.projectId') : makeId(options, 'project'),
    name,
    description: offer,
    status: 'Planning',
    createdAt: nowIso(options),
    opportunityId: draft.opportunityId,
  };
}
