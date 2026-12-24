// Slice 9 — Supply chain / inventory. Pure logic only: no ordering, no payment,
// no shipping API. Checklist: supply chain/inventory. Approved addition:
// fraud/scam checks before supplier payment. Placing an order is approval-
// gated and fraud-check-gated; this module only records decisions.

let counter = 0;
const makeId = (prefix, id) => id || `${prefix}-${Date.now()}-${++counter}`;
const nowIso = (at) => at || new Date().toISOString();
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
function requireText(v, f) { const s = String(v ?? '').trim(); if (!s) throw new TypeError(`${f} is required`); return s; }
function requireNonNegative(v, f) { const n = Number(v); if (!Number.isFinite(n) || n < 0) throw new RangeError(`${f} must be a non-negative number`); return round2(n); }
function requirePositive(v, f) { const n = Number(v); if (!Number.isFinite(n) || n <= 0) throw new RangeError(`${f} must be a positive number`); return n; }

export function createSupplier(input = {}) {
  return {
    id: makeId('supplier', input.id), businessId: input.businessId || null,
    name: requireText(input.name, 'name'), source: String(input.source || '').trim(), // e.g. marketplace/platform the owner found them on
    country: String(input.country || '').trim(), contact: String(input.contact || '').trim(),
    website: String(input.website || '').trim(), verifiedBusiness: Boolean(input.verifiedBusiness),
    notes: String(input.notes || ''), createdAt: nowIso(input.createdAt),
  };
}
export function createQuote(input = {}) {
  return {
    id: makeId('quote', input.id), supplierId: requireText(input.supplierId, 'supplierId'),
    product: requireText(input.product, 'product'),
    unitPrice: requireNonNegative(input.unitPrice, 'unitPrice'),
    currency: input.currency || 'KES',
    moq: requirePositive(input.moq ?? 1, 'moq'),
    shippingCost: requireNonNegative(input.shippingCost ?? 0, 'shippingCost'),
    shippingDays: input.shippingDays === undefined ? null : requireNonNegative(input.shippingDays, 'shippingDays'),
    source: String(input.source || '').trim(), quotedAt: nowIso(input.quotedAt),
  };
}
// Landed cost per unit from recorded figures only.
export function landedCost({ unitPrice, quantity, shippingCost = 0, duty = 0, fees = 0, currency = 'KES' } = {}) {
  const qty = requirePositive(quantity, 'quantity');
  const goods = round2(requireNonNegative(unitPrice, 'unitPrice') * qty);
  const extras = round2(requireNonNegative(shippingCost, 'shippingCost') + requireNonNegative(duty, 'duty') + requireNonNegative(fees, 'fees'));
  const total = round2(goods + extras);
  return { currency, quantity: qty, goodsCost: goods, extras, totalLandedCost: total, landedUnitCost: round2(total / qty) };
}
export function margin({ sellingPrice, landedUnitCost } = {}) {
  const price = requirePositive(sellingPrice, 'sellingPrice');
  const cost = requireNonNegative(landedUnitCost, 'landedUnitCost');
  const profitPerUnit = round2(price - cost);
  return { sellingPrice: round2(price), landedUnitCost: cost, profitPerUnit, marginPct: round2((profitPerUnit / price) * 100), markupPct: cost ? round2((profitPerUnit / cost) * 100) : null };
}
// Compare supplier quotes for one product at a target quantity. Quotes below
// MOQ for that quantity are flagged, not silently ranked first.
export function compareSuppliers(quotes, { quantity, suppliers = [] } = {}) {
  const qty = requirePositive(quantity, 'quantity');
  const nameOf = (id) => suppliers.find((s) => s.id === id)?.name || id;
  return (quotes || []).map((q) => {
    const landed = landedCost({ unitPrice: q.unitPrice, quantity: qty, shippingCost: q.shippingCost, currency: q.currency });
    return {
      quoteId: q.id, supplierId: q.supplierId, supplierName: nameOf(q.supplierId), product: q.product,
      source: q.source, unitPrice: q.unitPrice, moq: q.moq, meetsMoq: qty >= q.moq,
      shippingCost: q.shippingCost, shippingDays: q.shippingDays, currency: q.currency,
      landedUnitCost: landed.landedUnitCost, totalLandedCost: landed.totalLandedCost,
    };
  }).sort((a, b) => (a.meetsMoq === b.meetsMoq ? a.landedUnitCost - b.landedUnitCost : a.meetsMoq ? -1 : 1));
}

