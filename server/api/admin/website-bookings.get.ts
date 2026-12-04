import { getDb } from '../../db/index'
import { websiteBookingOverview } from '../../utils/websiteBookings'
export default defineEventHandler(async event => {
  const session = await requireUserSession(event)
  if (session.user.role !== 'admin') throw createError({statusCode:403,statusMessage:'Ni dovoljenja'})
  setResponseHeader(event,'Cache-Control','no-store')
  const query = getQuery(event), year = Number(query.year), month = Number(query.month), offset = Number(query.offset || 0)
  if (!Number.isInteger(year) || year<2020 || year>2100 || !Number.isInteger(month) || month<1 || month>12 || !Number.isSafeInteger(offset) || offset<0) throw createError({statusCode:400,statusMessage:'Neveljavno obdobje'})
  return websiteBookingOverview(getDb(),year,month,offset)
})
