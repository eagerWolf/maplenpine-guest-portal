import { getDb } from '../../db/index'
import { parseWebsiteBooking, recordWebsiteBooking } from '../../utils/websiteBookings'
import { enforceRateLimit } from '../../utils/rateLimit'

// Browser telemetry is unverified. It never writes reservations, payments or access jobs.
export default defineEventHandler(async event => {
  setResponseHeader(event,'Cache-Control','no-store')
  setResponseHeader(event,'Vary','Origin')
  const origin = getHeader(event,'origin') || ''
  const allowed = ['https://maplenpine.com','https://www.maplenpine.com']
  if (process.env.NODE_ENV !== 'production') allowed.push('http://localhost:3000','http://127.0.0.1:3000')
  if (!allowed.includes(origin)) throw createError({statusCode:403,statusMessage:'Origin not allowed'})
  setResponseHeader(event,'Access-Control-Allow-Origin',origin)
  setResponseHeader(event,'Access-Control-Allow-Methods','POST, OPTIONS')
  setResponseHeader(event,'Access-Control-Allow-Headers','Content-Type')
  if (event.method === 'OPTIONS') { setResponseStatus(event,204); return null }
  if (event.method !== 'POST') throw createError({statusCode:405,statusMessage:'Method not allowed'})
  enforceRateLimit(event,'website-bookings',30,60_000)
  if (!(getHeader(event,'content-type') || '').startsWith('application/json')) throw createError({statusCode:415,statusMessage:'JSON required'})
  // Bound streamed bodies too; Content-Length alone is client controlled.
  let raw = ''
  for await (const chunk of event.node.req) {
    raw += chunk.toString()
    if (Buffer.byteLength(raw)>2048) throw createError({statusCode:413,statusMessage:'Body too large'})
  }
  let body: unknown
  try { body = JSON.parse(raw) } catch { throw createError({statusCode:400,statusMessage:'Invalid JSON'}) }
  const parsed = parseWebsiteBooking(body)
  if (!parsed) throw createError({statusCode:400,statusMessage:'Invalid booking event'})
  return {recorded:recordWebsiteBooking(getDb(),parsed)}
})
