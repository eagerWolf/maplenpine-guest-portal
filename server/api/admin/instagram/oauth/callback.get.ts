import { consumeInstagramState, exchangeInstagramCode, instagramSettingsPath, requireInstagramOAuth } from '../../../../utils/instagramOAuth'
import { verifyInstagramAccount, instagramLimits, saveInstagramSettings, syncInstagram } from '../../../../utils/instagram'

export default defineEventHandler(async event => {
  requireInstagramOAuth()
  const session = await requireUserSession(event)
  if (session.user.role !== 'admin') throw createError({ statusCode: 403 })
  setHeader(event, 'cache-control', 'no-store')
  setHeader(event, 'referrer-policy', 'no-referrer')
  const query = getQuery(event)
  const finish = (result: string) => sendRedirect(event, `${instagramSettingsPath}?instagram=${result}`, 303)
  if (!consumeInstagramState(event, query.state)) return finish('expired')
  if (query.error === 'access_denied') return finish('cancelled')
  if (typeof query.code !== 'string' || !query.code || query.code.length > 4096) return finish('failed')

  try {
    const token = await exchangeInstagramCode(query.code)
    await verifyInstagramAccount(token)
    const { website, guest } = instagramLimits()
    saveInstagramSettings(token, website, guest)
  } catch {
    return finish('failed')
  }

  try {
    await syncInstagram()
  } catch {
    return finish('import-failed')
  }
  return finish('connected')
})
