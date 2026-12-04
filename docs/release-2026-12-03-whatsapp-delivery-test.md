# WhatsApp delivery tracking — TEST only, 3 December 2026

## Scope and status

Published to https://guesttest.maplenpine.com/admin/notifications. Production has NOT been deployed, restarted or reconfigured. Test isolation remains enabled; no messages were sent or resent. Five synthetic DEMO delivery log rows were inserted on TEST for visual approval (no jobs/outbox records).

## Implementation

- Official Twilio SDK validates callback signatures against the configured public origin, all form parameters and the configured account token. Callback account, dispatch UUID and message SID must match a portal-created dispatch.
- Dispatch is stored before sending; receipt can arrive before the send response or before notification logging. A separate link table attaches it to admin, staff and manual-test notification logs.
- Provider acceptance is not called delivery. Effective statuses include accepted/queued/sending/sent/delivered/read/failed/undelivered/unknown. Older WhatsApp logs without receipt linkage show 'Brez potrditve dostave'.
- Receipts are idempotent and do not downgrade delivered/read to older queued/sent/failure events. Error 63049 is displayed with its meaning and no immediate resend. Network ambiguity never starts an automatic resend.
- Status callback: POST /api/webhook/twilio-status?dispatch=<UUID>. It remains blocked on TEST along with other external integrations. Signature and lifecycle tests run offline with synthetic credentials.
- Separate optional twilio_worker_content_sid setting supports the one-variable service-status template. Existing staff template selection remains unchanged until an approved replacement and production approval are available. No pending or Marketing replacement was activated.

## Meta submissions

- maplenpine_service_status_v1 / [REDACTED_TWILIO_ID]: submitted Utility, Meta subsequently reclassified it as Marketing; refreshed console status Pending. Do NOT activate as the fix for 63049.
- maplenpine_staff_task_v1 / [REDACTED_TWILIO_ID]: submitted Utility; refreshed console status Pending / Utility at last check.
- Existing maplenpine_staff_notice_v2 remains untouched. No repeated duplicate variants were submitted after the recategorization.
- Category appeal must use Meta WhatsApp Manager; according to Twilio help, a Marketing template is eligible when Approved (or a Utility/Marketing template when Rejected). Pending service template is not yet eligible. Reference: https://help.twilio.com/articles/37014510989979

## Validation and deployment

Local and isolated Linux full checks passed: 47 files / 236 tests, TypeScript and production build. Live test UI and undelivered filter verified with DEMO statuses. Worker API, WhatsApp test send and callback on TEST all return 503. Existing activity counters from the earlier test release retained.

Protected backup: /opt/maplenpine-staging/data/snapshots/whatsapp-delivery-20261203T100204Z. Verified Linux build/source path is recorded in /opt/maplenpine-staging/.delivery-build-path; prior output retained inside that build directory. Only maplenpine-staging restarted. Root test source aligned with build; normal future builds require npm ci for updated package-lock.json. Keep test .env isolation flags when restoring.

## Email remains a separate unfinished setup

Twilio Email is visible in the account but there is no authenticated sender domain. Reset-password email remains disabled on TEST and production; no domain DNS, sender, credential or production email change was made. SendGrid was not purchased. Email setup is not solved by WhatsApp template approval.
