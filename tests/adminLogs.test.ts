import Database from 'better-sqlite3'
import { afterEach,beforeEach,expect,it,vi } from 'vitest'
import { validWorkerAlertDelay,workerAlertDelayMinutes } from '../shared/workerWatchdog'
let db:Database.Database
vi.mock('../server/db/index',()=>({getDb:()=>db}))
const {readActivityLog,readWorkerLog,logPagination}=await import('../server/utils/adminLog')
beforeEach(()=>{
 db=new Database(':memory:');db.exec('CREATE TABLE audit_log(id INTEGER PRIMARY KEY,action TEXT,user_email TEXT,detail TEXT,created_at TEXT)')
 const add=db.prepare('INSERT INTO audit_log VALUES(?,?,?,?,?)')
 add.run(1,'sync_run',null,'{}','2026-12-04T08:00:00Z')
 add.run(2,'update_settings','admin@example.test',JSON.stringify({updated:['token'],values:{token:'secret'},pin:'1234'}),'2026-12-04T08:01:00Z')
 add.run(3,'worker_watchdog',null,JSON.stringify({event:'resolved_silently',reason:'probe_failed',pin:'1234'}),'2026-12-04T08:02:00Z')
})
afterEach(()=>db.close())
it('separates activity, sync and worker events without exposing raw sensitive details',()=>{
 const activity=readActivityLog({});expect(activity.total).toBe(1);expect(activity.entries[0]?.action).toBe('Sprememba nastavitev')
 const worker=readWorkerLog({});expect(worker.total).toBe(1);expect(worker.entries[0]?.event).toContain('brez opozorila')
 expect(JSON.stringify({activity,worker})).not.toMatch(/secret|1234/)
 expect(readActivityLog({limit:'1',offset:'1'}).entries).toEqual([])
})
it('bounds pagination and rejects invalid delays with a safe default',()=>{
 expect(logPagination({limit:'100000',offset:'-1'})).toEqual({limit:100,offset:0})
 for(const value of ['0','10','60'])expect(validWorkerAlertDelay(value)).toBe(true)
 for(const value of ['-1','1.5','61','',null,10])expect(validWorkerAlertDelay(value)).toBe(false)
 expect(workerAlertDelayMinutes(undefined)).toBe(10)
})
it('requires an administrator for each separate log endpoint',async()=>{
 const handlers=await Promise.all([
  import('../server/api/admin/activity-log.get'),import('../server/api/admin/worker-log.get'),import('../server/api/admin/integration-log.get'),
 ])
 vi.stubGlobal('requireUserSession',vi.fn().mockResolvedValue({user:{role:'staff'}}))
 for(const handler of handlers)await expect((handler.default as any)({})).rejects.toMatchObject({statusCode:403})
 vi.stubGlobal('requireUserSession',vi.fn().mockRejectedValue(Object.assign(new Error('Unauthorized'),{statusCode:401})))
 for(const handler of handlers)await expect((handler.default as any)({})).rejects.toMatchObject({statusCode:401})
})
