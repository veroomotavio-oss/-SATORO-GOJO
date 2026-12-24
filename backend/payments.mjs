// Item 10 — payments (free route): Google Pay + manual M-Pesa.
// Honest limits: Google Pay is a wallet button, not a merchant account —
// taking card money still needs a payment processor (Stripe/PayPal/etc.)
// behind it, which needs owner signup + business verification. Until then
// this module only builds a TEST-mode Google Pay request (no charge) and
// manual M-Pesa instructions + proof/reconciliation records. Nothing here
// moves money, holds funds, or claims a payment succeeded without an
// owner-verified proof code. Secrets come from backend env, names only.

export const PAYMENT_ENV = Object.freeze({
  googlePayMerchantId: 'GOOGLE_PAY_MERCHANT_ID',
  googlePayMerchantName: 'GOOGLE_PAY_MERCHANT_NAME',
  googlePayGateway: 'GOOGLE_PAY_GATEWAY', // processor gateway name, e.g. stripe
  googlePayGatewayMerchantId: 'GOOGLE_PAY_GATEWAY_MERCHANT_ID',
  googlePayEnvironment: 'GOOGLE_PAY_ENVIRONMENT', // TEST | PRODUCTION
  mpesaTill: 'MPESA_TILL_NUMBER',
  mpesaPaybill: 'MPESA_PAYBILL_NUMBER',
  mpesaAccountName: 'MPESA_ACCOUNT_NAME',
});

const present = (env, name) => typeof env?.[name] === 'string' && env[name].trim().length > 0;

/** Names-only config status. Values are never included. */
export function paymentConfigStatus(env = {}) {
  const vars = Object.fromEntries(Object.values(PAYMENT_ENV).map((n) => [n, present(env, n)]));
  return {
    vars,
    googlePayTestReady: true, // TEST requests need no merchant account
    googlePayProductionReady:
      vars[PAYMENT_ENV.googlePayMerchantId] &&
      vars[PAYMENT_ENV.googlePayGateway] &&
      vars[PAYMENT_ENV.googlePayGatewayMerchantId] &&
      env[PAYMENT_ENV.googlePayEnvironment] === 'PRODUCTION',
    mpesaManualReady: vars[PAYMENT_ENV.mpesaTill] || vars[PAYMENT_ENV.mpesaPaybill],
  };
}

function amount(value, currency) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new Error('amount must be a positive number');
  if (!/^[A-Z]{3}$/.test(currency ?? '')) throw new Error('currency must be a 3-letter code like KES');
  return n.toFixed(2);
}

/**
 * Google Pay PaymentDataRequest (web/Android wallet sheet).
 * Defaults to TEST: shows the sheet, charges nothing. PRODUCTION requires
 * merchant id + processor gateway env, else it throws naming missing vars.
 */
export function googlePayRequest({ total, currency = 'KES', countryCode = 'KE' } = {}, env = {}) {
  const environment = env[PAYMENT_ENV.googlePayEnvironment] === 'PRODUCTION' ? 'PRODUCTION' : 'TEST';
  if (environment === 'PRODUCTION') {
    const missing = [PAYMENT_ENV.googlePayMerchantId, PAYMENT_ENV.googlePayGateway, PAYMENT_ENV.googlePayGatewayMerchantId]
      .filter((n) => !present(env, n));
    if (missing.length) throw new Error(`Google Pay production not connected: missing env ${missing.join(', ')} (see docs/PAYMENTS_GOOGLE_PAY_MPESA.md)`);
  }
  return {
    environment,
    apiVersion: 2,
    apiVersionMinor: 0,
    merchantInfo: {
      merchantName: env[PAYMENT_ENV.googlePayMerchantName]?.trim() || 'SATORO GOJO',
      ...(environment === 'PRODUCTION' ? { merchantId: env[PAYMENT_ENV.googlePayMerchantId].trim() } : {}),
    },
    allowedPaymentMethods: [{
      type: 'CARD',
      parameters: {
        allowedAuthMethods: ['PAN_ONLY', 'CRYPTOGRAM_3DS'],
        allowedCardNetworks: ['VISA', 'MASTERCARD'],
      },
      tokenizationSpecification: {
        type: 'PAYMENT_GATEWAY',
        parameters: {
          gateway: env[PAYMENT_ENV.googlePayGateway]?.trim() || 'example',
          gatewayMerchantId: env[PAYMENT_ENV.googlePayGatewayMerchantId]?.trim() || 'exampleMerchantId',
        },
      },
    }],
    transactionInfo: {
      totalPriceStatus: 'FINAL',
      totalPrice: amount(total, currency),
      currencyCode: currency,
      countryCode,
    },
  };
}

