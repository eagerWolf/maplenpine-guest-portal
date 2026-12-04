# Unified notification settings — TEST only

WhatsApp and email are grouped under Settings > Obveščanje, with redirects from previous settings URLs. Five sending switches, email sender and test recipient are stored in SQLite app_settings and read live without a restart. Legacy environment values are imported once using INSERT OR IGNORE; existing database choices are preserved.

Strict test isolation and background-job guards remain infrastructure settings and override automatic delivery preferences. Test migration preserves reset email enabled for the configured test recipient and all automatic messaging disabled. Legacy sending variables were removed only from TEST after migration. Production activation must use the settings UI after importing its own existing preferences; never copy the test database or test recipient into production.

Validation: 50 test files, 246 tests passed, TypeScript and production build passed. Browser verified save/reload persistence of the reset-email switch and restored it enabled. No email or WhatsApp messages were sent during this settings update. Tailwind configuration included in test build to preserve portal colors. Production remains unchanged.
