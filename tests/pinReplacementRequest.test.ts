import Database from 'better-sqlite3'
import {beforeEach,afterEach,expect,it,vi} from 'vitest'
let db:Database.Database, role='admin', userId=1
const flags=vi.hoisted(()=>({enabled:true}))
const send=vi.hoisted(()=>vi.fn().mockResolvedValue({messageSid:'synthetic'}))
vi.mock('../server/db/index',()=>({getDb:()=>db,now:()=>new Date().toISOString()}))
vi.mock('../server/utils/whatsapp',()=>({getWhatsAppProvider:()=>({send})}))
vi.mock('../server/utils/whatsappDelivery',()=>({linkDelivery:vi.fn()}))
vi.mock('../server/utils/servicePolicy',()=>({messagingEnabled:()=>flags.enabled,testIsolationEnabled:()=>false,bentralGuestMessagesEnabled:()=>true,workerAlertsEnabled:()=>false,isWorkerAlert:()=>false}))
vi.mock('../server/utils/notify',()=>({notifyAdmins:vi.fn().mockResolvedValue(undefined),resolveNotification:vi.fn().mockResolvedValue(undefined)}))
const {enqueueIntegration,processIntegrationOutbox}=await import('../server/utils/integrationOutbox')
const extend=(await import('../server/api/staff/guests/[id]/extend.patch')).default as any
const create=(await import('../server/api/staff/guests/[id]/create-pin.post')).default as any
const {sendPinRequesterNotification}=await import('../server/utils/pinRequesterNotification')
beforeEach(()=>{
 vi.stubGlobal('createError',(input:any)=>Object.assign(new Error(input.statusMessage),input))
 flags.enabled=true
 db=new Database(':memory:');role='admin';userId=1;send.mockReset().mockResolvedValue({messageSid:'synthetic'})
 db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,email TEXT,role TEXT,active INTEGER,portal_access INTEGER,notify_checkin INTEGER,whatsapp_phone TEXT,notifications_enabled INTEGER);
 INSERT INTO users VALUES(1,'owner@example.test','admin',1,1,0,'+38640111111',1),(2,'reception@example.test','staff',1,1,1,'+38640222222',1),(3,'cleaner@example.test','staff',1,1,0,'+38640333333',1);
 CREATE TABLE reservations(id INTEGER PRIMARY KEY,bentral_reservation_id TEXT,first_name TEXT,last_name TEXT,door TEXT,status TEXT,pin TEXT,check_in TEXT,check_out TEXT,access_valid_from TEXT,access_valid_until TEXT,updated_at TEXT);
 INSERT INTO reservations VALUES(1,'reservation-synthetic','Test','Guest','Pine','active','1234','2026-12-10','2026-12-12','2026-12-10 13:00','2026-12-12 11:30','');
 CREATE TABLE jobs(id INTEGER PRIMARY KEY,reservation_id INTEGER,action TEXT,status TEXT,payload TEXT,triggered_by TEXT,result TEXT,created_at TEXT);
 CREATE TABLE app_settings(key TEXT,value TEXT);
 CREATE TABLE audit_log(user_id INTEGER,user_email TEXT,action TEXT,detail TEXT,created_at TEXT);
 CREATE TABLE integration_outbox(id INTEGER PRIMARY KEY,unique_key TEXT UNIQUE,type TEXT,payload TEXT,status TEXT DEFAULT 'pending',attempt_count INTEGER DEFAULT 0,next_attempt_at TEXT,last_error TEXT,created_at TEXT,updated_at TEXT,completed_at TEXT);
 CREATE TABLE notification_log(id INTEGER PRIMARY KEY,user_id INTEGER,user_email TEXT,channel TEXT,event_type TEXT,recipient TEXT,subject TEXT,body TEXT,status TEXT,error TEXT,reference_id INTEGER,created_at TEXT);`)
 vi.stubGlobal('requireUserSession',async()=>({user:{id:userId,role,email:'session@example.test'}}))
 vi.stubGlobal('getRouterParam',()=> '1')
 vi.stubGlobal('useRuntimeConfig',()=>({public:{baseUrl:'https://portal.test'}}))
})
afterEach(()=>{db.close();vi.unstubAllGlobals()})
it('queues one cancellation for replacement, records the actual requester and rejects duplicate requests',async()=>{
 expect(await create({})).toMatchObject({ok:true})
 const job=db.prepare('SELECT * FROM jobs').get() as any
 expect(job.action).toBe('cancel');expect(JSON.parse(job.payload)).toMatchObject({_replacePinAfterCancel:true,_requestedByUserId:1})
 expect(db.prepare('SELECT pin FROM reservations').get()).toEqual({pin:null})
 await expect(create({})).rejects.toMatchObject({statusCode:409})
 expect(db.prepare('SELECT count(*) n FROM jobs').get()).toEqual({n:1});expect(send).not.toHaveBeenCalled()
})
it('allows reception but rejects a cleaner even if their session claims an admin role',async()=>{
 userId=3;await expect(create({})).rejects.toMatchObject({statusCode:403})
 userId=2;role='staff';expect(await create({})).toMatchObject({ok:true})
})
it('requires a valid personal WhatsApp destination before starting a replacement',async()=>{
 db.exec('UPDATE users SET whatsapp_phone=NULL WHERE id=1')
 await expect(create({})).rejects.toMatchObject({statusCode:400})
 expect(db.prepare('SELECT pin FROM reservations').get()).toEqual({pin:'1234'})
})
it('sends the confirmed PIN only to the actual requester and hides it in the log',async()=>{
 db.prepare('INSERT INTO jobs VALUES(1,1,?,?,?,NULL,?,?)').run('insert','success',JSON.stringify({_requestedByUserId:2,_pinReplaced:true}),JSON.stringify({pin:'1234'}),'')
 await sendPinRequesterNotification({jobId:1,reservationId:1,userId:2})
 expect(send).toHaveBeenCalledTimes(1);expect(send.mock.calls[0]?.[0]).toBe('+38640222222')
 expect(send.mock.calls[0]?.[1]).toContain('PIN: 1234');expect(send.mock.calls[0]?.[1]).toContain('PIN je bil posodobljen')
 expect(JSON.stringify(db.prepare('SELECT * FROM notification_log').all())).not.toContain('1234')
 await sendPinRequesterNotification({jobId:1,reservationId:1,userId:1});expect(send).toHaveBeenCalledTimes(1)
 db.exec("UPDATE reservations SET pin='5678'")
 await sendPinRequesterNotification({jobId:1,reservationId:1,userId:2});expect(send).toHaveBeenCalledTimes(1)
})
it('does not send a completion message for a failed hardware job or a cancelled reservation',async()=>{
 db.prepare('INSERT INTO jobs VALUES(1,1,?,?,?,NULL,?,?)').run('insert','failed',JSON.stringify({_requestedByUserId:2}),JSON.stringify({pin:'1234'}),'')
 await sendPinRequesterNotification({jobId:1,reservationId:1,userId:2});expect(send).not.toHaveBeenCalled()
 db.exec("UPDATE jobs SET status='success';UPDATE reservations SET status='cancelled'")
 await sendPinRequesterNotification({jobId:1,reservationId:1,userId:2});expect(send).not.toHaveBeenCalled()
})

it('keeps requester messages queued while WhatsApp is off and never blindly retries uncertain sends',async()=>{
 db.prepare('INSERT INTO jobs VALUES(1,1,?,?,?,NULL,?,?)').run('insert','success',JSON.stringify({_requestedByUserId:2,_pinReplaced:true}),JSON.stringify({pin:'1234'}),'')
 enqueueIntegration('requester:1','pin_requester_whatsapp',{jobId:1,reservationId:1,userId:2})
 flags.enabled=false;await processIntegrationOutbox();expect(send).not.toHaveBeenCalled()
 flags.enabled=true;send.mockRejectedValue(new Error('uncertain'))
 await processIntegrationOutbox();await processIntegrationOutbox()
 expect(send).toHaveBeenCalledTimes(1);expect(db.prepare('SELECT status FROM integration_outbox').get()).toEqual({status:'failed'})
})
it('time changes keep the PIN and queue an update, while invalid ranges and replacement overlap are rejected',async()=>{
 vi.stubGlobal('readBody',async()=>({accessValidUntil:'2026-12-13T11:30'}))
 expect(await extend({})).toMatchObject({success:true})
 expect(db.prepare('SELECT pin,access_valid_until FROM reservations').get()).toEqual({pin:'1234',access_valid_until:'2026-12-13 11:30'})
 expect(db.prepare('SELECT action FROM jobs').get()).toEqual({action:'update'})
 vi.stubGlobal('readBody',async()=>({accessValidUntil:'2026-12-09T11:30'}))
 await expect(extend({})).rejects.toMatchObject({statusCode:400})
 vi.stubGlobal('readBody',async()=>({accessValidUntil:'2026-02-30T11:30'}))
 await expect(extend({})).rejects.toMatchObject({statusCode:400})
 db.exec(`UPDATE jobs SET payload='{"_pinReplaced":true}'`)
 vi.stubGlobal('readBody',async()=>({accessValidUntil:'2026-12-13T11:30'}))
 await expect(extend({})).rejects.toMatchObject({statusCode:409})
})
