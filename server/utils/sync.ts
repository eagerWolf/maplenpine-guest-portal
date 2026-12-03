import { bentralWindow } from '../../shared/bentralWindows'
import { formatInTimeZone } from 'date-fns-tz'
import { getDb, now } from '../db/index'
import type { Reservation } from '../db/index'
import { fetchBentralReservations, parseName } from './bentral'
import type { BentralReservation } from './bentral'
import { buildAccessTimes, buildJobPayload, createJob, getSettings } from './jobs'
import { queueReceptionChange } from './staffNotifications'
import { notifyAdmins, resolveNotification } from './notify'
import { useRuntimeConfig } from '#imports'
import { getSettingValue } from './secretSettings'
import { resolveBentralDoor, validateBentralUnitIds } from './bentralUnits'

function extractPhone(phone: BentralReservation['guest']['phone']): string | null {
  if (!phone) return null
  if (typeof phone === 'string') return phone
  return phone.number ?? null
}

function unitNames(units: Array<{ id: string; name?: string }>): string {
  return units.map(u => u.name ?? '').join(',')
}

type Tier = 'hot' | 'warm' | 'cold' | 'all'

function terminalBentralStatus(status: string): boolean {
  return ['canceled', 'cancelled', 'deleted'].includes(status.trim().toLowerCase())
}

