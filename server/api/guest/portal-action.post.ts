import { getDb } from '../../db/index'
import { validateGuestToken } from '../../utils/breakfast'
import { recordPortalAction } from '../../utils/portalVisits'
import { portalSections, portalActions } from '../../../shared/portalActivity'
export default defineEventHandler(async event => {
  setResponseHeader(event,'Cache-Control','no-store')
  const session=await getUserSession(event)
  if (session.user) return {recorded:false}
  const body=await readBody(event)
  const uuid=(value:unknown)=>typeof value==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  if (!body || typeof body.token!=='string' || body.token.length>200 || !uuid(body.openingId) || !uuid(body.eventId)
    || !Object.hasOwn(portalSections,body.section) || !['view','click'].includes(body.kind)
    || (body.kind==='view' ? body.action!=='view' : !Object.hasOwn(portalActions,body.action))) throw createError({statusCode:400,statusMessage:'Neveljavna akcija'})
  const {reservationId}=validateGuestToken(body.token)
  return {recorded:recordPortalAction(getDb(),reservationId,body)}
})
