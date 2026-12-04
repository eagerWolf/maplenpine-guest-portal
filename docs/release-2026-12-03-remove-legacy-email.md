# Remove retired email integration — 3 December 2026

Owner requested removal of the generic email switch and all legacy SendGrid functionality. Removed transport utility, callers in admin/retired partner flows, runtime provider config, settings UI/API keys, old sending policy, default seeds and current documentation references. Password-reset Twilio Email remains independent and unchanged.

Startup migration removes retired provider key, sender and switch from app_settings. Historical notification records are retained; historical guest email outbox jobs remain non-dispatchable. Existing Twilio domain-authentication DNS must remain because the functioning Twilio Email service uses it. No provider account, shared Twilio credentials or DNS authentication revoked.

Local validation: 49 test files / 245 tests, typecheck and build successful. Removed obsolete transport tests; regression test verifies old generic-mail env cannot introduce an active switch. Linux tests also passed. Archive macOS metadata removed before final Linux typecheck/build. No real message tests performed.
