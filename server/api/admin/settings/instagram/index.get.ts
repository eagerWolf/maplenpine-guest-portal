import { instagramOAuthAvailable, instagramOAuthConfigured } from '../../../../utils/instagramOAuth'
import { instagramStatus } from '../../../../utils/instagram'

export default defineEventHandler(async event => {
  const session = await requireUserSession(event)
  if (session.user.role !== 'admin') throw createError({ statusCode: 403 })
  setHeader(event, 'cache-control', 'no-store')
  return { ...instagramStatus(), oauthAvailable: instagramOAuthAvailable(), oauthConfigured: instagramOAuthConfigured() }
})
