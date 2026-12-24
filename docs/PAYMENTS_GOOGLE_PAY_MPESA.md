# Item 10 — Payments: Google Pay, M-Pesa manual, PayPal, bank, cash (free route)

Honest limits first:

1. Google Pay is a wallet button, not a bank/merchant account. Real card
   money needs a processor behind it (Stripe/PayPal/etc.) with owner signup
   and verification. Until then SATORO builds TEST-mode requests only —
   the sheet shows, nothing is charged.
2. M-Pesa here is manual: customer pays your Till/Paybill, sends the
   confirmation code, you match it on your statement. No Daraja API, no fees
   to SATORO, no account created by SATORO.
3. PayPal is your PayPal.Me link; PayPal fees apply on receiving.
4. Bank transfer and cash are record-only.
5. Nothing is ever marked paid automatically. Every record starts
   `unverified`; only the owner verifies against a real statement/receipt.

## Owner steps (numbered)

1. Say merge yes for this PR.
2. Render → satoro-gojo-backend → Environment → add the names you have:
   `MPESA_TILL_NUMBER` or `MPESA_PAYBILL_NUMBER`, `MPESA_ACCOUNT_NAME`,
   `PAYPAL_ME_LINK` (https://paypal.me/yourname), `BANK_NAME`,
   `BANK_ACCOUNT_NAME`, `BANK_ACCOUNT_NUMBER`,
   `GOOGLE_PAY_MERCHANT_NAME` = Orvanta.
3. Leave `GOOGLE_PAY_ENVIRONMENT` unset or `TEST` until a processor exists.
4. Save, Manual Deploy, tell Satoro done.
5. Test: one small manual payment to yourself, send proof code, verify in
   app. That evidence = item 10 manual route done.

## Later, only after first client money

1. Processor signup (Stripe/PayPal business) → gateway name + merchant id.
2. Google Pay merchant registration → merchant id.
3. Set `GOOGLE_PAY_GATEWAY`, `GOOGLE_PAY_GATEWAY_MERCHANT_ID`,
   `GOOGLE_PAY_MERCHANT_ID`, `GOOGLE_PAY_ENVIRONMENT=PRODUCTION`.
4. M-Pesa Daraja API if volume justifies it.
