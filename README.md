# VERAFILING

Existing bilingual website operated by My Mongmong LLC. This repository is the deployment source.

## Deployment

Cloudflare Pages project `verafiling`, production branch `main`, framework None, no build command, output directory `.`. HTML, `assets/`, `en/`, and `ko/` are at the repository root. No `dist/` or `build.py` step is used here.

- Website: https://verafiling.com
- Pages: https://verafiling.pages.dev
- `functions/api/inquiry.js`: Pages server endpoint, deployed via Git integration.
- `backend/Code.gs`: source for the EXISTING bound Apps Script project.
- `tests/`: Node tests, no dependencies.

## Repository structure

- `_redirects`: permanently redirects the bare domain path to `/ko/`. Use extensionless privacy and terms URLs in links and metadata.
- `en/`, `ko/`: English and Korean pages, privacy notices, and service information.
- `assets/`: shared styles, scripts, logos, and browser icons; both logo themes are used.
- `functions/`: Cloudflare inquiry endpoint.
- `backend/`: maintained source of the existing Apps Script integration.
- `tests/`: inquiry validation and integration regression tests.
- `404.html`, `robots.txt`, `sitemap.xml`, `_routes.json`: routing, error page, and search-engine configuration.
- `.gitignore`: excludes local configuration, secrets, and generated dependencies.

GitHub Pages hosting is disabled. The obsolete repository `CNAME` file has been removed; the custom domain is managed in Cloudflare Pages and Cloudflare DNS. Do not re-enable GitHub Pages. Source code and tests remain in this repository for maintenance; they are not obsolete site copies.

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

Facility registration packages are approved at $395 (existing FEI) and $490 (FEI assistance included). Renewal ($295) and first product listing ($175) are approved. Volume discounts are quoted before work. Bundles: $525 existing FEI / $620 with FEI assistance. Optional U.S. Agent: $295 per facility per 12 months, separately agreed. Preserve Cloudflare Email Routing MX/SPF/DKIM records.

### FEI packages (November 30, 2026)
Facility registration uses service IDs `6` (existing FEI, $395) and `7` (FEI assistance included, $490). IDs `1` and `4` remain accepted for older loaded forms; renewal `2`, listing `3`, other `5` retain compatibility. The server requires `yes` for package `6` and `no` for package `7`. The form offers `unsure` and `not_applicable` for other inquiries.

The existing first twelve sheet columns and hidden M:O metadata are preserved. P is appended as **FEI Status**; a conflicting existing header fails closed. Old clients without the field retain their existing retry fingerprint. Deploy the updated Apps Script version **before** publishing the new form/API. No new credentials or permission scopes are needed.

FDA sources checked November 30, 2026: [MoCRA registration and listing](https://www.fda.gov/cosmetics/registration-listing-cosmetic-product-facilities-and-products) and [FEI Portal FAQ](https://www.accessdata.fda.gov/scripts/feiportal/index.cfm?action=common.faq). Check an existing FEI first using the facility name/address. FDA's FAQ directs requests to feiportal@fda.hhs.gov with facility identity, address, designated contact, activities, agency representation and relevant prior identifiers. FEI assignment precedes registration; neither assignment nor processing time is guaranteed. The $95 package difference is a private assistance fee, not an FDA fee. Renewal and product listing base prices are unchanged and approved.

Package and optional U.S. Agent selections are saved as a clearly labelled prefix in the existing Message column. The service and FEI fields retain the validated schema; no Apps Script deployment or secret changes are required. Message input is capped at 1,700 characters to leave room for the selection summary within the server limit.
