import { fromZonedTime, formatInTimeZone } from 'date-fns-tz'
import { accessOperator } from '../../../../utils/pinRequesterNotification'
import { getDb, now } from '../../../../db/index'
import type { Reservation } from '../../../../db/index'
import { buildJobPayload, createJob } from '../../../../utils/jobs'

function normalise(raw: string | undefined): string | null {
  if (typeof raw!=='string' || !raw) return null
  const v = raw.replace('T', ' ').trim()
  if(!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(v))return null
  const parsed=fromZonedTime(v,'Europe/Ljubljana')
  return Number.isFinite(parsed.getTime()) && formatInTimeZone(parsed,'Europe/Ljubljana','yyyy-MM-dd HH:mm')===v ? v : null
}

export default defineEventHandler(async (event) => {
  const session = await requireUserSession(event)
  if (!accessOperator(session.user.id)) {
    throw createError({ statusCode: 403, statusMessage: 'Ni dovoljenja' })
  }

  const id = getRouterParam(event, 'id')
  const body = await readBody<{ accessValidFrom?: string; accessValidUntil?: string }>(event)

  const accessValidFrom = normalise(body.accessValidFrom)
  const accessValidUntil = normalise(body.accessValidUntil)

  if((body.accessValidFrom!==undefined && !accessValidFrom) || (body.accessValidUntil!==undefined && !accessValidUntil)) throw createError({statusCode:400,statusMessage:'Vnesite veljaven datum in uro dostopa.'})
  if (!accessValidFrom && !accessValidUntil) {
    throw createError({ statusCode: 400, statusMessage: 'Ni podanih vrednosti za spremembo' })
  }

  const db = getDb()
  const reservation = db.prepare('SELECT * FROM reservations WHERE id = ?').get(id) as Reservation | undefined

  if (!reservation) {
    throw createError({ statusCode: 404, statusMessage: 'Rezervacija ni najdena' })
  }
  if (reservation.status === 'cancelled') {
    throw createError({ statusCode: 400, statusMessage: 'Rezervacija je preklicana' })
  }

  if(db.prepare("SELECT id FROM jobs WHERE reservation_id=? AND status IN ('pending','in_progress') AND (json_extract(payload,'$._requestedByUserId') IS NOT NULL OR json_extract(payload,'$._replacePinAfterCancel')=1 OR json_extract(payload,'$._pinReplaced')=1) LIMIT 1").get(reservation.id)) throw createError({statusCode:409,statusMessage:'Menjava PIN-a še ni zaključena. Pred spremembo časa počakajte na potrditev.'})
  const nextFrom=accessValidFrom || reservation.access_valid_from
  const nextUntil=accessValidUntil || reservation.access_valid_until
  if(!nextFrom || !nextUntil || nextFrom>=nextUntil)throw createError({statusCode:400,statusMessage:'Konec dostopa mora biti po začetku dostopa.'})

  // Build the partial update
  const updates: string[] = []
  const params: (string | number)[] = []

  if (accessValidFrom) { updates.push('access_valid_from = ?'); params.push(accessValidFrom) }
  if (accessValidUntil) { updates.push('access_valid_until = ?'); params.push(accessValidUntil) }
  updates.push('updated_at = ?'); params.push(now())
  params.push(reservation.id)

  db.prepare(`UPDATE reservations SET ${updates.join(', ')} WHERE id = ?`).run(...params)

  const updated = {
    ...reservation,
    ...(accessValidFrom ? { access_valid_from: accessValidFrom } : {}),
    ...(accessValidUntil ? { access_valid_until: accessValidUntil } : {}),
  }
  const payload = buildJobPayload(updated, 'update')
  const triggeredBy = `staff:${session.user.email}`
  createJob(reservation.id, 'update', payload, triggeredBy)

  db.prepare(`
    INSERT INTO audit_log (user_id, user_email, action, detail, created_at)
    VALUES (?, ?, 'extend_access', ?, ?)
  `).run(
    session.user.id,
    session.user.email,
    JSON.stringify({
      reservation_id: reservation.id,
      name: `${reservation.first_name} ${reservation.last_name}`,
      ...(accessValidFrom ? { newFrom: accessValidFrom } : {}),
      ...(accessValidUntil ? { newUntil: accessValidUntil } : {}),
    }),
    now(),
  )

  return { success: true, accessValidFrom, accessValidUntil }
})
