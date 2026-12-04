import Database from 'better-sqlite3'
import { beforeEach,afterEach,expect,it,vi } from 'vitest'
let db:Database.Database
const mail=vi.hoisted(()=>vi.fn().mockResolvedValue({status:'accepted'}))
vi.mock('../server/db/index',()=>({getDb:()=>db}))
vi.mock('../server/utils/authEmail',()=>({sendAuthEmail:mail,getAuthEmailConfig:()=>({configured:true})}))
vi.mock('../server/utils/rateLimit',()=>({enforceRateLimit:vi.fn()}))
vi.mock('node:timers/promises',()=>({setTimeout:vi.fn().mockResolvedValue(undefined)}))
const {requestStaffActivation,sendStaffActivation,activationEmailContent}=await import('../server/utils/activationEmail')
const resend=(await import('../server/api/auth/resend-activation.post')).default as any
beforeEach(()=>{
 mail.mockReset().mockResolvedValue({status:'accepted'})
 db=new Database(':memory:');db.exec(`CREATE TABLE users(email TEXT,active INTEGER,portal_access INTEGER,password_hash TEXT);
 CREATE TABLE auth_tokens(id INTEGER PRIMARY KEY,email TEXT,token TEXT,expires_at TEXT,used INTEGER,created_at TEXT);
 INSERT INTO users VALUES('new@example.test',1,1,NULL),('active@example.test',1,1,'hash'),('disabled@example.test',0,1,NULL),('contact@example.test',1,0,NULL);`)
 vi.stubGlobal('useRuntimeConfig',()=>({public:{baseUrl:'https://guest.maplenpine.com'}}))
})
afterEach(()=>{db.close();vi.unstubAllGlobals()})
it('sends an activation for an eligible account, enforces cooldown and replaces expired links',async()=>{
 await requestStaffActivation('new@example.test','https://guest.maplenpine.com')
 const first=db.prepare('SELECT * FROM auth_tokens').get() as any
 expect(mail).toHaveBeenCalledTimes(1);expect(mail.mock.calls[0]?.[0]).toMatchObject({to:'new@example.test',purpose:'activation',text:expect.stringContaining(first.token)})
 expect(Date.parse(first.expires_at)-Date.parse(first.created_at)).toBeGreaterThanOrEqual(86400000)
 expect(Date.parse(first.expires_at)-Date.parse(first.created_at)).toBeLessThan(86401000)
 await requestStaffActivation('new@example.test','https://guest.maplenpine.com');expect(mail).toHaveBeenCalledTimes(1)
 db.exec("UPDATE auth_tokens SET created_at='2026-01-01',expires_at='2026-01-02'")
 await requestStaffActivation('new@example.test','https://guest.maplenpine.com')
 expect(mail).toHaveBeenCalledTimes(2)
 const second=db.prepare('SELECT * FROM auth_tokens').get() as any
 expect(second.token).not.toBe(first.token);expect(db.prepare('SELECT COUNT(*) n FROM auth_tokens').get()).toEqual({n:1})
})
it('never sends activation to existing activated accounts, disabled accounts, contacts or unknown addresses',async()=>{
 for(const address of ['active@example.test','disabled@example.test','contact@example.test','missing@example.test'])await requestStaffActivation(address,'https://guest.maplenpine.com')
 expect(mail).not.toHaveBeenCalled();expect(db.prepare('SELECT COUNT(*) n FROM auth_tokens').get()).toEqual({n:0})
})
it('keeps a valid link for manual fallback after a failed or uncertain send',async()=>{
 mail.mockRejectedValue(new Error('private transport failure'))
 await requestStaffActivation('new@example.test','https://guest.maplenpine.com')
 expect(db.prepare('SELECT COUNT(*) n FROM auth_tokens').get()).toEqual({n:1})
 expect(await sendStaffActivation('new@example.test','https://guest.maplenpine.com/activate?token=synthetic')).toBe(false)
})
it('escapes the HTML link and exposes the same generic response for all account states',async()=>{
 expect(activationEmailContent('https://portal.test/?a=1&b="x"').html).toContain('&amp;b=&quot;x&quot;')
 vi.stubGlobal('readBody',async()=>({email:'new@example.test'}))
 const result=await resend({})
 vi.stubGlobal('readBody',async()=>({email:'active@example.test'}))
 expect(await resend({})).toEqual(result)
 vi.stubGlobal('readBody',async()=>({email:'missing@example.test'}))
 expect(await resend({})).toEqual(result)
})
