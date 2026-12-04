import Database from 'better-sqlite3'
import {beforeEach,afterEach,expect,it,vi} from 'vitest'
import {initializeSendingSettings,sendingFlag,sendingSetting} from '../server/utils/sendingSettings'
import {messagingEnabled,bentralGuestMessagesEnabled,workerAlertsEnabled} from '../server/utils/servicePolicy'
let db:Database.Database
beforeEach(()=>{
 db=new Database(':memory:');db.exec('CREATE TABLE app_settings(key TEXT PRIMARY KEY,value TEXT,updated_at TEXT)')
 vi.stubEnv('PORTAL_AUTH_EMAIL_ENABLED','true');vi.stubEnv('PORTAL_WHATSAPP_ENABLED','false');vi.stubEnv('PORTAL_WORKER_ALERTS_ENABLED','false');vi.stubEnv('BENTRAL_GUEST_MESSAGES_ENABLED','false');vi.stubEnv('PORTAL_TEST_AUTH_EMAIL_TO','owner@example.com');vi.stubEnv('PORTAL_TEST_ISOLATION','false')
 initializeSendingSettings(db)
})
afterEach(()=>{db.close();vi.unstubAllEnvs()})
it('imports old switches once and preserves user choices across restarts',()=>{
 expect(sendingFlag('notify_auth_email_enabled')).toBe(true)
 expect(sendingSetting('notify_test_email_to')).toBe('owner@example.com')
 db.prepare('UPDATE app_settings SET value=? WHERE key=?').run('1','notify_whatsapp_enabled')
 initializeSendingSettings(db)
 expect(messagingEnabled()).toBe(true)
 vi.stubEnv('PORTAL_WHATSAPP_ENABLED','false')
 expect(messagingEnabled()).toBe(true)
})
it('applies saved switches immediately and ignores changed environment switches after migration',()=>{
 expect(messagingEnabled()).toBe(false);vi.stubEnv('PORTAL_WHATSAPP_ENABLED','true');expect(messagingEnabled()).toBe(false)
 for(const [key,read] of [['notify_whatsapp_enabled',messagingEnabled],['notify_bentral_messages_enabled',bentralGuestMessagesEnabled],['notify_worker_alerts_enabled',workerAlertsEnabled]] as const){
  db.prepare('UPDATE app_settings SET value=? WHERE key=?').run('1',key);expect(read()).toBe(true)
  db.prepare('UPDATE app_settings SET value=? WHERE key=?').run('0',key);expect(read()).toBe(false)
 }
})
it('retains the independent test-server block regardless of user-facing switches',()=>{
 db.prepare("UPDATE app_settings SET value='1' WHERE key LIKE 'notify_%_enabled'").run()
 vi.stubEnv('PORTAL_TEST_ISOLATION','true')
 for(const read of [messagingEnabled,bentralGuestMessagesEnabled,workerAlertsEnabled]) expect(read()).toBe(false)
})

it('does not import retired generic email switches',()=>{
 vi.stubEnv('PORTAL_EMAIL_ENABLED','true')
 initializeSendingSettings(db)
 expect(db.prepare("SELECT key FROM app_settings WHERE key='notify_email_enabled'").get()).toBeUndefined()
})
