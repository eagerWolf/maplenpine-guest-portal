# Account activation mail — 4 December 2026

New active people with portal login receive a 24-hour, one-time activation email through the existing Twilio Email account transport. Enabling login or changing the email on an eligible account sends the same email. Contacts without login and inactive people are not emailed. A definite or uncertain transport failure preserves the created account/link and returns a manual fallback link only to its administrator.

Login links to `/activate` without a token to request/re-request activation. `/api/auth/resend-activation` returns a uniform response for unknown, activated, inactive and login-disabled accounts, rate-limits requests per source, and enforces a durable one-minute cooldown per email. Reissue replaces older unused links; activated accounts are never reset by this route. Password-reset behavior remains independent. The resend form never creates accounts or changes roles.

Email logs use `account_activation`, record only a provider receipt/error and never the link/token or credentials. Test isolation retains its existing recipient restriction. The administrator fallback shows whether email acceptance was confirmed. No password is entered or changed during deployment.

Validation covers automatic staff delivery, contacts/inactive accounts, reissue and expiry, cooldown, neutral replies, unknown delivery, manual fallback, HTML escaping and token redaction. Source changes retain the concurrent website-booking statistics release.
