import { getDb } from '../../db/index'
import { portalVisitOverview, reservationPortalVisits, reservationPortalActions } from '../../utils/portalVisits'

export default defineEventHandler(async (event) => {
  const session = await requireUserSession(event)
  if (session.user.role !== 'admin') throw createError({ statusCode: 403, statusMessage: 'Ni dovoljenja' })
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const query = getQuery(event)
  if (query.reservationId !== undefined) {
    const id = Number(query.reservationId)
    const offset = Number(query.offset ?? 0)
    if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(offset) || offset < 0) throw createError({ statusCode: 400, statusMessage: 'Neveljavna rezervacija' })
    return { visits: reservationPortalVisits(getDb(), id, 50, offset), actions: reservationPortalActions(getDb(),id) }
  }
  const year = Number(query.year), month = Number(query.month)
  if (!Number.isInteger(year) || year < 2020 || year > 2100 || !Number.isInteger(month) || month < 1 || month > 12) {
    throw createError({ statusCode: 400, statusMessage: 'Neveljavno obdobje' })
  }
  return portalVisitOverview(getDb(), year, month)
})
