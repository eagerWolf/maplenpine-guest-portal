import { bentralSyncIntervalMs } from '../../shared/bentralSyncInterval'
export interface BentralScheduleState { lastAttempt?: number; lastSuccess?: number }

// Persist both outcomes and attempts so reboot cannot postpone a due sync or
// turn an outage into an immediate retry loop.
export function createBentralScheduler(options: {
  settings: () => Record<string, string>
  readState: () => BentralScheduleState
  writeState: (state: BentralScheduleState) => void
  run: (tier: 'all') => Promise<void>
  now?: () => number
}) {
  const clock = options.now ?? Date.now
  let busy = false
  return async () => {
    const settings = options.settings()
    if (busy || settings.auto_sync_bentral === '0') return
    const time = clock()
    const state = options.readState()
    const timestamps = [state.lastAttempt, state.lastSuccess]
      .filter((value): value is number => typeof value === 'number' && Number.isFinite(value) && value <= time)
    if (timestamps.length && time - Math.max(...timestamps) < bentralSyncIntervalMs(settings.bentral_sync_interval_minutes)) return
    busy = true
    try {
      options.writeState({ lastAttempt: time })
      await options.run('all')
      options.writeState({ lastSuccess: clock() })
    } finally { busy = false }
  }
}
