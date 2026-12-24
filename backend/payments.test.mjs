import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paymentConfigStatus, googlePayRequest, mpesaManualInstructions, paymentProofRecord, verifyPayment } from './payments.mjs';

test('config status names only, nothing ready without env', () => {
  const s = paymentConfigStatus({});
  assert.equal(s.googlePayTestReady, true);
  assert.equal(s.googlePayProductionReady, false);
  assert.equal(s.mpesaManualReady, false);
  assert.ok(!JSON.stringify(s).includes('secret'));
});

test('google pay defaults to TEST, charges nothing', () => {
  const r = googlePayRequest({ total: 7500 });
  assert.equal(r.environment, 'TEST');
  assert.equal(r.transactionInfo.totalPrice, '7500.00');
  assert.equal(r.transactionInfo.currencyCode, 'KES');
  assert.ok(!('merchantId' in r.merchantInfo));
});

test('google pay production throws naming missing env only', () => {
  assert.throws(
    () => googlePayRequest({ total: 100 }, { GOOGLE_PAY_ENVIRONMENT: 'PRODUCTION' }),
    /GOOGLE_PAY_MERCHANT_ID/,
  );
});

test('mpesa manual needs till/paybill env', () => {
  assert.throws(() => mpesaManualInstructions({ total: 100, reference: 'INV1' }, {}), /MPESA_TILL_NUMBER/);
  const m = mpesaManualInstructions({ total: 3750, reference: 'INV1' }, { MPESA_TILL_NUMBER: '123456' });
  assert.match(m.instructions.join(' '), /Till 123456/);
  assert.equal(m.amountKes, '3750.00');
});

test('proof record stays unverified until owner verifies', () => {
  const r = paymentProofRecord({ method: 'mpesa_manual', total: 3750, reference: 'INV1', proofCode: 'qk12ab34cd' });
  assert.equal(r.status, 'unverified');
  assert.equal(r.proofCode, 'QK12AB34CD');
  const v = verifyPayment(r, 'owner-1');
  assert.equal(v.status, 'paid_verified');
  assert.throws(() => paymentProofRecord({ method: 'mpesa_manual', total: 1, reference: 'X', proofCode: 'bad' }), /10 letters/);
});

import { extraPaymentStatus, paypalMeLink, bankTransferInstructions } from './payments.mjs';

test('paypal.me link built only from owner env', () => {
  assert.throws(() => paypalMeLink({ total: 100 }, {}), /PAYPAL_ME_LINK/);
  const p = paypalMeLink({ total: 7500 }, { PAYPAL_ME_LINK: 'https://paypal.me/satoro' });
  assert.equal(p.url, 'https://paypal.me/satoro/7500.00KES');
  assert.equal(extraPaymentStatus({}).cashReady, true);
});

test('bank instructions need owner env', () => {
  assert.throws(() => bankTransferInstructions({ total: 100, reference: 'INV1' }, {}), /BANK_NAME/);
  const b = bankTransferInstructions({ total: 100, reference: 'INV1' }, { BANK_NAME: 'Equity', BANK_ACCOUNT_NUMBER: '123' });
  assert.match(b.instructions.join(' '), /Equity/);
});
