import { instagramStatus, instagramSyncEnabled, syncInstagram } from '../../../utils/instagram'

export default defineEventHandler(async event => {
  const session = await requireUserSession(event)
  if (session.user.role !== 'admin') throw createError({ statusCode: 403 })
  if (!instagramSyncEnabled()) throw createError({ statusCode: 503, statusMessage: 'Sinhronizacija je v testnem okolju izključena.' })
  if (!instagramStatus().configured) throw createError({ statusCode: 409, statusMessage: 'Najprej shrani Instagramov žeton.' })
  try {
    await syncInstagram()
  } catch {
    throw createError({ statusCode: 502, message: instagramStatus().error || 'Osveževanje Instagrama ni uspelo.' })
  }
  return instagramStatus()
})
