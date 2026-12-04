import type Database from 'better-sqlite3'
export const sendingFlagKeys=['notify_auth_email_enabled','notify_whatsapp_enabled','notify_worker_alerts_enabled','notify_bentral_messages_enabled'] as const
export type SendingFlag = typeof sendingFlagKeys[number]
let settingsDb:Database.Database|undefined
export function legacySendingDefaults():Record<SendingFlag,string> {
 return {notify_auth_email_enabled:process.env.PORTAL_AUTH_EMAIL_ENABLED==='true'?'1':'0',notify_whatsapp_enabled:process.env.PORTAL_WHATSAPP_ENABLED!=='false'?'1':'0',notify_worker_alerts_enabled:process.env.PORTAL_WORKER_ALERTS_ENABLED==='true'?'1':'0',notify_bentral_messages_enabled:process.env.BENTRAL_GUEST_MESSAGES_ENABLED!=='false'?'1':'0'}
}
export function initializeSendingSettings(db:Database.Database) {
 const defaults={...legacySendingDefaults(),notify_test_email_to:process.env.PORTAL_TEST_AUTH_EMAIL_TO || '',auth_email_from:process.env.PORTAL_AUTH_EMAIL_FROM || 'portal@maplenpine.com'}
 db.transaction(()=>{
  const insert=db.prepare('INSERT OR IGNORE INTO app_settings(key,value,updated_at) VALUES(?,?,?)')
  for(const [key,value] of Object.entries(defaults))insert.run(key,value,new Date().toISOString())
 })()
 settingsDb=db
}
export function sendingSetting(key:string,fallback=''):string {
 if(!settingsDb) return fallback // bootstrap only; initialization runs before the server starts serving requests
 const row=settingsDb.prepare('SELECT value FROM app_settings WHERE key=?').get(key) as {value:string}|undefined
 return row?.value ?? fallback
}
export function sendingFlag(key:SendingFlag):boolean {
 return sendingSetting(key,settingsDb?'0':legacySendingDefaults()[key])==='1'
}
