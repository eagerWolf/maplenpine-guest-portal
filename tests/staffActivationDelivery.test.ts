import Database from 'better-sqlite3'
import {beforeEach,afterEach,expect,it,vi} from 'vitest'
let db:Database.Database
const send=vi.hoisted(()=>vi.fn().mockResolvedValue(true))
vi.mock('../server/db/index',()=>({getDb:()=>db,now:()=>new Date().toISOString()}))
vi.mock('../server/utils/activationEmail',()=>({sendStaffActivation:send}))
const create=(await import('../server/api/admin/users.post')).default as any
beforeEach(()=>{
 db=new Database(':memory:');db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT UNIQUE,role TEXT,portal_access INTEGER,staff_manager INTEGER,notify_housekeeper INTEGER,notify_checkin INTEGER,whatsapp_phone TEXT,notification_level TEXT,notifications_enabled INTEGER,guest_contact INTEGER,active INTEGER,created_at TEXT);
 CREATE TABLE auth_tokens(email TEXT,token TEXT,expires_at TEXT,used INTEGER,created_at TEXT);
 CREATE TABLE audit_log(user_id INTEGER,user_email TEXT,action TEXT,detail TEXT,created_at TEXT);`)
 send.mockReset().mockResolvedValue(true)
 vi.stubGlobal('requireUserSession',async()=>({user:{id:1,email:'admin@example.test',role:'admin'}}))
 vi.stubGlobal('useRuntimeConfig',()=>({public:{baseUrl:'https://guest.maplenpine.com'}}))
})
afterEach(()=>{db.close();vi.unstubAllGlobals()})
it('automatically sends the activation email for a new person with portal login',async()=>{
 vi.stubGlobal('readBody',async()=>({name:'New person',email:'new@example.test',portal_access:true}))
 const result=await create({})
 expect(send).toHaveBeenCalledWith('new@example.test',result.activationUrl)
 expect(result.activationEmailSent).toBe(true)
})
it('does not send to contacts without login or inactive accounts',async()=>{
 vi.stubGlobal('readBody',async()=>({name:'Contact',email:'contact@example.test',portal_access:false}))
 expect((await create({})).activationUrl).toBeNull()
 vi.stubGlobal('readBody',async()=>({name:'Inactive',email:'disabled@example.test',portal_access:true,active:false}))
 expect((await create({})).activationUrl).toBeNull()
 expect(send).not.toHaveBeenCalled()
})
it('keeps the created account and a manual fallback link if the mail transport fails',async()=>{
 send.mockResolvedValue(false)
 vi.stubGlobal('readBody',async()=>({name:'New person',email:'new@example.test',portal_access:true}))
 expect(await create({})).toMatchObject({activationEmailSent:false,activationUrl:expect.stringContaining('/activate?token=')})
 expect(db.prepare('SELECT COUNT(*) n FROM users').get()).toEqual({n:1})
})
