import { getDb } from '../../db/index'
import { getAuthEmailConfig, sendAuthEmail, passwordResetContent } from '../../utils/authEmail'
import { createPasswordReset, resetTokenHash } from '../../utils/passwordReset'
import { enforceRateLimit } from '../../utils/rateLimit'
import { setTimeout as delay } from 'node:timers/promises'

export default defineEventHandler(async (event) => {
  enforceRateLimit(event,'forgot-password',5,15*60_000)
  const { email } = await readBody<{email?:string}>(event)
  if (typeof email !== 'string' || email.length > 254 || !email.includes('@')) throw createError({statusCode:400,statusMessage:'Vnesite veljaven e-poštni naslov.'})
  const mail = getAuthEmailConfig()
  if (!mail.configured) throw createError({statusCode:503,statusMessage:'Obnova po e-pošti trenutno ni nastavljena. Obrnite se na administratorja.'})
  const responseAt = Date.now()+2000
  const normalized = email.trim().toLowerCase()
  const user = getDb().prepare('SELECT id FROM users WHERE email=? AND active != 0 AND portal_access != 0 AND password_hash IS NOT NULL').get(normalized) as {id:number}|undefined
  if (user) {
    const token = createPasswordReset(user.id)
    const url = new URL('/reset-password',String(useRuntimeConfig().public.baseUrl))
    url.hash = token
    try {
      await sendAuthEmail({to:normalized,timeoutMs:1500,...passwordResetContent(url.href)})
    } catch(error) {
      // A transport timeout can happen after acceptance. Keep the one-time link valid
      // for its normal 30 minutes if the message might already be on its way.
      if(!(error && typeof error==='object' && 'deliveryUnknown' in error && error.deliveryUnknown)) getDb().prepare('DELETE FROM password_reset_tokens WHERE token_hash=?').run(resetTokenHash(token))
      console.error('[password-reset] Email delivery failed')
    }
  }
  await delay(Math.max(0,responseAt-Date.now()))
  return {success:true,message:'Če račun obstaja in je aktiven, boste prejeli povezavo za ponastavitev gesla.'}
})
