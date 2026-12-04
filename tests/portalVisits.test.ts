import Database from 'better-sqlite3'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { migratePortalVisits, recordPortalVisit, portalVisitOverview, reservationPortalVisits, recordPortalAction, reservationPortalActions } from '../server/utils/portalVisits'

let db: Database.Database
beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  db.exec(`CREATE TABLE reservations (id INTEGER PRIMARY KEY, bentral_reservation_id TEXT, first_name TEXT, last_name TEXT, door TEXT, check_in TEXT, check_out TEXT, status TEXT);
    INSERT INTO reservations VALUES (1,'TEST-1','Ana','Test','Maple','2027-04-29','2027-05-04','active'),
    (2,'TEST-2','Bine','Test','Pine','2027-05-10','2027-05-13','active'),
    (3,'TEST-3','Cancelled','Test','Pine','2027-05-10','2027-05-13','cancelled'),
    (4,'TEST-4','June','Test','Pine','2027-06-01','2027-06-04','active');`)
  migratePortalVisits(db)
})
afterEach(() => db.close())
it('keeps only reservation/time/id, deduplicates delivery, and counts a new document opening', () => {
  expect(recordPortalVisit(db,1,'first','2027-04-01T10:00:00Z')).toBe(true)
  expect(recordPortalVisit(db,1,'first','2027-04-01T10:01:00Z')).toBe(false)
  expect(recordPortalVisit(db,1,'second','2027-04-02T10:00:00Z')).toBe(true)
  expect((db.prepare('PRAGMA table_info(portal_visits)').all() as {name:string}[]).map(x=>x.name)).toEqual(['id','reservation_id','opening_id','opened_at'])
  const result = portalVisitOverview(db,2027,5)
  expect(result.totalOpenings).toBe(2)
  expect(result.openedReservations).toBe(1)
  expect(result.unopenedReservations).toBe(1)
  expect(result.reservations.map(x=>x.id)).toEqual([1,2])
  expect(result.reservations[0]).toMatchObject({bookingId:'TEST-1',guestName:'Ana Test',door:'Maple',firstOpenedAt:'2027-04-01T10:00:00Z',lastOpenedAt:'2027-04-02T10:00:00Z'})
  expect(reservationPortalVisits(db,1,1,1).map(x=>x.openedAt)).toEqual(['2027-04-01T10:00:00Z'])
})
it('preserves counters across idempotent migrations and removes visits with a deleted reservation', () => {
  recordPortalVisit(db,1,'first')
  migratePortalVisits(db)
  expect(portalVisitOverview(db,2027,5).totalOpenings).toBe(1)
  db.prepare('DELETE FROM reservations WHERE id=1').run()
  expect(reservationPortalVisits(db,1)).toEqual([])
})

it('counts section views and clicks independently from openings and deduplicates action delivery',()=>{
  const view={openingId:'opening',eventId:'view-1',kind:'view' as const,section:'restaurants',action:'view'}
  expect(recordPortalAction(db,1,view)).toBe(true)
  expect(recordPortalAction(db,1,view)).toBe(false)
  recordPortalAction(db,1,{...view,eventId:'view-2'})
  recordPortalAction(db,1,{...view,eventId:'click-1',kind:'click',action:'external_link'})
  const result=portalVisitOverview(db,2027,5)
  expect(result).toMatchObject({totalOpenings:1,totalViews:2,totalClicks:1})
  expect(result.reservations[0]).toMatchObject({views:2,clicks:1})
  expect(result.popular).toContainEqual({kind:'view',section:'restaurants',action:'view',count:2})
  expect(reservationPortalActions(db,1)).toHaveLength(3)
  db.prepare('DELETE FROM reservations WHERE id=1').run()
  expect(reservationPortalActions(db,1)).toHaveLength(0)
})
