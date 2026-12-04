# Worker alert grace period and separate logs — 4 December 2026

The portal keeps the current readiness checks and immediately blocks unsafe hardware work. New incidents persist their original start time, but the owner warning waits for `orchestrator_alert_delay_minutes` (default 10, integer 0–60). The setting is editable under Settings → Orchestrator without restarting either Windows or the portal. A short outage records a silent recovery in the audit history. Queued, undelivered warnings are superseded on recovery; recovery notifications require a sent/in-flight warning. Legacy already-alerted incidents remain compatible.

The one-hour, single-attempt, busy-safe reboot handshake and five-minute recovery deadline remain unchanged. Incident state and settings remain in SQLite across portal restarts. Windows software/configuration does not change in this release.

Overview now separates Activity, Bentral sync, Orchestrator (watchdog history and access jobs), and Integrations. Notifications and portal visits remain accessible. Activity and worker endpoints require administrators and expose safe summaries rather than raw audit JSON, credentials, PINs, guest links or outbox payloads. Existing Bentral and job histories remain intact. Watchdog audit history starts with this release. Display time remains Europe/Ljubljana, storage remains UTC.

Validation: full Linux suite (254 tests before the final additional retry-suppression case), final targeted watchdog/log suite, TypeScript checks, and ARM production build. Deployment uses an isolated production-source release, database/config/source/output backups and a short PM2 restart per environment. No live outage or VM reboot is forced, and sending configuration is preserved.
