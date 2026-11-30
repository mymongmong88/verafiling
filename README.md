# VERAFILING

Existing bilingual website operated by My Mongmong LLC. This repository is the deployment source.

## Deployment

Cloudflare Pages project `verafiling`, production branch `main`, framework None, no build command, output directory `.`. HTML, `assets/`, `en/`, and `ko/` are at the repository root. No `dist/` or `build.py` step is used here.

- Website: https://verafiling.com
- Pages: https://verafiling.pages.dev
- `functions/api/inquiry.js`: Pages server endpoint, deployed via Git integration.
- `backend/Code.gs`: source for the EXISTING bound Apps Script project.
- `tests/`: Node tests, no dependencies.

## Inquiry flow

Browser → `/api/inquiry` → existing Apps Script web app → existing private Google Sheet.

Success requires `ok: true`, `stored: true`, and matching request ID. A timeout is unconfirmed, never success. Retrying unchanged details reuses the ID. The script stores the ID and fingerprint in the same row write and checks duplicates under a script lock.

The original 12 sheet columns remain. Hidden M–O columns hold Request ID, Payload Fingerprint, and Notification Status. The script validates headers before writing. Status defaults to `New`; user text is protected from formula execution.

Notifications to `admin.verafiling@gmail.com` contain only a reference and private sheet link. Mail failure does not lose a stored lead: hidden column O remains `Pending`. Run `retryPendingNotifications` to retry pending alerts; check the mailbox before retrying an uncertain send.

## Private configuration

Cloudflare Pages → Settings → Variables and Secrets: set encrypted Production secrets:

- `GOOGLE_SCRIPT_URL`: existing Apps Script deployed `/exec` URL.
- `WEBHOOK_SECRET`: same value as the existing Apps Script Script Property.

Never commit these values or expose them in frontend code, query parameters, or logs. Do not copy production secrets to previews without intentionally enabling that environment. The endpoint accepts only the named production origins. Redeploy Pages after changing secrets.

Save `backend/Code.gs` into the EXISTING script, run `authorizeLeadCapture` once and approve Sheets/email permissions, then update the EXISTING deployment to a new version, preserving its URL. Execute as owner, access Anyone, with token verification in `doPost`. Do not create duplicate spreadsheets or deployments.

Google ContentService redirects are followed only to `script.googleusercontent.com` using GET without forwarding the token. Login HTML, other redirects, oversized responses, errors, and unconfirmed saves fail closed. Customer values and secrets are not logged.

Spam controls: signed short-lived challenge, minimum completion interval, honeypot, origin/JSON checks, server validation, persistent script-locked hourly limits (5 per keyed IP hash, 3 per keyed email hash), and 100 new leads/day. These baseline controls are not a CAPTCHA; distributed abuse can still consume Apps Script execution quota. Duplicates do not consume another lead allowance.

## Verification

Run `node --test tests/*.test.mjs`. Static preview: `python3 -m http.server 8766` (does not execute Functions).

Launch verification requires live EN/KR submissions, one row on retry, New status, UTM/language values, error handling without false success, formula safety, and notification delivery. Use clearly labelled TEST rows and synthetic information.

Existing prices ($395 / $295 / $175 and extras) remain draft figures, not newly approved pricing. Obtain final owner approval before advertising them as final. Preserve Cloudflare Email Routing MX/SPF/DKIM records.
