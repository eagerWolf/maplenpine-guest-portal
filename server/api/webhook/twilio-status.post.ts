import twilio from 'twilio'
import { getTwilioConfig } from '../../utils/whatsapp'
import { getDb } from '../../db/index'
import { updateDelivery } from '../../utils/whatsappDelivery'
export default defineEventHandler(async event=>{
  setResponseHeader(event,'Cache-Control','no-store')
  const contentType=getHeader(event,'content-type') || ''
  if(!contentType.startsWith('application/x-www-form-urlencoded')) throw createError({statusCode:415})
  const body=await readBody<Record<string,string>>(event)
  if(!body || Object.values(body).some(v=>typeof v!=='string')) throw createError({statusCode:400})
  const config=getTwilioConfig({manualTest:true})
  const requestUrl=getRequestURL(event)
  // The trusted configured public origin, never an attacker-supplied Host header.
  const url=new URL(requestUrl.pathname+requestUrl.search,String(useRuntimeConfig().public.baseUrl))
  if(!config.authToken || body.AccountSid!==config.accountSid || !twilio.validateRequest(config.authToken,getHeader(event,'x-twilio-signature') || '',url.href,body)) throw createError({statusCode:403})
  const id=requestUrl.searchParams.get('dispatch') || ''
  if(!/^[a-f0-9-]{36}$/.test(id)) throw createError({statusCode:400})
  const ok=updateDelivery(getDb(),id,body.AccountSid!,body.MessageSid!,body.MessageStatus!,body.ErrorCode || null)
  if(!ok) throw createError({statusCode:400})
  setResponseStatus(event,204)
  return null
})
