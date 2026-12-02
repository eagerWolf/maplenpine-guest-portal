import { describe, expect, it } from 'vitest'
import { analyticsPath } from '../shared/analytics'
describe('analytics URL privacy', () => {
  it('only exports known section names, never guest capabilities or query strings', () => {
    expect(analyticsPath('/guest/private-token')).toBe('/guest')
    expect(analyticsPath('/guest/private-token/news')).toBe('/guest/news')
    for (const path of ['/admin', '/cleaning/secret', '/login', '/guest/token/unknown', '/guest/token?pin=1234']) expect(analyticsPath(path)).toBeNull()
  })
})
