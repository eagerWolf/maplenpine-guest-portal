import Database from 'better-sqlite3'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
let db:Database.Database
vi.mock('../server/db/index',()=>({getDb:()=>db}))
vi.mock('../server/utils/secretSettings',()=>({getSettingValue:()=>''}))
vi.mock('../server/utils/whatsapp',()=>({getTwilioConfig:()=>({accountSid:'ACsynthetic',authToken:'synthetic-secret'})}))
import {getAuthEmailConfig,sendAuthEmail,passwordResetContent} from '../server/utils/authEmail'
import {messagingEnabled} from '../server/utils/servicePolicy'
beforeEach(()=>{
 db=new Database(':memory:');db.exec('CREATE TABLE notification_log(channel,event_type,recipient,subject,body,status,error,created_at)')
 vi.stubEnv('PORTAL_AUTH_EMAIL_ENABLED','true');vi.stubEnv('PORTAL_WHATSAPP_ENABLED','false')
 vi.stubEnv('PORTAL_TEST_ISOLATION','false')
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue({status:202,json:async()=>({operationId:'comms_operation_test123'})}))
})
afterEach(()=>{db.close();vi.unstubAllEnvs();vi.unstubAllGlobals()})
it('sends password-reset mail through Twilio without enabling any other mail or WhatsApp',async()=>{
 const content=passwordResetContent('https://guest.maplenpine.com/reset-password#private-reset-token')
 expect(getAuthEmailConfig().configured).toBe(true)
 expect(messagingEnabled()).toBe(false)
 expect(await sendAuthEmail({to:'OWNER@example.com',...content})).toMatchObject({status:'accepted'})
 const [url,request]=vi.mocked(fetch).mock.calls[0]!
 expect(url).toBe('https://comms.twilio.com/v1/Emails')
 expect(JSON.parse(request!.body as string)).toMatchObject({to:[{address:'owner@example.com'}],from:{address:'portal@maplenpine.com'},content:{html:expect.stringContaining('#private-reset-token')}})
 const log=db.prepare('SELECT * FROM notification_log').get()
 expect(log).toMatchObject({status:'accepted',event_type:'password_reset'})
 expect(JSON.stringify(log)).not.toContain('private-reset-token')
 expect(JSON.stringify(log)).not.toContain('synthetic-secret')
})
it('strict test isolation permits only the explicitly selected recipient',async()=>{
 vi.stubEnv('PORTAL_TEST_ISOLATION','true');vi.stubEnv('PORTAL_TEST_AUTH_EMAIL_TO','')
 expect(getAuthEmailConfig().configured).toBe(false)
 await expect(sendAuthEmail({to:'owner@example.com',subject:'test',html:'test'})).rejects.toThrow('nastavljena')
 expect(fetch).not.toHaveBeenCalled()
 vi.stubEnv('PORTAL_TEST_AUTH_EMAIL_TO','owner@example.com')
 await expect(sendAuthEmail({to:'someoneelse@example.com',subject:'test',html:'test'})).rejects.toThrow('omejena')
 expect(fetch).not.toHaveBeenCalled()
 await sendAuthEmail({to:'owner@example.com',...passwordResetContent('https://guesttest.maplenpine.com/forgot-password',true),demonstration:true})
 expect(fetch).toHaveBeenCalledTimes(1)
 expect(messagingEnabled()).toBe(false)
})
it('does not retry or expose provider details for ambiguous transport failure',async()=>{
 vi.mocked(fetch).mockRejectedValue(new Error('private provider details'))
 await expect(sendAuthEmail({to:'owner@example.com',subject:'reset',html:'secret reset body'})).rejects.toThrow('brez samodejne ponovitve')
 expect(fetch).toHaveBeenCalledTimes(1)
 expect(db.prepare('SELECT status,body,error FROM notification_log').get()).toMatchObject({status:'unknown',body:'Brez vsebine povezave',error:expect.not.stringContaining('private provider details')})
})
it('records a definite provider rejection as failure and leaves other transports off',async()=>{
 vi.mocked(fetch).mockResolvedValue({status:400} as Response)
 await expect(sendAuthEmail({to:'owner@example.com',subject:'reset',html:'body'})).rejects.toThrow('HTTP 400')
 expect(db.prepare('SELECT status FROM notification_log').get()).toEqual({status:'failed'})
})
it('records activation email without storing the activation link or token',async()=>{
 await sendAuthEmail({to:'owner@example.com',subject:'Aktivacija',html:'https://portal.test/activate?token=private-activation',purpose:'activation'})
 const row=db.prepare('SELECT * FROM notification_log').get()
 expect(row).toMatchObject({event_type:'account_activation',status:'accepted'})
 expect(JSON.stringify(row)).not.toContain('private-activation')
})
