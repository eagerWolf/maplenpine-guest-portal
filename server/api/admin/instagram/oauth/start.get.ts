import { beginInstagramOAuth, instagramOAuthConfigured, requireInstagramOAuth } from '../../../../utils/instagramOAuth'

export default defineEventHandler(async event => {
  requireInstagramOAuth()
  const session = await requireUserSession(event)
  if (session.user.role !== 'admin') throw createError({ statusCode: 403 })
  if (!instagramOAuthConfigured()) throw createError({ statusCode: 409, message: 'Najprej shrani Instagram App Secret.' })
  setHeader(event, 'cache-control', 'no-store')
  return sendRedirect(event, beginInstagramOAuth(event), 303)
})
