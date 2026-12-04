# Password-reset email — TEST release, 3 December 2026

## Authorization and scope

Owner requested email first, then explicit approval and production deployment. Production portal remains unchanged. Owner approved these four additive DNS records and selected matija.volk@gmail.com for one test email. No passwords, credentials or account privileges were changed.

## Domain setup completed

Cloudflare DNS (all CNAME records DNS-only):

- em7334.maplenpine.com → u119383419.wl170.sendgrid.net
- mpp._domainkey.maplenpine.com → mpp.domainkey.u119383419.wl170.sendgrid.net
- mpp2._domainkey.maplenpine.com → mpp2.domainkey.u119383419.wl170.sendgrid.net
- _dmarc.maplenpine.com TXT v=DMARC1; p=none;

Twilio Email domain authentication 34337398 shows Verified; all four records Enabled. Existing Google MX, root SPF, website and portal records were not modified. p=none does not request quarantine/rejection; stronger DMARC enforcement requires checking all legitimate senders separately. The second DKIM record was also verified directly against Cloudflare authoritative DNS after a recursive negative cache persisted briefly.

## Code and safety

- Dedicated server/utils/authEmail.ts uses Twilio Email API with existing Twilio credentials; no new API key, SendGrid subscription or broad notification-mail activation.
- PORTAL_AUTH_EMAIL_ENABLED is independent of PORTAL_EMAIL_ENABLED. Sender defaults to portal@maplenpine.com.
- Strict TEST isolation requires an exact PORTAL_TEST_AUTH_EMAIL_TO recipient. All other TEST mail remains blocked. Worker, WhatsApp, integrations and outgoing notification-mail flags remain disabled.
- Forgot-password uses the dedicated transport; one-time links remain hashed in SQLite, expire after 30 minutes and do not change a password until redeemed. Definite send rejection removes the unusable token; ambiguous timeout retains its normal expiring token because the email may already have been accepted. No automatic resend.
- Notification logs store operation ID/status and metadata, never reset links, tokens, message HTML or credentials. HTTP 202 is accepted, not delivered.
- Admin settings page /admin/settings/integrations/email shows sender/provider/configuration, other-mail disabled and the fixed TEST recipient. Its test endpoint requires admin, strict test mode and rate limiting; it cannot send to a recipient supplied in request data and is disabled on production.

## Validation

Local full check: 49 files / 243 tests, TypeScript and build successful. Linux checks/build repeated before final TEST release. Offline tests cover authorization, recipient restriction, unknown transport outcomes, token lifecycle and separation from notification mail.

One real demonstrational email was sent through the authenticated TEST UI from portal@maplenpine.com to matija.volk@gmail.com, as requested. It contained a link to the TEST forgot-password page, not an actual reset capability, and did not change any password. Twilio returned 202; owner explicitly confirmed receipt. No second email was sent. The operation aggregate endpoint returned COMPLETED with zero counters at lookup, so the accepted log was not falsely promoted to delivered on that basis.

Live TEST controls: worker API 503, WhatsApp manual-test API 503, unauthenticated auth-email-test API 401. Sender domain is verified. Public MX/SPF unchanged.

## Recovery and later production deployment

Protected backup /opt/maplenpine-staging/data/snapshots/auth-email-20261203T101756Z contains database and prior .env; previous compiled output retained in the mail build directory. Build path is recorded in /opt/maplenpine-staging/.mail-build-path. Only maplenpine-staging restarted.

TEST-only flags: PORTAL_AUTH_EMAIL_ENABLED=true, PORTAL_AUTH_EMAIL_FROM=portal@maplenpine.com, PORTAL_TEST_AUTH_EMAIL_TO=matija.volk@gmail.com. Strict isolation and other disabled integration flags retained.

After owner production approval, deploy verified source/build and enable only PORTAL_AUTH_EMAIL_ENABLED=true with the approved sender on production. Do not copy TEST database, DEMO rows, TEST recipient allowlist or strict TEST environment to production. Preserve existing production integration flags. New WhatsApp system template was reclassified Marketing and must not be enabled as the fix for 63049; separate staff-task template awaits Meta. These approvals are independent of functioning password-reset mail.
