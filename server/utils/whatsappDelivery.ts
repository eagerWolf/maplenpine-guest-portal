import type Database from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import { getDb } from '../db/index'

export function migrateWhatsAppDelivery(db:Database.Database) {
  db.exec(`CREATE TABLE IF NOT EXISTS whatsapp_deliveries(
    id TEXT PRIMARY KEY,account_sid TEXT NOT NULL,message_sid TEXT UNIQUE,status TEXT NOT NULL,
    error_code TEXT,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS notification_delivery_links(
    notification_id INTEGER PRIMARY KEY REFERENCES notification_log(id) ON DELETE CASCADE,
    delivery_id TEXT NOT NULL REFERENCES whatsapp_deliveries(id));
    CREATE INDEX IF NOT EXISTS notification_delivery_id ON notification_delivery_links(delivery_id);`)
}
export function createDelivery(accountSid:string) {
  const id=randomUUID(),time=new Date().toISOString()
  getDb().prepare('INSERT INTO whatsapp_deliveries(id,account_sid,status,created_at,updated_at) VALUES(?,?,?, ?,?)').run(id,accountSid,'sending',time,time)
  return id
}
export const deliveryStatuses=['accepted','queued','sending','sent','delivered','read','failed','undelivered','unknown'] as const
const rank:Record<string,number>={unknown:0,accepted:1,queued:2,sending:3,sent:4,failed:5,undelivered:5,delivered:6,read:7}
export function updateDelivery(db:Database.Database,id:string,account:string,sid:string,status:string,errorCode:string|null=null) {
  if (!/^([SM]M)[a-f0-9]{32}$/i.test(sid) || !deliveryStatuses.includes(status as typeof deliveryStatuses[number])) return false
  return db.transaction(()=>{
    const row=db.prepare('SELECT * FROM whatsapp_deliveries WHERE id=? AND account_sid=?').get(id,account) as {message_sid:string|null;status:string}|undefined
    if(!row || (row.message_sid && row.message_sid!==sid)) return false
    if(row.message_sid && (rank[status] ?? -1)<(rank[row.status] ?? -1)) return true
    const code=['failed','undelivered'].includes(status) && /^\d{3,6}$/.test(errorCode || '')?errorCode:null
    db.prepare('UPDATE whatsapp_deliveries SET message_sid=?,status=?,error_code=?,updated_at=? WHERE id=?').run(sid,status,code,new Date().toISOString(),id)
    return true
  })()
}
export function deliveryIdOf(receipt:unknown):string|undefined {
  const id=receipt && typeof receipt==='object' && 'deliveryId' in receipt?receipt.deliveryId:undefined
  return typeof id==='string'?id:undefined
}
export function linkDelivery(notificationId:number|bigint,receipt:unknown) {
  const id=deliveryIdOf(receipt)
  if(id) getDb().prepare('INSERT INTO notification_delivery_links(notification_id,delivery_id) VALUES(?,?)').run(notificationId,id)
}