function addDays(date: Date, days: number): string {
  const d = new Date(date)
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

function datesOverlap(from1: string, to1: string, from2: string, to2: string): boolean {
  return from1 <= to2 && from2 <= to1
}

export async function syncBentral(tier: Tier, triggeredBy = 'cron'): Promise<{ fetched: number; inserted: number; updated: number; cancelled: number }> {
  const config = useRuntimeConfig()
  const db = getDb()
  const settings = getSettings()
  const mapleUnitId = String(settings.bentral_unit_id_maple || config.bentralUnitIdMaple || '').trim()
  const pineUnitId = String(settings.bentral_unit_id_pine || config.bentralUnitIdPine || '').trim()
  validateBentralUnitIds(mapleUnitId, pineUnitId)
  const today = new Date(`${formatInTimeZone(new Date(), 'Europe/Ljubljana', 'yyyy-MM-dd')}T12:00:00Z`)
  const hotEnd = addDays(today, 3)
  const oldestCurrent = db.prepare("SELECT MIN(check_in) AS arrival FROM reservations WHERE status = 'active' AND check_out >= ? AND check_in <= ?").get(addDays(today, 0), hotEnd) as { arrival: string | null }
  const window = bentralWindow(tier, addDays(today,0), oldestCurrent.arrival)
  const { from } = window
  // Bentral's `to` filters DEPARTURE, not arrival: omit it so long stays are never excluded.
  const to = undefined

  const dbApiKey = getSettingValue('bentral_api_key')
  const bentralApiKey = dbApiKey || config.bentralApiKey

  let bentralReservations: BentralReservation[]
  try {
    bentralReservations = (await fetchBentralReservations(from, to, bentralApiKey)).filter(res =>
      window.includes(res.arrival, res.departure))
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err)
    console.error(`[sync:${tier}] Bentral fetch error: ${errMsg}`)
    db.prepare(`INSERT INTO audit_log (action, user_email, detail, created_at) VALUES (?, ?, ?, ?)`)
      .run('sync_error', triggeredBy, JSON.stringify({ tier, from, to, error: errMsg }), now())
    await notifyAdmins({
      event: 'sync_error',
      subject: `⚠ Bentral sync napaka — ${tier}`,
      emailHtml: `
        <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px">
          <h2 style="color:#bc4749">Napaka pri Bentral sinhronizaciji</h2>
          <table style="width:100%;border-collapse:collapse">
            <tr><td style="padding:6px 0;color:#888">Tier</td><td style="padding:6px 0;font-weight:600">${tier}</td></tr>
            <tr><td style="padding:6px 0;color:#888">Razpon</td><td style="padding:6px 0">${from} → ${to}</td></tr>
            <tr><td style="padding:6px 0;color:#888">Napaka</td><td style="padding:6px 0;color:#bc4749;font-family:monospace">${errMsg}</td></tr>
          </table>
        </div>
      `,
      whatsappText: `⚠ Bentral sync napaka (${tier})\n${from} → ${to}\n${errMsg}`,
    }).catch(() => {})
    throw createError({ statusCode: 502, statusMessage: 'Bentral sinhronizacija ni uspela. Preverite povezavo in dnevnik sinhronizacije.' })
  }

  await resolveNotification('sync_error', `⚠ Bentral sync napaka — ${tier}`, `Bentral sinhronizacija (${tier}) ponovno deluje.`).catch(() => {})

  let inserted = 0
  let updated = 0
  let cancelled = 0

  // Group by guest name to detect multi-door overlaps
  const byGuest = new Map<string, { maple?: BentralReservation; pine?: BentralReservation }>()
  for (const res of bentralReservations) {
    if (terminalBentralStatus(res.status) || !resolveBentralDoor(res.units, mapleUnitId, pineUnitId)) continue
    const key = res.guest.name.toLowerCase().trim()
    const entry = byGuest.get(key) ?? {}
    const unitIds = res.units.map(u => u.id)
    if (unitIds.includes(mapleUnitId)) entry.maple = res
    if (unitIds.includes(pineUnitId)) entry.pine = res
    byGuest.set(key, entry)
  }

  // Build resolved list: multi-door pairs merged into one entry
  const processedBentralIds = new Set<string>()

  for (const [, entry] of byGuest) {
    const { maple, pine } = entry

    if (maple && pine && datesOverlap(maple.arrival, maple.departure, pine.arrival, pine.departure)) {
      processedBentralIds.add(pine.id)
      const action = await processReservation(maple, 'Maple,Pine', settings, pine)
      if (action === 'insert') inserted++
      else if (action === 'update') updated++
      else if (action === 'cancel') cancelled++
    } else {
      if (maple) {
        const action = await processReservation(maple, 'Maple', settings)
        if (action === 'insert') inserted++
        else if (action === 'update') updated++
        else if (action === 'cancel') cancelled++
      }
      if (pine) {
        const action = await processReservation(pine, 'Pine', settings)
        if (action === 'insert') inserted++
        else if (action === 'update') updated++
        else if (action === 'cancel') cancelled++
      }
    }
  }

  // Process any reservations not grouped by the guest map
  for (const res of bentralReservations) {
    if (processedBentralIds.has(res.id)) continue
    const door = resolveBentralDoor(res.units, mapleUnitId, pineUnitId)
    if (!door) {
      db.prepare('INSERT INTO audit_log (action, user_email, detail, created_at) VALUES (?, ?, ?, ?)')
        .run('sync_unmapped_unit', triggeredBy, JSON.stringify({ reservationId: res.id, unitIds: res.units.map(unit => unit.id) }), now())
      continue
    }

    const key = res.guest.name.toLowerCase().trim()
    const entry = byGuest.get(key)
    if (entry?.maple?.id === res.id || entry?.pine?.id === res.id) continue

    const action = await processReservation(res, door, settings)
    if (action === 'insert') inserted++
    else if (action === 'update') updated++
    else if (action === 'cancel') cancelled++
  }

  db.prepare(`INSERT INTO audit_log (action, user_email, detail, created_at) VALUES (?, ?, ?, ?)`)
    .run('sync_run', triggeredBy, JSON.stringify({ tier, from, to, fetched: bentralReservations.length, inserted, updated, cancelled }), now())

  if (tier === 'all') {
    db.prepare('INSERT INTO app_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at')
      .run('bentral_sync_last_success', String(Date.now()), now())
  }
  console.log(`[sync:${tier}] Done — fetched ${bentralReservations.length}, inserted ${inserted}, updated ${updated}, cancelled ${cancelled}`)
  return { fetched: bentralReservations.length, inserted, updated, cancelled }
}

