import test from 'node:test';
import assert from 'node:assert/strict';
import * as sc from './supply-chain.mjs';

const allPass = Object.fromEntries(sc.FRAUD_CHECKS.map((k) => [k, true]));
test('supplier compare: landed cost ranking, MOQ flagged', () => {
  const suppliers = [sc.createSupplier({ id: 's1', name: 'Alpha', source: 'Marketplace' }), sc.createSupplier({ id: 's2', name: 'Beta' })];
  const quotes = [
    sc.createQuote({ id: 'q1', supplierId: 's1', product: 'Case', unitPrice: 100, moq: 50, shippingCost: 1000, shippingDays: 14 }),
    sc.createQuote({ id: 'q2', supplierId: 's2', product: 'Case', unitPrice: 80, moq: 500, shippingCost: 500 }),
  ];
  const ranked = sc.compareSuppliers(quotes, { quantity: 100, suppliers });
  assert.equal(ranked[0].supplierName, 'Alpha'); // Beta cheaper but below MOQ at qty 100
  assert.equal(ranked[0].landedUnitCost, 110); assert.equal(ranked[1].meetsMoq, false);
});
test('landed cost + margin arithmetic', () => {
  const l = sc.landedCost({ unitPrice: 100, quantity: 100, shippingCost: 1000, duty: 500, fees: 500 });
  assert.equal(l.totalLandedCost, 12000); assert.equal(l.landedUnitCost, 120);
  const m = sc.margin({ sellingPrice: 300, landedUnitCost: 120 });
  assert.equal(m.profitPerUnit, 180); assert.equal(m.marginPct, 60); assert.equal(m.markupPct, 150);
});
test('fraud checklist decisions', () => {
  assert.equal(sc.evaluateFraudChecks(allPass).decision, 'pass');
  assert.equal(sc.evaluateFraudChecks({}).decision, 'block');
  const review = sc.evaluateFraudChecks({ ...allPass, sampleOrReferencesChecked: false });
  assert.equal(review.decision, 'review'); assert.deepEqual(review.failedChecks, ['sampleOrReferencesChecked']);
});
test('PO gate: approval + fraud pass required before Placed; sample pay gate', () => {
  let po = sc.createPurchaseOrder({ id: 'po1', supplierId: 's1', items: [{ product: 'Case', quantity: 100, unitPrice: 100 }], shippingCost: 1000 });
  assert.equal(po.total, 11000);
  po = sc.transitionPurchaseOrder(po, 'Pending Approval');
  assert.throws(() => sc.transitionPurchaseOrder(po, 'Approved'), /Approved approval/);
  po = sc.transitionPurchaseOrder(po, 'Approved', { approval: { status: 'Approved' } });
  assert.throws(() => sc.transitionPurchaseOrder(po, 'Placed', { approval: { status: 'Approved' } }), /Fraud checklist/);
  assert.throws(() => sc.transitionPurchaseOrder(po, 'Placed', { approval: { status: 'Approved' }, fraud: sc.evaluateFraudChecks({}) }), /Cannot place/);
  po = sc.transitionPurchaseOrder(po, 'Placed', { approval: { status: 'Approved' }, fraud: sc.evaluateFraudChecks(allPass) });
  assert.equal(sc.transitionPurchaseOrder(sc.transitionPurchaseOrder(po, 'Shipped'), 'Received').status, 'Received');
  const sample = sc.createSampleOrder({ supplierId: 's1', product: 'Case', cost: 500 });
  assert.throws(() => sc.transitionSample(sample, 'Paid'), /Approved approval/);
  assert.equal(sc.logCommunication({ supplierId: 's1', summary: 'Asked MOQ' }).direction, 'out');
});
test('inventory: adjust, no negative, low stock, value only where cost recorded', () => {
  const item = sc.createInventoryItem({ id: 'i1', product: 'Case', quantityOnHand: 10, reorderLevel: 5, landedUnitCost: 120 });
  const { item: after, movement } = sc.adjustStock(item, -6, { reason: 'sale' });
  assert.equal(after.quantityOnHand, 4); assert.equal(movement.balanceAfter, 4);
  assert.throws(() => sc.adjustStock(after, -5), /negative/);
  assert.equal(sc.lowStock([after])[0].product, 'Case');
  const v = sc.inventoryValue([after, sc.createInventoryItem({ product: 'Unknown cost', quantityOnHand: 3 })]);
  assert.equal(v.totalValue, 480); assert.equal(v.unvaluedItems, 1);
});
test('shipment tracking lifecycle', () => {
  let sh = sc.createShipment({ orderId: 'o1', carrier: 'Courier', trackingNumber: 'TRK1' });
  assert.throws(() => sc.transitionShipment(sh, 'Delivered'), /cannot move/);
  for (const s of ['Dispatched', 'In Transit', 'Out for Delivery', 'Delivered']) sh = sc.transitionShipment(sh, s);
  assert.equal(sh.status, 'Delivered'); assert.equal(sh.history.length, 5);
});
