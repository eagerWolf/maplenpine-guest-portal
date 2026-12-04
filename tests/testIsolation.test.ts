import { afterEach, expect, it, vi } from 'vitest'
import { messagingEnabled,  bentralGuestMessagesEnabled, workerAlertsEnabled, testIsolationEnabled } from '../server/utils/servicePolicy'
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })
it('test isolation overrides all message opt-ins and blocks worker requests while allowing visit logging', async () => {
  vi.stubEnv('PORTAL_TEST_ISOLATION','true')
  for (const key of ['PORTAL_WHATSAPP_ENABLED','BENTRAL_GUEST_MESSAGES_ENABLED','PORTAL_WORKER_ALERTS_ENABLED']) vi.stubEnv(key,'true')
  expect(testIsolationEnabled()).toBe(true)
  for (const enabled of [messagingEnabled,bentralGuestMessagesEnabled,workerAlertsEnabled]) expect(enabled()).toBe(false)
  vi.stubGlobal('getRequestURL',(event:{path:string}) => new URL(event.path,'https://guesttest.maplenpine.com'))
  vi.stubGlobal('createError',(input:object) => Object.assign(new Error('Blocked'),input))
  const guard = (await import('../server/middleware/00.test-isolation')).default as Function
  for (const [path,method] of [['/api/orchestrator/jobs','GET'],['/api/orchestrator/watchdog','POST'],['/api/admin/whatsapp/test','POST'],['/api/admin/sync','POST'],['/api/admin/website/publish','POST'],['/api/staff/guests/7/send-pin','POST']]) expect(() => guard({path,method})).toThrow('Blocked')
  for (const [path,method] of [['/api/guest/portal-open','POST'],['/api/admin/portal-visits','GET'],['/api/auth/login','POST']]) expect(() => guard({path,method})).not.toThrow()
  vi.stubEnv('PORTAL_TEST_ISOLATION','false')
  expect(() => guard({path:'/api/orchestrator/jobs',method:'GET'})).not.toThrow()
})
