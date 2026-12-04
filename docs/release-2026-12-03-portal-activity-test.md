# Guest portal activity — TEST only, 3 December 2026

Published to https://guesttest.maplenpine.com/admin/portal-visits for owner visual approval. Production was not deployed or reconfigured.

## Behavior

- Overview → Odpiranja portala: reservation/guest, apartment/stay, opening count, first/last opening, views/clicks, popular sections/actions, timestamp history, month-of-stay filter and unopened filter.
- An opening means one visible browser document per reservation capability. Reload/new tab counts again; section navigation records a view rather than another opening. Counts start with deployment. Logged-in staff/admin previews are excluded.
- Internal SQLite records, no analytics cookies or cross-visit identifier. Does not persist IP, user agent, personal URL, contact number or PIN contents. A forwarded capability is attributed to the same reservation; it does not identify the human holding the link.
- Selected actions: known guest sections, external links, directions, contact links, social links and revealing the PIN (not its value). Last 50 actions are shown per reservation; opening history paginates. Totals cover all recorded activity for stays overlapping the selected month.
- Repeated requests use the same event UUID and deduplicate. A successful action repairs a lost opening request. JavaScript/network blocking can still prevent collection.
- Guest footer disclosure updated in all five languages.

## Test isolation

PORTAL_TEST_ISOLATION=true overrides messaging opt-ins and returns before all integration cron scheduling. Worker and webhook APIs and external command routes are blocked. WhatsApp including manual tests, SendGrid, Bentral messages and integration outbox delivery are disabled. The environment also explicitly disables worker watchdog/alerts, Bentral sync, website publishing and integration outbox scheduling. auto_publish_ekey, auto_sync_bentral, watchdog reboot and nightly publishing settings are zero on TEST only. No Windows worker or production service was reconfigured.

## Validation

- Local full check, server full check: tests, types and Linux build passed. Final full suite: 46 files / 233 tests; targeted recovery tests passed after the final helper improvement.
- Live test API: three DEMO openings; retry creates no duplicate. Three section views and two selected clicks; retry creates no duplicate and actions do not inflate openings.
- Live browser: dashboard/section rankings/history, unopened filter and month changes verified; test tab left open.
- Live local application ports: admin activity API 401 without session; worker APIs, WhatsApp test, Bentral sync and website publication 503.
- Two synthetic TEST records remain for visual review: DEMO-PORTAL-OPEN and DEMO-PORTAL-UNOPENED. No PIN, external message or job was created for these records.

## Email finding (read-only)

TEST and production have PORTAL_EMAIL_ENABLED=false, no SendGrid API key and no configured sender. Both actual applications return 503 for forgot-password with a nonexistent example.invalid address. No real email was sent and no password was changed. When configured, reset links are single use, last 30 minutes and invalidate older sessions after successful reset. Enabling production mail requires a provider key and verified sender; no such change was made.

## Deployment recovery

Only PM2 maplenpine-staging (port 3002) was restarted. Verified Linux source/build snapshot is /opt/maplenpine-staging/.visits-build.Fh5zUj; staging source aligned with that verified snapshot. Persistent .env/data retained.

Protected original backup: /opt/maplenpine-staging/data/snapshots/portal-visits-20261203T091848Z (SQLite, configuration, source and previous output); before-actions.db preserves the intermediate test database. Intermediate outputs are retained inside the build snapshot. When rolling back, keep test integration isolation disabled as requested; do not restore an old enabled environment blindly. Production remains /home/deploy/apps/maplenpine-production (PM2 maplenpine-production, port 3001).
