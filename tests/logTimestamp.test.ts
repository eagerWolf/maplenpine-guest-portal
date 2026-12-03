import { expect, it } from 'vitest'
import { formatLogTimestamp } from '../shared/logTimestamp'

it('displays stored UTC timestamps in Ljubljana, with winter and summer offsets', () => {
  expect(formatLogTimestamp('2026-12-03T06:21:52.056Z')).toBe('03.12.2026 07:21')
  expect(formatLogTimestamp('2026-07-03T06:21:52.056Z')).toBe('03.07.2026 08:21')
  expect(formatLogTimestamp('2026-12-31T23:30:00Z')).toBe('01.01.2027 00:30')
})
it('handles daylight-saving transitions, independently of server or device timezone', () => {
  expect(formatLogTimestamp('2026-03-29T00:30:00Z')).toBe('29.03.2026 01:30')
  expect(formatLogTimestamp('2026-03-29T01:30:00Z')).toBe('29.03.2026 03:30')
  expect(formatLogTimestamp('2026-10-25T01:30:00Z')).toBe('25.10.2026 02:30')
})
it('treats legacy zone-less database values as UTC and tolerates missing values', () => {
  expect(formatLogTimestamp('2026-12-03 06:21:52')).toBe('03.12.2026 07:21')
  expect(formatLogTimestamp('2026-12-03T06:21:52')).toBe('03.12.2026 07:21')
  expect(formatLogTimestamp('2026-12-03T07:21:52+01:00')).toBe('03.12.2026 07:21')
  for (const value of [null, undefined, '', 'invalid']) expect(formatLogTimestamp(value)).toBe('—')
})
