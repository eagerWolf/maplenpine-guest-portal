import Database from 'better-sqlite3'
import { it, expect, vi, afterEach } from 'vitest'
import { migrateWebsiteBookings, parseWebsiteBooking, recordWebsiteBooking, websiteBookingOverview } from '../server/utils/websiteBookings'
const base = {eventId:'818330b8-a063-4a0f-b044-b88c31a4ac8e',kind:'purchase',transactionId:'A-2026-1',value:100.23,currency:'EUR',language:'en',source:'google',medium:'cpc',campaign:'hr_bled'}
afterEach(()=>vi.unstubAllGlobals())
it('validates and whitelists telemetry without personal fields',()=>{
  expect(parseWebsiteBooking({...base,email:'private@example.com',token:'secret'})).toEqual(base)
  for (const patch of [{value:-1},{value:'100'},{value:Infinity},{transactionId:''},{transactionId:'guest@example.com'},{source:'https://example.com'},{language:'hu'},{kind:'paid'},{eventId:'bad'},{campaign:'a'.repeat(81)}]) expect(parseWebsiteBooking({...base,...patch})).toBeNull()
})
it('deduplicates retries by event ID and purchases by document, without combining currencies',()=>{
  const db=new Database(':memory:');migrateWebsiteBookings(db)
  const event=parseWebsiteBooking(base)!
  expect(recordWebsiteBooking(db,event,'2026-12-01T10:00:00.000Z')).toBe(true)
  expect(recordWebsiteBooking(db,event)).toBe(false)
  expect(recordWebsiteBooking(db,{...event,eventId:'other'})).toBe(false)
  recordWebsiteBooking(db,{...event,eventId:'usd',transactionId:'B-2026-2',value:50,currency:'USD'},'2026-12-02T10:00:00.000Z')
  recordWebsiteBooking(db,{...event,eventId:'start',kind:'begin_checkout',transactionId:undefined,value:undefined,currency:undefined},'2026-12-02T09:00:00.000Z')
  migrateWebsiteBookings(db)
  const result=websiteBookingOverview(db,2026,12)
  expect(result.count).toBe(3)
  expect(result.totals).toContainEqual({kind:'purchase',currency:'EUR',count:1,value:100.23})
  expect(result.totals).toContainEqual({kind:'purchase',currency:'USD',count:1,value:50})
  expect(result.campaigns).toHaveLength(2)
  expect(websiteBookingOverview(db,2026,12,2).events).toHaveLength(1)
  // January 1 local belongs to January even if UTC still says December.
  recordWebsiteBooking(db,{...event,eventId:'jan',transactionId:'JAN'},'2026-12-31T23:30:00.000Z')
  expect(websiteBookingOverview(db,2026,12).count).toBe(3)
  expect(websiteBookingOverview(db,2027,1).count).toBe(1)
  db.close()
})
it('admin data requires an admin session',async()=>{
  vi.stubGlobal('defineEventHandler',(fn:unknown)=>fn)
  vi.stubGlobal('requireUserSession',async()=>({user:{role:'staff'}}))
  vi.stubGlobal('createError',(data:any)=>Object.assign(new Error(data.statusMessage),data))
  const {default:handler}=await import('../server/api/admin/website-bookings.get')
  await expect(handler({} as any)).rejects.toMatchObject({statusCode:403})
})
it('public endpoint rejects foreign origins and handles a valid preflight without DB writes',async()=>{
  vi.stubGlobal('defineEventHandler',(fn:unknown)=>fn)
  vi.stubGlobal('setResponseHeader',vi.fn());vi.stubGlobal('setResponseStatus',vi.fn())
  vi.stubGlobal('createError',(data:any)=>Object.assign(new Error(data.statusMessage),data))
  vi.stubGlobal('getHeader',()=> 'https://evil.example')
  const {default:handler}=await import('../server/api/public/booking-events')
  await expect(handler({method:'OPTIONS'} as any)).rejects.toMatchObject({statusCode:403})
  vi.stubGlobal('getHeader',()=> 'https://maplenpine.com')
  expect(await handler({method:'OPTIONS'} as any)).toBeNull()
})
