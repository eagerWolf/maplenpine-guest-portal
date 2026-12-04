import type Database from 'better-sqlite3'

export function migratePortalVisits(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS portal_visits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reservation_id INTEGER NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
      opening_id TEXT NOT NULL UNIQUE,
      opened_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS portal_visits_reservation_time ON portal_visits(reservation_id, opened_at);
    CREATE TABLE IF NOT EXISTS portal_actions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reservation_id INTEGER NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
      opening_id TEXT NOT NULL,
      event_id TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL CHECK(kind IN ('view','click')),
      section TEXT NOT NULL,
      action TEXT NOT NULL,
      occurred_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS portal_actions_reservation_time ON portal_actions(reservation_id, occurred_at);
  `)
}

export function recordPortalVisit(db: Database.Database, reservationId: number, openingId: string, timestamp = new Date().toISOString()) {
  return db.prepare('INSERT OR IGNORE INTO portal_visits (reservation_id, opening_id, opened_at) VALUES (?, ?, ?)')
    .run(reservationId, openingId, timestamp).changes === 1
}

export function portalVisitOverview(db: Database.Database, year: number, month: number) {
  const start = `${year}-${String(month).padStart(2, '0')}-01`
  const end = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10)
  const reservations = db.prepare(`
    SELECT r.id, r.bentral_reservation_id AS bookingId,
      r.first_name || ' ' || r.last_name AS guestName, r.door,
      r.check_in AS checkIn, r.check_out AS checkOut, r.status,
      (SELECT COUNT(*) FROM portal_actions a WHERE a.reservation_id=r.id AND a.kind='view') AS views,
      (SELECT COUNT(*) FROM portal_actions a WHERE a.reservation_id=r.id AND a.kind='click') AS clicks,
      COUNT(v.id) AS openings, MIN(v.opened_at) AS firstOpenedAt, MAX(v.opened_at) AS lastOpenedAt
    FROM reservations r LEFT JOIN portal_visits v ON v.reservation_id = r.id
    WHERE r.check_in < ? AND r.check_out >= ? AND r.status != 'cancelled'
    GROUP BY r.id ORDER BY r.check_in, r.id
  `).all(end, start) as Array<{
    id: number; bookingId: string; guestName: string; door: string; checkIn: string; checkOut: string;
    status: string; openings: number; views:number; clicks:number; firstOpenedAt: string | null; lastOpenedAt: string | null;
  }>
  const popular = db.prepare(`SELECT a.kind,a.section,a.action,COUNT(*) AS count
    FROM portal_actions a JOIN reservations r ON r.id=a.reservation_id
    WHERE r.check_in < ? AND r.check_out >= ? AND r.status != 'cancelled'
    GROUP BY a.kind,a.section,a.action ORDER BY count DESC,a.section,a.action`).all(end,start)
  return { reservations, popular, totalViews:reservations.reduce((n,r)=>n+r.views,0), totalClicks:reservations.reduce((n,r)=>n+r.clicks,0), totalOpenings: reservations.reduce((n, r) => n + r.openings, 0),
    openedReservations: reservations.filter(r => r.openings > 0).length,
    unopenedReservations: reservations.filter(r => !r.openings).length }
}

export function reservationPortalVisits(db: Database.Database, reservationId: number, limit = 50, offset = 0) {
  return db.prepare('SELECT id, opened_at AS openedAt FROM portal_visits WHERE reservation_id = ? ORDER BY opened_at DESC, id DESC LIMIT ? OFFSET ?')
    .all(reservationId, limit, offset) as Array<{ id: number; openedAt: string }>
}

export function recordPortalAction(db:Database.Database, reservationId:number, event:{openingId:string;eventId:string;kind:'view'|'click';section:string;action:string}, timestamp=new Date().toISOString()) {
  // An accepted action also repairs a lost opening request using its same document UUID.
  recordPortalVisit(db,reservationId,event.openingId,timestamp)
  return db.prepare('INSERT OR IGNORE INTO portal_actions(reservation_id,opening_id,event_id,kind,section,action,occurred_at) VALUES(?,?,?,?,?,?,?)')
    .run(reservationId,event.openingId,event.eventId,event.kind,event.section,event.action,timestamp).changes === 1
}
export function reservationPortalActions(db:Database.Database,reservationId:number,offset=0) {
  return db.prepare('SELECT id,kind,section,action,occurred_at AS occurredAt FROM portal_actions WHERE reservation_id=? ORDER BY occurred_at DESC,id DESC LIMIT 50 OFFSET ?').all(reservationId,offset)
}
