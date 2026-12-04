# Production release — 3 December 2026

Owner approved deployment after TEST review. Built the verified notification/activity/delivery/email source on the production Linux host in an isolated release directory, using production configuration and the verified Linux dependency tree. No TEST database or demo rows were copied.

Production database backed up with SQLite backup API, configuration and prior compiled output retained in the release directory recorded by /home/deploy/apps/maplenpine-production/.notifications-release-path. Production source aligned with build. Only maplenpine-production restarted.

Enabled password-reset email from portal@maplenpine.com via Twilio Email. Preserved production WhatsApp staff, system alerts and Bentral guest messaging enabled; generic SendGrid mail disabled. Test recipient empty. Legacy sending env keys removed after successful one-time DB import. Pending/reclassified WhatsApp replacement templates not activated.

Validation: Linux production build successful. Local login HTTP 200; unauthenticated admin config HTTP 401. Production browser verified unified settings and expected flags, complete shared Twilio configuration, no TEST restriction. Production portal activity page loads with six December reservations, initially zero visits. All 17 production reservations preserved. Cron initialized normal production integrations. No test emails or WhatsApp messages sent. Additional POST endpoint probes were rejected by automatic approval review because they could send messages; not retried.

Guest activity starts at deployment and has no historical backfill. WhatsApp receipt tracking reports actual callbacks; it does not itself solve Meta 63049. Test isolation remains independent of database send preferences.

Cloudflare reviewed read-only: action items Bot Fight Mode (moderate), AI Labyrinth (low), No DMARC record (low, stale), security.txt (low). Public DNS confirms v=DMARC1; p=none; and existing SPF v=spf1 a mx include:websitewelcome.com ~all. DMARC dashboard shows policy None, SPF Soft fail, DKIM Yes. No Cloudflare settings changed.
