import { instagramFeed, instagramLimits } from '../../utils/instagram'
import { validateGuestToken, isAdminGuestPreview } from '../../utils/breakfast'

export default defineEventHandler(async event => {
  const { token } = getQuery(event)
  if (typeof token !== 'string' || !token) throw createError({ statusCode: 400, statusMessage: 'Manjka token' })
  validateGuestToken(token, await isAdminGuestPreview(event))
  setHeader(event, 'cache-control', 'private, no-store')
  const { profileUrl, posts } = instagramFeed()
  return { profileUrl, posts: posts.slice(0, instagramLimits().guest) }
})
