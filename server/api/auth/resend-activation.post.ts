import { setTimeout as delay } from 'node:timers/promises'
import { enforceRateLimit } from '../../utils/rateLimit'
import { getAuthEmailConfig } from '../../utils/authEmail'
import { requestStaffActivation } from '../../utils/activationEmail'
export default defineEventHandler(async event=>{
 enforceRateLimit(event,'resend-activation',5,15*60_000)
 const {email}=await readBody<{email?:string}>(event)
 if(typeof email!=='string' || email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))throw createError({statusCode:400,statusMessage:'Vnesite veljaven e-poštni naslov.'})
 if(!getAuthEmailConfig().configured)throw createError({statusCode:503,statusMessage:'Aktivacijska e-pošta trenutno ni nastavljena. Obrnite se na administratorja.'})
 const deadline=Date.now()+3500
 try {await requestStaffActivation(email.trim().toLowerCase(),String(useRuntimeConfig().public.baseUrl))}
 finally {await delay(Math.max(0,deadline-Date.now()))}
 return {success:true,message:'Če račun čaka na aktivacijo, boste prejeli povezavo. Preverite tudi neželeno pošto. Ponovno zahtevo lahko oddate čez minuto.'}
})
