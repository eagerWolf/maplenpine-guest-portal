export const DEFAULT_BENTRAL_SYNC_MINUTES = 10
export function validBentralSyncMinutes(value: unknown): boolean {
  return (typeof value === 'number' || (typeof value === 'string' && value.trim() !== ''))
    && Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 1440
}
export function bentralSyncIntervalMs(value: unknown): number {
  return (validBentralSyncMinutes(value) ? Number(value) : DEFAULT_BENTRAL_SYNC_MINUTES) * 60_000
}