export const SAMPLE_STATUSES = ['Requested', 'Paid', 'Shipped', 'Received', 'Approved', 'Rejected'];
export function createSampleOrder(input = {}) {
  return {
    id: makeId('sample', input.id), supplierId: requireText(input.supplierId, 'supplierId'),
    product: requireText(input.product, 'product'), quantity: requirePositive(input.quantity ?? 1, 'quantity'),
    cost: requireNonNegative(input.cost ?? 0, 'cost'), currency: input.currency || 'KES',
    status: 'Requested', qualityNotes: '', createdAt: nowIso(input.createdAt),
  };
}
export function transitionSample(sample, status, { approval = null, qualityNotes, at } = {}) {
  const allowed = { Requested: ['Paid', 'Rejected'], Paid: ['Shipped'], Shipped: ['Received'], Received: ['Approved', 'Rejected'], Approved: [], Rejected: [] };
  if (!(allowed[sample.status] || []).includes(status)) throw new RangeError(`Sample cannot move ${sample.status} -> ${status}`);
  if (status === 'Paid' && sample.cost > 0 && (!approval || approval.status !== 'Approved')) {
    throw new RangeError('Paying for a sample needs an Approved approval record');
  }
  return { ...sample, status, qualityNotes: qualityNotes ?? sample.qualityNotes, updatedAt: nowIso(at) };
}

export function logCommunication(input = {}) {
  return {
    id: makeId('comm', input.id), supplierId: requireText(input.supplierId, 'supplierId'),
    channel: String(input.channel || 'Other'), direction: input.direction === 'in' ? 'in' : 'out',
    summary: requireText(input.summary, 'summary'), at: nowIso(input.at),
  };
}

// Fraud/scam checklist before supplier payment (approved addition).
export const FRAUD_CHECKS = [
  'businessIdentityVerified', 'contactDetailsConsistent', 'pricePlausibleVsMarket',
  'paymentToBusinessAccount', 'writtenQuoteOrInvoice', 'sampleOrReferencesChecked',
  'noPressureToPayImmediately', 'platformOrEscrowProtectionChecked',
];
export function evaluateFraudChecks(checks = {}) {
  const failed = FRAUD_CHECKS.filter((k) => checks[k] !== true);
  const hardFlags = [];
  if (checks.paymentToBusinessAccount !== true) hardFlags.push('Payment not going to a verified business account');
  if (checks.businessIdentityVerified !== true) hardFlags.push('Supplier business identity not verified');
  if (checks.noPressureToPayImmediately !== true) hardFlags.push('Pressure to pay immediately');
  return {
    passed: failed.length === 0, failedChecks: failed, hardFlags,
    decision: failed.length === 0 ? 'pass' : hardFlags.length ? 'block' : 'review',
    note: 'Checklist records owner verification only; it cannot guarantee a supplier is genuine.',
  };
}

export const PO_STATUSES = ['Draft', 'Pending Approval', 'Approved', 'Placed', 'Shipped', 'Received', 'Cancelled'];
export function createPurchaseOrder(input = {}) {
  if (!Array.isArray(input.items) || !input.items.length) throw new TypeError('Purchase order needs at least one item');
  const items = input.items.map((i) => {
    const quantity = requirePositive(i.quantity, 'quantity');
    const unitPrice = requireNonNegative(i.unitPrice, 'unitPrice');
    return { product: requireText(i.product, 'product'), quantity, unitPrice, total: round2(quantity * unitPrice) };
  });
  const goods = round2(items.reduce((s, i) => s + i.total, 0));
  const shippingCost = requireNonNegative(input.shippingCost ?? 0, 'shippingCost');
  return {
    id: makeId('po', input.id), businessId: input.businessId || null,
    supplierId: requireText(input.supplierId, 'supplierId'), items, currency: input.currency || 'KES',
    goodsCost: goods, shippingCost, total: round2(goods + shippingCost),
    status: 'Draft', createdAt: nowIso(input.createdAt),
  };
}
// Approval gate before order/spend: Approved approval + fraud decision 'pass'.
export function orderGate(po, { approval = null, fraud = null } = {}) {
  const reasons = [];
  if (!approval || approval.status !== 'Approved') reasons.push('No Approved approval record — owner must approve this spend');
  if (!fraud) reasons.push('Fraud checklist not completed');
  else if (fraud.decision !== 'pass') reasons.push(`Fraud checklist decision is '${fraud.decision}' (${[...(fraud.hardFlags || []), ...(fraud.failedChecks || [])].join('; ')})`);
  if (!(po.total > 0)) reasons.push('Purchase order total is zero');
  return { allowed: reasons.length === 0, reasons };
}
export function transitionPurchaseOrder(po, status, { approval = null, fraud = null, at } = {}) {
  const allowed = { Draft: ['Pending Approval', 'Cancelled'], 'Pending Approval': ['Approved', 'Draft', 'Cancelled'], Approved: ['Placed', 'Cancelled'], Placed: ['Shipped', 'Cancelled'], Shipped: ['Received'], Received: [], Cancelled: [] };
  if (!(allowed[po.status] || []).includes(status)) throw new RangeError(`Purchase order cannot move ${po.status} -> ${status}`);
  if (status === 'Approved' && (!approval || approval.status !== 'Approved')) throw new RangeError('Approving a purchase order needs an Approved approval record');
  if (status === 'Placed') {
    const gate = orderGate(po, { approval, fraud });
    if (!gate.allowed) throw new RangeError(`Cannot place order: ${gate.reasons.join('; ')}`);
  }
  return { ...po, status, updatedAt: nowIso(at) };
}

