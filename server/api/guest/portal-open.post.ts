import { getDb } from '../../db/index'
import { validateGuestToken } from '../../utils/breakfast'
import { recordPortalVisit } from '../../utils/portalVisits'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  // Staff previews must not inflate guest counts, including previews of valid links.
  const session = await getUserSession(event)
  if (session.user) return { recorded: false }
  const body = await readBody(event)
  if (!body || typeof body.token !== 'string' || body.token.length > 200 ||
      typeof body.openingId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.openingId)) {
    throw createError({ statusCode: 400, statusMessage: 'Neveljaven zapis odprtja' })
  }
  const { reservationId } = validateGuestToken(body.token)
  return { recorded: recordPortalVisit(getDb(), reservationId, body.openingId) }
})
