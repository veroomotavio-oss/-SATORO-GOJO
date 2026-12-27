# Owner hard steps — do together, fast ones first

Status NOT DONE until each has live evidence. Never send secrets in chat;
paste values only in Render/Supabase/GitHub Secrets fields.

1. Deploy latest main: Render -> satoro-gojo-web -> Manual Deploy; same for satoro-gojo-backend. Then open https://satoro-gojo-web.onrender.com and confirm login still works. Backend /health should list workerDraftJobTypes, workerCeoJobTypes, workerLaunchJobTypes and researchMode free_fallback. Then queue one daily_briefing and one ceo_cycle job (docs/BATCH_C_CEO_LOOP.md), confirm child jobs (incl. launch_draft demo artifact, docs/BATCH_D_CREATION.md) in GET /api/jobs.
2. Supabase redirect: Supabase project -> Authentication -> URL Configuration -> Site URL = https://satoro-gojo-web.onrender.com (replace localhost:3000). Save.
3. Payment details: Render -> satoro-gojo-backend -> Environment -> add MPESA_TILL_NUMBER or MPESA_PAYBILL_NUMBER, PAYPAL_ME_LINK, BANK_NAME, BANK_ACCOUNT_NUMBER, GOOGLE_PAY_MERCHANT_NAME=SATORO GOJO. Save + manual deploy.
4. Test payment: one small real payment by a manual route, check proof against the real statement/message, only then mark paid.
5. Brave later, after first client money (card required even for free credit; owner has none yet). Until then free GDELT/Wikimedia fallback runs automatically, no card/key — see docs/FREE_SEARCH_FALLBACK.md. When ready: Render Environment BRAVE_API_KEY, never in chat.
6. APK: GitHub repo -> Actions -> Build SATORO GOJO Android APK -> Run workflow (EXPO_TOKEN secret already added). Batch builds: Expo free queue is slow.
7. TECNO KI5q test: install APK, login, swipe sections, create project/task, AI chat reply, voice check, sync with web. Report pass/fail per item.
8. Meta 8 + WhatsApp 9: skipped. Reopen only on owner say-so, personal Facebook developer registration first, confirm every link before sending.
9. Later spend, after first client money: domain/hosting/email, Google Pay processor, legal/tax review, real phone-call service.
