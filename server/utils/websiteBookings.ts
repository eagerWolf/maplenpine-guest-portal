import type Database from 'better-sqlite3'

export interface WebsiteBookingEvent {
  eventId: string; kind: 'purchase' | 'begin_checkout'; transactionId?: string
  value?: number; currency?: string; language: 'sl' | 'en'; source: string; medium: string; campaign: string
}
export function parseWebsiteBooking(body: any): WebsiteBookingEvent | null {
  if (!body || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.eventId) || !['purchase','begin_checkout'].includes(body.kind) || !['en','sl'].includes(body.language)) return null
  for (const key of ['source','medium','campaign']) if (typeof body[key] !== 'string' || (body[key] && !/^[A-Za-z0-9_-]{1,80}$/.test(body[key]))) return null
  const base = {eventId:body.eventId,kind:body.kind,language:body.language,source:body.source,medium:body.medium,campaign:body.campaign}
  if (body.kind === 'begin_checkout') return base
  if (typeof body.transactionId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$/.test(body.transactionId) || typeof body.value !== 'number' || !Number.isFinite(body.value) || body.value <= 0 || body.value > 1000000 || !/^[A-Z]{3}$/.test(body.currency)) return null
  return {...base,transactionId:body.transactionId,value:Math.round(body.value*100)/100,currency:body.currency}
}
export function migrateWebsiteBookings(db: Database.Database) {
  db.exec(`CREATE TABLE IF NOT EXISTS website_booking_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, event_id TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL CHECK(kind IN ('begin_checkout','purchase')),
    transaction_id TEXT UNIQUE, value_minor INTEGER, currency TEXT,
    language TEXT NOT NULL, source TEXT NOT NULL, medium TEXT NOT NULL, campaign TEXT NOT NULL,
    received_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS website_booking_time ON website_booking_events(received_at);`)
}
export function recordWebsiteBooking(db: Database.Database, event: WebsiteBookingEvent, timestamp = new Date().toISOString()) {
  return db.prepare(`INSERT OR IGNORE INTO website_booking_events
    (event_id,kind,transaction_id,value_minor,currency,language,source,medium,campaign,received_at) VALUES(?,?,?,?,?,?,?,?,?,?)`)
    .run(event.eventId,event.kind,event.transactionId ?? null,event.value == null ? null : Math.round(event.value*100),event.currency ?? null,event.language,event.source,event.medium,event.campaign,timestamp).changes === 1
}
export function websiteBookingOverview(db: Database.Database, year: number, month: number, offset = 0) {
  // Month boundaries use Ljubljana time, including daylight-saving changes.
  const start = localMonthStart(year,month), end = localMonthStart(year,month+1)
  const totals = db.prepare(`SELECT kind,currency,COUNT(*) AS count,SUM(value_minor)/100.0 AS value FROM website_booking_events WHERE received_at>=? AND received_at<? GROUP BY kind,currency`).all(start,end)
  const campaigns = db.prepare(`SELECT source,medium,campaign,currency,COUNT(*) AS purchases,SUM(value_minor)/100.0 AS value FROM website_booking_events WHERE received_at>=? AND received_at<? AND kind='purchase' GROUP BY source,medium,campaign,currency ORDER BY purchases DESC`).all(start,end)
  const events = db.prepare(`SELECT kind,transaction_id AS transactionId,value_minor/100.0 AS value,currency,language,source,medium,campaign,received_at AS receivedAt FROM website_booking_events WHERE received_at>=? AND received_at<? ORDER BY received_at DESC,id DESC LIMIT 50 OFFSET ?`).all(start,end,offset)
  const count = (db.prepare('SELECT COUNT(*) AS count FROM website_booking_events WHERE received_at>=? AND received_at<?').get(start,end) as {count:number}).count
  return {totals,campaigns,events,count}
}
import { fromZonedTime } from 'date-fns-tz'
function localMonthStart(year:number,month:number) {
  const date = new Date(Date.UTC(year,month-1,1)).toISOString().slice(0,10)
  return fromZonedTime(date+'T00:00:00','Europe/Ljubljana').toISOString()
}