/** Manual M-Pesa pay instructions from owner env. No API, no charge. */
export function mpesaManualInstructions({ total, reference } = {}, env = {}) {
  const till = env[PAYMENT_ENV.mpesaTill]?.trim();
  const paybill = env[PAYMENT_ENV.mpesaPaybill]?.trim();
  if (!till && !paybill) {
    throw new Error(`M-Pesa manual not connected: missing env ${PAYMENT_ENV.mpesaTill} or ${PAYMENT_ENV.mpesaPaybill} (see docs/PAYMENTS_GOOGLE_PAY_MPESA.md)`);
  }
  if (!reference || typeof reference !== 'string') throw new Error('reference is required');
  const lines = till
    ? [`Lipa na M-Pesa > Buy Goods and Services > Till ${till}`]
    : [`Lipa na M-Pesa > Pay Bill > Business ${paybill} > Account ${reference}`];
  lines.push(`Amount KES ${amount(total, 'KES')}`, `Use reference: ${reference}`, 'Send the M-Pesa confirmation code as proof.');
  return { method: 'mpesa_manual', amountKes: amount(total, 'KES'), reference, instructions: lines };
}

const PROOF_RE = /^[A-Z0-9]{10}$/; // M-Pesa confirmation codes are 10 chars

/**
 * Record a customer-claimed payment. Status stays 'unverified' until the
 * owner matches the proof code against their M-Pesa statement — this
 * function never marks money received by itself.
 */
export function paymentProofRecord({ method, total, currency = 'KES', reference, proofCode } = {}) {
  if (!['mpesa_manual', 'google_pay'].includes(method)) throw new Error('method must be mpesa_manual or google_pay');
  if (!reference) throw new Error('reference is required');
  const code = typeof proofCode === 'string' ? proofCode.trim().toUpperCase() : '';
  if (method === 'mpesa_manual' && !PROOF_RE.test(code)) throw new Error('M-Pesa proof code must be 10 letters/numbers');
  return {
    method,
    amount: amount(total, currency),
    currency,
    reference,
    proofCode: code || null,
    status: 'unverified',
    verifiedBy: null,
    note: 'Owner must match proof against M-Pesa/processor statement before marking paid.',
  };
}

/** Owner-only verification step: explicit, attributed, never automatic. */
export function verifyPayment(record, ownerId) {
  if (!record || record.status !== 'unverified') throw new Error('only an unverified record can be verified');
  if (!ownerId) throw new Error('ownerId is required');
  return { ...record, status: 'paid_verified', verifiedBy: ownerId };
}

// --- Extra manual means (no account created by SATORO, owner env only) ---
// PayPal: owner PayPal.Me link (free to create, fees on receive).
// Bank: manual transfer instructions. Cash: record only.
export const EXTRA_PAYMENT_ENV = Object.freeze({
  paypalMe: 'PAYPAL_ME_LINK', // e.g. https://paypal.me/name
  bankName: 'BANK_NAME',
  bankAccountName: 'BANK_ACCOUNT_NAME',
  bankAccountNumber: 'BANK_ACCOUNT_NUMBER',
});

export function extraPaymentStatus(env = {}) {
  const vars = Object.fromEntries(Object.values(EXTRA_PAYMENT_ENV).map((n) => [n, present(env, n)]));
  return {
    vars,
    paypalReady: vars[EXTRA_PAYMENT_ENV.paypalMe],
    bankReady: vars[EXTRA_PAYMENT_ENV.bankName] && vars[EXTRA_PAYMENT_ENV.bankAccountNumber],
    cashReady: true,
  };
}

export function paypalMeLink({ total, currency = 'KES' } = {}, env = {}) {
  const base = env[EXTRA_PAYMENT_ENV.paypalMe]?.trim();
  if (!base) throw new Error(`PayPal not connected: missing env ${EXTRA_PAYMENT_ENV.paypalMe} (see docs/PAYMENTS_GOOGLE_PAY_MPESA.md)`);
  if (!/^https:\/\/paypal\.me\/[A-Za-z0-9._-]+$/.test(base)) throw new Error('PAYPAL_ME_LINK must look like https://paypal.me/yourname');
  return { method: 'paypal', url: `${base}/${amount(total, currency)}${currency}`, note: 'Customer pays on PayPal; owner verifies receipt before marking paid.' };
}

export function bankTransferInstructions({ total, reference } = {}, env = {}) {
  const missing = [EXTRA_PAYMENT_ENV.bankName, EXTRA_PAYMENT_ENV.bankAccountNumber].filter((n) => !present(env, n));
  if (missing.length) throw new Error(`Bank transfer not connected: missing env ${missing.join(', ')}`);
  if (!reference) throw new Error('reference is required');
  return {
    method: 'bank_transfer',
    amountKes: amount(total, 'KES'),
    reference,
    instructions: [
      `Bank: ${env[EXTRA_PAYMENT_ENV.bankName].trim()}`,
      `Account name: ${env[EXTRA_PAYMENT_ENV.bankAccountName]?.trim() || '(ask owner)'}`,
      `Account number: ${env[EXTRA_PAYMENT_ENV.bankAccountNumber].trim()}`,
      `Amount KES ${amount(total, 'KES')} — reference: ${reference}`,
      'Send transfer receipt as proof.',
    ],
  };
}
