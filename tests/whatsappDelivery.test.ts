import Database from 'better-sqlite3'
import twilio from 'twilio'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
let db:Database.Database
const account='AC'+'a'.repeat(32), secret='synthetic-test-secret', sid='SM'+'b'.repeat(32)
let id:string, body:Record<string,string>, signature:string, query:Record<string,string>={}
const origin='https://guest.maplenpine.com'
vi.mock('../server/db/index',()=>({getDb:()=>db}))
vi.mock('../server/utils/whatsapp',()=>({getTwilioConfig:()=>({accountSid:'AC'+'a'.repeat(32),authToken:'synthetic-test-secret'})}))
import {migrateWhatsAppDelivery,createDelivery,updateDelivery,linkDelivery} from '../server/utils/whatsappDelivery'
const callback=(await import('../server/api/webhook/twilio-status.post')).default as Function
const overview=(await import('../server/api/admin/notification-log.get')).default as Function
const url=()=>origin+'/api/webhook/twilio-status?dispatch='+id
function sign(){signature=twilio.getExpectedTwilioSignature(secret,url(),body)}
beforeEach(()=>{
 db=new Database(':memory:');db.pragma('foreign_keys=ON')
 db.exec(`CREATE TABLE notification_log(id INTEGER PRIMARY KEY,user_email TEXT,channel TEXT,event_type TEXT,recipient TEXT,subject TEXT,body TEXT,status TEXT,error TEXT,reference_id INTEGER,created_at TEXT);
 INSERT INTO notification_log(id,channel,event_type,status,created_at) VALUES(1,'whatsapp','test','sent','2026-12-03'),(2,'whatsapp','test','sent','2026-12-03');`)
 migrateWhatsAppDelivery(db);id=createDelivery(account)
 body={AccountSid:account,MessageSid:sid,MessageStatus:'queued'};sign();query={}
 vi.stubGlobal('getHeader',(_event:unknown,key:string)=>key==='content-type'?'application/x-www-form-urlencoded':signature)
 vi.stubGlobal('readBody',async()=>body)
 vi.stubGlobal('getRequestURL',()=>new URL(url()))
 vi.stubGlobal('useRuntimeConfig',()=>({public:{baseUrl:origin}}))
 vi.stubGlobal('setResponseHeader',vi.fn());vi.stubGlobal('setResponseStatus',vi.fn())
 vi.stubGlobal('requireUserSession',async()=>({user:{role:'admin'}}));vi.stubGlobal('getQuery',()=>query)
 vi.stubGlobal('createError',(input:object)=>Object.assign(new Error('HTTP error'),input))
})
afterEach(()=>{db.close();vi.unstubAllGlobals()})
it('verifies signatures, stores late failures and joins them to logs even when callback arrives first',async()=>{
 await callback({})
 body={...body,MessageStatus:'undelivered',ErrorCode:'63049'};sign();await callback({})
 linkDelivery(1,{deliveryId:id})
 const result=await overview({})
 expect(result.rows.find((row:{id:number})=>row.id===1)).toMatchObject({status:'undelivered',message_sid:sid,error:expect.stringContaining('63049')})
 expect(result.rows.find((row:{id:number})=>row.id===2)).toMatchObject({status:'legacy_sent'})
 query={status:'undelivered'};expect((await overview({})).total).toBe(1)
})
it('rejects forged callbacks, other accounts, mismatched SIDs and unknown dispatches',async()=>{
 signature='forged';await expect(callback({})).rejects.toMatchObject({statusCode:403})
 body.AccountSid='AC'+'c'.repeat(32);sign();await expect(callback({})).rejects.toMatchObject({statusCode:403})
 body.AccountSid=account;sign();await callback({})
 body.MessageSid='SM'+'d'.repeat(32);sign();await expect(callback({})).rejects.toMatchObject({statusCode:400})
 expect(updateDelivery(db,'missing',account,sid,'delivered')).toBe(false)
})
it('handles duplicates and out-of-order receipts without downgrading delivered or read',()=>{
 expect(updateDelivery(db,id,account,sid,'queued')).toBe(true)
 expect(updateDelivery(db,id,account,sid,'read')).toBe(true)
 for(const state of ['sent','queued','undelivered','read']) expect(updateDelivery(db,id,account,sid,state,'63049')).toBe(true)
 expect(db.prepare('SELECT status,error_code FROM whatsapp_deliveries WHERE id=?').get(id)).toEqual({status:'read',error_code:null})
 migrateWhatsAppDelivery(db)
 expect(db.prepare('SELECT COUNT(*) AS n FROM whatsapp_deliveries').get()).toEqual({n:1})
})