// Inventory / stock.
export function createInventoryItem(input = {}) {
  return {
    id: makeId('stock', input.id), businessId: input.businessId || null,
    product: requireText(input.product, 'product'), sku: String(input.sku || '').trim(),
    quantityOnHand: requireNonNegative(input.quantityOnHand ?? 0, 'quantityOnHand'),
    reorderLevel: requireNonNegative(input.reorderLevel ?? 0, 'reorderLevel'),
    landedUnitCost: input.landedUnitCost === undefined ? null : requireNonNegative(input.landedUnitCost, 'landedUnitCost'),
    currency: input.currency || 'KES', createdAt: nowIso(input.createdAt),
  };
}
export function adjustStock(item, delta, { reason = '', at } = {}) {
  const change = Number(delta);
  if (!Number.isFinite(change) || change === 0) throw new RangeError('Stock delta must be a non-zero number');
  const quantityOnHand = item.quantityOnHand + change;
  if (quantityOnHand < 0) throw new RangeError(`Stock cannot go negative (${item.quantityOnHand} + ${change})`);
  return { item: { ...item, quantityOnHand, updatedAt: nowIso(at) }, movement: { id: makeId('move'), itemId: item.id, delta: change, reason, balanceAfter: quantityOnHand, at: nowIso(at) } };
}
export function lowStock(items) {
  return (items || []).filter((i) => i.quantityOnHand <= i.reorderLevel)
    .map((i) => ({ itemId: i.id, product: i.product, quantityOnHand: i.quantityOnHand, reorderLevel: i.reorderLevel, outOfStock: i.quantityOnHand === 0 }));
}
export function inventoryValue(items) {
  const valued = (items || []).filter((i) => i.landedUnitCost !== null && i.landedUnitCost !== undefined);
  return {
    currency: valued[0]?.currency || 'KES',
    totalValue: round2(valued.reduce((s, i) => s + i.quantityOnHand * i.landedUnitCost, 0)),
    valuedItems: valued.length, unvaluedItems: (items || []).length - valued.length, // no cost recorded = not valued, never guessed
  };
}

// Fulfillment / shipping tracking records. No carrier API: status is what the
// owner/courier reported, recorded manually.
export const SHIPMENT_STATUSES = ['Preparing', 'Dispatched', 'In Transit', 'Out for Delivery', 'Delivered', 'Failed', 'Returned'];
export function createShipment(input = {}) {
  return {
    id: makeId('shipment', input.id), businessId: input.businessId || null,
    orderId: input.orderId || null, purchaseOrderId: input.purchaseOrderId || null,
    carrier: String(input.carrier || '').trim(), trackingNumber: String(input.trackingNumber || '').trim(),
    status: 'Preparing', history: [{ at: nowIso(input.createdAt), status: 'Preparing' }],
    createdAt: nowIso(input.createdAt),
  };
}
export function transitionShipment(shipment, status, { at, note } = {}) {
  const allowed = { Preparing: ['Dispatched', 'Failed'], Dispatched: ['In Transit', 'Failed'], 'In Transit': ['Out for Delivery', 'Delivered', 'Failed'], 'Out for Delivery': ['Delivered', 'Failed'], Delivered: ['Returned'], Failed: ['Preparing', 'Returned'], Returned: [] };
  if (!(allowed[shipment.status] || []).includes(status)) throw new RangeError(`Shipment cannot move ${shipment.status} -> ${status}`);
  const when = nowIso(at);
  return { ...shipment, status, history: [...(shipment.history || []), { at: when, status, note: note || '' }], updatedAt: when };
}
