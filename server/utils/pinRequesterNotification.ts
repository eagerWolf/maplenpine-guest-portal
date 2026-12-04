import { getDb, now, type DbUser, type Job, type Reservation } from '../db/index'
import { getWhatsAppProvider } from './whatsapp'
import { formatStaffNotification } from './notificationTemplates'
import { linkDelivery } from './whatsappDelivery'

export function accessOperator(id:number): DbUser | undefined {
 const user=getDb().prepare('SELECT * FROM users WHERE id=? AND active!=0 AND portal_access!=0').get(id) as DbUser|undefined
 return user && (user.role==='admin' || user.notify_checkin===1) ? user : undefined
}
export async function sendPinRequesterNotification(payload:{jobId:number;reservationId:number;userId:number}) {
 const db=getDb(),user=accessOperator(payload.userId)
 const job=db.prepare('SELECT * FROM jobs WHERE id=? AND reservation_id=?').get(payload.jobId,payload.reservationId) as Job|undefined
 const reservation=db.prepare('SELECT * FROM reservations WHERE id=?').get(payload.reservationId) as Reservation|undefined
 if(!user || user.notifications_enabled===0 || !job || job.status!=='success' || !reservation || reservation.status!=='active')return
 let metadata:Record<string,unknown>={},result:Record<string,unknown>={}
 try {metadata=JSON.parse(job.payload || '{}');result=JSON.parse(job.result || '{}')}catch{return}
 if(metadata._requestedByUserId!==user.id || !/^\d{4}$/.test(String(result.pin || '')) || reservation.pin!==result.pin)return
 const recipient=(user.whatsapp_phone || '').replace(/[\s()-]/g,'')
 if(!/^\+[1-9]\d{7,14}$/.test(recipient))throw new Error('Pobudnik nima veljavne WhatsApp številke.')
 const title=metadata._pinReplaced?'PIN je bil posodobljen':'PIN je pripravljen'
 const body=formatStaffNotification('pin_replaced',`${title}\n${reservation.first_name} ${reservation.last_name} · ${reservation.door.replace(',', ' in ')}\nPIN: ${reservation.pin}\nVelja od: ${reservation.access_valid_from || reservation.check_in}\nVelja do: ${reservation.access_valid_until || reservation.check_out}\n${String(useRuntimeConfig().public.baseUrl)}/admin`)
 let receipt:unknown,error:string|undefined
 try {receipt=await getWhatsAppProvider().send(recipient,body)}
 catch(cause){receipt=cause;error='Oddaja WhatsApp potrditve ni potrjena; pred ponovitvijo preverite ponudnika.'}
 const entry=db.prepare('INSERT INTO notification_log(user_id,user_email,channel,event_type,recipient,subject,body,status,error,reference_id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
  .run(user.id,user.email,'whatsapp','pin_replaced',recipient,title,'Potrditev menjave PIN-a; koda je skrita v dnevniku.',error?'unknown':'sent',error || null,reservation.id,now())
 linkDelivery(entry.lastInsertRowid,receipt)
 if(error)throw new Error(error)
}
