import { instagramOAuthAvailable, instagramOAuthConfigured, requireInstagramOAuth, setInstagramAppSecret } from '../../../../utils/instagramOAuth'
import { instagramStatus, saveInstagramSettings } from '../../../../utils/instagram'

export default defineEventHandler(async event => {
  const session = await requireUserSession(event)
  if (session.user.role !== 'admin') throw createError({ statusCode: 403 })
  const body = await readBody<{ token?: string; appSecret?: string; website: number; guest: number }>(event)
  const { website, guest } = body ?? {}
  if (![website, guest].every(limit => Number.isInteger(limit) && limit >= 0 && limit <= 12)) {
    throw createError({ statusCode: 400, statusMessage: 'Število objav mora biti celo število od 0 do 12.' })
  }
  if (body.token !== undefined && (typeof body.token !== 'string' || body.token.trim().length > 4096 || !/^[A-Za-z0-9_-]*$/.test(body.token.trim()))) {
    throw createError({ statusCode: 400, statusMessage: 'Neveljaven Instagramov žeton.' })
  }
  if (body.appSecret !== undefined) {
    requireInstagramOAuth()
    if (typeof body.appSecret !== 'string' || !/^[a-fA-F0-9]{32}$/.test(body.appSecret.trim())) {
      throw createError({ statusCode: 400, message: 'Neveljaven Instagram App Secret.' })
    }
  }
  saveInstagramSettings(body.token?.trim(), website, guest)
  if (body.appSecret) setInstagramAppSecret(body.appSecret.trim())
  return { ...instagramStatus(), oauthAvailable: instagramOAuthAvailable(), oauthConfigured: instagramOAuthConfigured() }
})
