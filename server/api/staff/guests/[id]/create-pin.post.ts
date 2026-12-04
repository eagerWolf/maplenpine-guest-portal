import { getDb, now, type Reservation } from '../../../../db/index'
import { buildJobPayload, createJob } from '../../../../utils/jobs'
import { accessOperator } from '../../../../utils/pinRequesterNotification'

export default defineEventHandler(async event=>{
 const session=await requireUserSession(event), db=getDb()
 const operator=accessOperator(session.user.id)
 if(!operator)throw createError({statusCode:403,statusMessage:'Nov PIN lahko pripravi samo skrbnik ali sprejem.'})
 if(operator.notifications_enabled===0 || !/^\+[1-9]\d{7,14}$/.test((operator.whatsapp_phone || '').replace(/[\s()-]/g,'')))throw createError({statusCode:400,statusMessage:'Za WhatsApp potrditev v Osebju vnesite svojo WhatsApp številko in vključite obveščanje.'})
 return db.transaction(()=>{
  const reservation=db.prepare('SELECT * FROM reservations WHERE id=?').get(getRouterParam(event,'id')) as Reservation|undefined
  if(!reservation)throw createError({statusCode:404,statusMessage:'Rezervacija ni najdena'})
  if(reservation.status!=='active')throw createError({statusCode:400,statusMessage:'Rezervacija ni aktivna.'})
  const outstanding=db.prepare("SELECT id FROM jobs WHERE reservation_id=? AND (status IN ('pending','in_progress') OR (status='failed' AND (json_extract(payload,'$._replacePinAfterCancel')=1 OR json_extract(payload,'$._pinReplaced')=1))) LIMIT 1").get(reservation.id)
  if(outstanding)throw createError({statusCode:409,statusMessage:'Opravilo dostopa še ni zaključeno. Počakajte ali preverite Orchestrator; nove zahteve nismo ustvarili.'})
  const triggeredBy=`staff:${operator.email}`
  if(reservation.pin){
   createJob(reservation.id,'cancel',{...buildJobPayload(reservation,'cancel'),_replacePinAfterCancel:true,_requestedByUserId:operator.id} as ReturnType<typeof buildJobPayload>,triggeredBy)
   db.prepare('UPDATE reservations SET pin=NULL,updated_at=? WHERE id=?').run(now(),reservation.id)
  }else createJob(reservation.id,'insert',{...buildJobPayload(reservation,'insert'),_requestedByUserId:operator.id} as ReturnType<typeof buildJobPayload>,triggeredBy)
  db.prepare("INSERT INTO audit_log(user_id,user_email,action,detail,created_at) VALUES(?,?,'create_pin',?,?)").run(operator.id,operator.email,JSON.stringify({reservation_id:reservation.id,replaced:!!reservation.pin}),now())
  return {ok:true,message:'Zahteva je v čakalni vrsti. Po potrditvi naprav prejmete PIN na WhatsApp; gost prejme posodobitev prek Bentrala.'}
 })()
})
