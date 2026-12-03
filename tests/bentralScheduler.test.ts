import { expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { createBentralScheduler, type BentralScheduleState } from '../server/utils/bentralScheduler'
import { validBentralSyncMinutes, bentralSyncIntervalMs } from '../shared/bentralSyncInterval'

it('validates whole minutes and falls back safely for invalid stored values', () => {
  for (const value of ['', 0, -1, 1.5, 1441, null, true, [], {}, 'NaN']) expect(validBentralSyncMinutes(value)).toBe(false)
  for (const value of ['1', 10, '60', 1440]) expect(validBentralSyncMinutes(value)).toBe(true)
  expect(bentralSyncIntervalMs('invalid')).toBe(600_000)
})

function fixture() {
  const db = new Database(':memory:')
  db.exec('CREATE TABLE state(key TEXT PRIMARY KEY,value INTEGER)')
  let time = 0
  let enabled = '1'
  const runs: string[] = []
  const options = {
    settings: () => ({ auto_sync_bentral: enabled }),
    now: () => time,
    readState: () => Object.fromEntries((db.prepare('SELECT * FROM state').all() as {key:string;value:number}[]).map(r => [r.key,r.value])),
    writeState: (state: BentralScheduleState) => { for (const [k,v] of Object.entries(state)) db.prepare('INSERT OR REPLACE INTO state VALUES(?,?)').run(k,v) },
    run: async (tier: 'all') => { runs.push(tier) },
  }
  return { db, options, runs, advance: (ms:number) => { time += ms }, enable: (value:string) => { enabled=value } }
}

it('uses a changed interval without reboot and keeps it effective after scheduler recreation', async () => {
  const f = fixture()
  let minutes = '30'
  f.options.settings = () => ({auto_sync_bentral:'1', bentral_sync_interval_minutes:minutes})
  const tick = createBentralScheduler(f.options)
  await tick()
  f.advance(600_000)
  await tick()
  expect(f.runs).toHaveLength(1)
  minutes = '5'
  await tick()
  expect(f.runs).toHaveLength(2)
  minutes = '60'
  f.advance(30 * 60_000)
  await createBentralScheduler(f.options)()
  expect(f.runs).toHaveLength(2)
  f.advance(30 * 60_000)
  await createBentralScheduler(f.options)()
  expect(f.runs).toHaveLength(3)
  f.db.close()
})

it('syncs every reservation and preserves the remaining interval across scheduler recreation', async () => {
  const f = fixture()
  await createBentralScheduler(f.options)()
  expect(f.runs).toEqual(['all'])
  f.advance(9 * 60_000)
  const restarted = createBentralScheduler(f.options)
  await restarted()
  expect(f.runs).toHaveLength(1)
  f.advance(60_000)
  await restarted()
  expect(f.runs).toEqual(['all','all'])
  f.advance(60 * 60_000)
  await createBentralScheduler(f.options)()
  expect(f.runs).toHaveLength(3)
  f.db.close()
})

it('persists failures without a retry storm after reboot and retries after ten minutes', async () => {
  const f = fixture()
  let failed = true
  f.options.run = async tier => { if (failed) throw new Error('offline'); f.runs.push(tier) }
  await expect(createBentralScheduler(f.options)()).rejects.toThrow('offline')
  await createBentralScheduler(f.options)()
  expect(f.options.readState()).toEqual({lastAttempt:0})
  failed = false
  f.advance(600_000)
  await createBentralScheduler(f.options)()
  expect(f.options.readState()).toEqual({lastAttempt:600_000,lastSuccess:600_000})
  expect(f.runs).toEqual(['all'])
  f.db.close()
})

it('honours disable, completion time, manual success and non-overlap', async () => {
  const f = fixture()
  f.enable('0')
  const tick = createBentralScheduler(f.options)
  await tick()
  expect(f.runs).toHaveLength(0)
  f.enable('1')
  let release!: () => void
  const slow = createBentralScheduler({...f.options,run: async tier => { f.runs.push(tier); await new Promise<void>(resolve => { release=resolve }) }})
  const first = slow()
  f.advance(1_200_000)
  await slow()
  expect(f.runs).toHaveLength(1)
  release(); await first
  await createBentralScheduler(f.options)()
  expect(f.runs).toHaveLength(1)
  f.advance(600_000)
  f.options.writeState({lastSuccess:1_800_000}) // successful manual full sync
  await createBentralScheduler(f.options)()
  expect(f.runs).toHaveLength(1)
  f.db.close()
})
