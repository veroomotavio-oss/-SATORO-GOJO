# Hard batches + owner dashboard steps
Status NOT DONE. Code: src/hard-batches.mjs (approval execution runner,
worker job registry, payment reconciliation, publish gate, integration
health names-only, CEO cycle). Tests 9/9 local.
Owner steps (numbered, do together):
1. Render deploy web + backend latest main, open web, login check.
2. Supabase Authentication URL Configuration Site URL = https://satoro-gojo-web.onrender.com, save.
3. Render backend Environment payment names: MPESA_TILL_NUMBER or MPESA_PAYBILL_NUMBER, PAYPAL_ME_LINK, BANK_NAME, BANK_ACCOUNT_NUMBER, GOOGLE_PAY_MERCHANT_NAME. Save, deploy.
4. One small test payment, verify proof vs statement, then mark paid.
5. Brave: decide key or stay hypothesis-only; if key add BRAVE_API_KEY in Render only.
6. GitHub Actions Build SATORO GOJO Android APK Run workflow.
7. TECNO KI5q install + test login/swipe/project/AI/voice/sync, report pass/fail.
8. Send requirements 34-45.
9. Meta/WhatsApp skipped unless owner reopens.
