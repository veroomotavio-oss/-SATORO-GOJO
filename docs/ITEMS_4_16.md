# SATORO GOJO items 4-16 (prep, NOT DONE)

Item 1 done: live /health cloudConfigured=true (2026-12-24).
Item 2 SQL done by owner ("ready"). Item 3: owner said yes deploy;
Render manual deploy is owner's step. Live /health at check still showed
pre-PR commit 5f17285, cloudConfigured=true, no approvalSigningConfigured
flag yet — redeploy not yet landed/verified. After deploy, /health must show
new commit + approvalSigningConfigured=true.

| # | Item | Owner step | Evidence to mark done |
|---|---|---|---|
| 4 | Live login | Sign up + log in deployed app | session persists |
| 5 | Live AI | One real prompt logged in | real reply |
| 6 | Two-device sync | Edit phone, check browser | same workspace |
| 7 | Worker deploy | Approve host/deploy | heartbeat + job done |
| 8 | Meta official | Meta app + permissions | verified record |
| 9 | WhatsApp API | Business number/provider (paid later) | verified record |
| 10 | Payment account | M-Pesa/gateway + secret in host env | verified record |
| 11 | Expo/EAS token | Token in EAS secrets, never chat | build queue accepts |
| 12 | APK build | Approve EAS build | APK downloads |
| 13 | TECNO test | Install + test on SPARK 10 | owner confirms |
| 14 | Provider alignment | Fix openai vs gemini-3.8-flash mismatch in Render env | /health match |
| 15 | Brave decision | Approve pricing/quota or decline | key in env or hypothesis-only |
| 16 | Merge PR #25 | Explicit merge yes (deploy yes != merge yes) | CI green + merge yes |

Guards in src/items-4-16.mjs + tests. No merge/deploy/spend/secrets done here.
Status: NOT DONE until every gate verified true.
