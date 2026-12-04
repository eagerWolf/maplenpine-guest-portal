import { afterEach, expect, it, vi } from 'vitest'
import { getDb } from '../server/db/index'
import { syncBentral } from '../server/utils/sync'
import { processIntegrationOutbox } from '../server/utils/integrationOutbox'
const calls = vi.hoisted(() => ({ schedule: vi.fn(), config: vi.fn() }))
vi.mock('node-cron', () => ({ default: { schedule: calls.schedule } }))
vi.mock('#imports', () => ({ useRuntimeConfig: calls.config }))
vi.mock('../server/utils/sync', () => ({ syncBentral: vi.fn() }))
vi.mock('../server/utils/notify', () => ({ notifyHousekeeper: vi.fn(), notifyReception: vi.fn() }))
vi.mock('../server/db/index', () => ({ getDb: vi.fn() }))
vi.mock('../server/utils/jobs', () => ({ queueExpiredManagedCodeCleanup: vi.fn() }))
vi.mock('../server/utils/integrationOutbox', () => ({ processIntegrationOutbox: vi.fn() }))
vi.mock('../server/utils/orchestratorHealth', () => ({ checkOrchestratorHealth: vi.fn() }))
vi.mock('../server/utils/dbBackup', () => ({ backupDatabase: vi.fn() }))
vi.mock('../server/utils/websiteContent', () => ({ triggerWebsitePublish: vi.fn(), checkWebsitePublication: vi.fn() }))
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
it('Bentral-only staging opt-in starts sync without delivery, cleanup or publishing', async () => {
  vi.stubEnv('PORTAL_DISABLE_BACKGROUND_TASKS', 'true')
  vi.stubEnv('PORTAL_BENTRAL_SYNC_ENABLED', 'true')
  vi.stubEnv('PORTAL_INTEGRATION_OUTBOX_ENABLED', 'false')
  vi.stubGlobal('defineNitroPlugin', (callback: () => void) => callback)
  const immediate = vi.spyOn(globalThis, 'setImmediate').mockImplementation((() => ({}) as NodeJS.Immediate) as typeof setImmediate)
  vi.mocked(getDb).mockReturnValue({ prepare: () => ({ all: () => [{key:'auto_sync_bentral',value:'1'}], get: () => ({value:'1'}), run: () => ({changes:1}) }) } as unknown as ReturnType<typeof getDb>)
  const plugin = (await import('../server/plugins/01.cron')).default as unknown as () => void
  plugin()
  expect(calls.schedule).toHaveBeenCalledTimes(1)
  expect(immediate).toHaveBeenCalledTimes(1)
  await immediate.mock.calls[0]![0]()
  expect(syncBentral).toHaveBeenCalledWith('all')
  expect(processIntegrationOutbox).not.toHaveBeenCalled()
})
it('staging never schedules cron or queues startup integration work', async () => {
  vi.stubEnv('PORTAL_DISABLE_BACKGROUND_TASKS', 'true')
  vi.stubEnv('PORTAL_INTEGRATION_OUTBOX_ENABLED', 'false')
  vi.stubGlobal('defineNitroPlugin', (callback: () => void) => callback)
  const immediate = vi.spyOn(globalThis, 'setImmediate')
  const plugin = (await import('../server/plugins/01.cron')).default as unknown as () => void
  plugin()
  expect(calls.schedule).not.toHaveBeenCalled()
  expect(calls.config).not.toHaveBeenCalled()
  expect(immediate).not.toHaveBeenCalled()
})

it('explicit staging opt-in schedules only integration delivery', async () => {
  vi.stubEnv('PORTAL_DISABLE_BACKGROUND_TASKS', 'true')
  vi.stubEnv('PORTAL_INTEGRATION_OUTBOX_ENABLED', 'true')
  vi.stubGlobal('defineNitroPlugin', (callback: () => void) => callback)
  const immediate = vi.spyOn(globalThis, 'setImmediate')
  const plugin = (await import('../server/plugins/01.cron')).default as unknown as () => void
  plugin()
  expect(calls.schedule).toHaveBeenCalledTimes(1)
  expect(calls.schedule).toHaveBeenCalledWith('* * * * *', expect.any(Function))
  expect(calls.config).not.toHaveBeenCalled()
  expect(immediate).not.toHaveBeenCalled()
})

it('website opt-in schedules only public content tasks while reservation and message tasks stay off', async () => {
  vi.stubEnv('PORTAL_DISABLE_BACKGROUND_TASKS','true')
  vi.stubEnv('PORTAL_WEBSITE_PUBLISH_ENABLED','true')
  vi.stubEnv('PORTAL_BENTRAL_SYNC_ENABLED','false')
  vi.stubEnv('PORTAL_INTEGRATION_OUTBOX_ENABLED','false')
  vi.stubGlobal('defineNitroPlugin',(callback:()=>void)=>callback)
  const immediate=vi.spyOn(globalThis,'setImmediate')
  const plugin=(await import('../server/plugins/01.cron')).default as unknown as ()=>void
  plugin()
  expect(calls.schedule).toHaveBeenCalledTimes(3)
  expect(calls.schedule).toHaveBeenCalledWith('45 0 * * *', expect.any(Function), { timezone: 'Europe/Ljubljana' })
  expect(calls.schedule).toHaveBeenCalledWith('15 1 * * *',expect.any(Function),{timezone:'Europe/Ljubljana'})
  expect(immediate).not.toHaveBeenCalled()
  expect(syncBentral).not.toHaveBeenCalled()
  expect(processIntegrationOutbox).not.toHaveBeenCalled()
})

it('strict test isolation overrides every integration opt-in without scheduling startup work', async () => {
  vi.stubEnv('PORTAL_TEST_ISOLATION','true')
  for (const key of ['PORTAL_WORKER_WATCHDOG_ENABLED','PORTAL_WEBSITE_PUBLISH_ENABLED','PORTAL_BENTRAL_SYNC_ENABLED','PORTAL_INTEGRATION_OUTBOX_ENABLED']) vi.stubEnv(key,'true')
  vi.stubGlobal('defineNitroPlugin',(callback:() => void) => callback)
  const immediate = vi.spyOn(globalThis,'setImmediate')
  const plugin = (await import('../server/plugins/01.cron')).default as unknown as () => void
  plugin()
  expect(calls.schedule).not.toHaveBeenCalled()
  expect(immediate).not.toHaveBeenCalled()
})