type SyncAction = 'insert' | 'update' | 'cancel' | 'skip'

async function processReservation(
  br: BentralReservation,
  door: string,
  settings: Record<string, string>,
  pairedRes?: BentralReservation,
): Promise<SyncAction> {
  const db = getDb()
  const { firstName, lastName } = parseName(br.guest.name)

  const existing = db.prepare(
    'SELECT * FROM reservations WHERE bentral_reservation_id = ?',
  ).get(br.id) as Reservation | undefined

  const effectiveUpdated = pairedRes && pairedRes.updated > br.updated ? pairedRes.updated : br.updated

  // Handle terminal states before the unchanged-timestamp shortcut and apartment pairing.
  // Old imports may already have stored `deleted` as active with the same timestamp.
  if (terminalBentralStatus(br.status)) {
    if (!existing || existing.status === 'cancelled') return 'skip'
    db.transaction(() => {
      const dispatched = db.prepare("SELECT 1 FROM jobs WHERE reservation_id = ? AND action IN ('insert', 'update') AND status IN ('in_progress', 'completed', 'failed') LIMIT 1").get(existing.id)
      db.prepare("UPDATE reservations SET status = 'cancelled', bentral_status = ?, bentral_updated_at = ?, updated_at = ? WHERE id = ?")
        .run(br.status, effectiveUpdated, now(), existing.id)
      db.prepare('DELETE FROM guest_tokens WHERE reservation_id = ?').run(existing.id)
      db.prepare("UPDATE jobs SET status = 'superseded', reason = 'Bentral rezervacija je izbrisana ali odpovedana', updated_at = ? WHERE reservation_id = ? AND action IN ('insert', 'update') AND status IN ('pending', 'failed')")
        .run(now(), existing.id)
      if (existing.pin || dispatched) createJob(existing.id, 'cancel', buildJobPayload(existing, 'cancel'), 'bentral_sync')
    })()
    queueReceptionChange(existing, { ...existing, status: 'cancelled', updated_at: effectiveUpdated })
    return 'cancel'
  }

  if (existing && existing.door !== door) {
    queueReceptionChange(existing,{...existing,door,updated_at:effectiveUpdated})
    await notifyAdmins({event:'sync_error',subject:`Neskladje apartmaja rezervacije ${existing.id}`,emailHtml:'<p>Preverite apartma in eKey dostop.</p>',whatsappText:`Rezervacija ${existing.id}: Bentral navaja ${door}, shranjeni dostop pa ${existing.door}. Potreben je ročni pregled dostopa.`}).catch(() => {})
    throw new Error('Reservation apartment differs from its saved eKey access. Reconcile the access before syncing this reservation.')
  }

  if (existing && existing.bentral_updated_at === effectiveUpdated) {
    return 'skip'
  }

  const bentralStatus = br.status
  const bentralArrival = br.arrival
  const bentralDeparture = pairedRes
    ? (pairedRes.departure > br.departure ? pairedRes.departure : br.departure)
    : br.departure
  const bentralUnitId = br.units.map(u => u.id).join(',')
  const bentralUnitName = unitNames(br.units)
  const bentralCreatedAt = br.created ?? null
  const pairedUnitId = pairedRes ? pairedRes.units.map(u => u.id).join(',') : null
  const pairedUnitName = pairedRes ? unitNames(pairedRes.units) : null
  const pairedReservationId = pairedRes?.id ?? null
  const { validFrom, validUntil } = buildAccessTimes(bentralArrival, bentralDeparture, settings)

  if (!existing) {

    const ts = now()
    const guestCount = br.persons ?? null
    const guestLang = br.guest.lang ?? null
    const insertResult = db.prepare(`
      INSERT INTO reservations (
        bentral_reservation_id, door, first_name, last_name, check_in, check_out,
        status, access_valid_from, access_valid_until,
        guest_count, guest_email, guest_phone, guest_lang,
        bentral_arrival, bentral_departure, bentral_status,
        bentral_unit_id, bentral_unit_name, bentral_updated_at, bentral_created_at,
        bentral_paired_reservation_id, bentral_paired_unit_id, bentral_paired_unit_name,
        created_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      br.id, door, firstName, lastName, bentralArrival, bentralDeparture,
      'active', validFrom, validUntil,
      guestCount, br.guest.email ?? null, extractPhone(br.guest.phone), guestLang,
      bentralArrival, bentralDeparture, bentralStatus,
      bentralUnitId, bentralUnitName, effectiveUpdated, bentralCreatedAt,
      pairedReservationId, pairedUnitId, pairedUnitName,
      ts, ts,
    )

    const reservationId = insertResult.lastInsertRowid as number
    const payload = buildJobPayload(
      { ...{ id: reservationId, bentral_reservation_id: br.id, door, first_name: firstName, last_name: lastName, access_valid_from: validFrom, access_valid_until: validUntil } } as Reservation,
      'insert',
    )
    createJob(reservationId, 'insert', payload, 'bentral_sync')
    return 'insert'
  }

  const dateChanged = existing.bentral_arrival !== bentralArrival || existing.bentral_departure !== bentralDeparture
  const countChanged = br.persons !== undefined && existing.guest_count !== br.persons

  db.prepare(`
    UPDATE reservations SET
      bentral_arrival = ?, bentral_departure = ?, bentral_status = ?,
      bentral_unit_id = ?, bentral_unit_name = ?,
      bentral_updated_at = ?, bentral_created_at = ?,
      bentral_paired_reservation_id = ?, bentral_paired_unit_id = ?, bentral_paired_unit_name = ?,
      updated_at = ?
    WHERE id = ?
  `).run(
    bentralArrival, bentralDeparture, bentralStatus,
    bentralUnitId, bentralUnitName,
    effectiveUpdated, bentralCreatedAt,
    pairedReservationId, pairedUnitId, pairedUnitName,
    now(), existing.id,
  )

  if (countChanged) db.prepare('UPDATE reservations SET guest_count=? WHERE id=?').run(br.persons,existing.id)

  if (dateChanged) {
    const { validFrom: newFrom, validUntil: newUntil } = buildAccessTimes(bentralArrival, bentralDeparture, settings)
    db.prepare(`
      UPDATE reservations SET
        check_in = ?, check_out = ?, access_valid_from = ?, access_valid_until = ?, updated_at = ?
      WHERE id = ?
    `).run(bentralArrival, bentralDeparture, newFrom, newUntil, now(), existing.id)
    const updatedRes = { ...existing, door, access_valid_from: newFrom, access_valid_until: newUntil }
    const payload = buildJobPayload(updatedRes, 'update')
    createJob(existing.id, 'update', payload, 'bentral_sync')
    queueReceptionChange(existing, { ...existing, check_in: bentralArrival, check_out: bentralDeparture, guest_count: br.persons ?? existing.guest_count, updated_at: effectiveUpdated })
    return 'update'
  }

  if (countChanged) queueReceptionChange(existing, { ...existing, guest_count: br.persons!, updated_at: effectiveUpdated })
  return 'skip'
}

export async function processBentralWebhookReservation(br: BentralReservation): Promise<SyncAction> {
  const config = useRuntimeConfig()
  const settings = getSettings()
  const mapleUnitId = String(settings.bentral_unit_id_maple || config.bentralUnitIdMaple || '').trim()
  const pineUnitId = String(settings.bentral_unit_id_pine || config.bentralUnitIdPine || '').trim()
  const door = resolveBentralDoor(br.units, mapleUnitId, pineUnitId)
  if (!door) return 'skip'
  return processReservation(br, door, settings)
}
