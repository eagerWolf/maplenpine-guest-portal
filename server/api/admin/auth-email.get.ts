import { getAuthEmailConfig } from '../../utils/authEmail'
import { testIsolationEnabled } from '../../utils/servicePolicy'
export default defineEventHandler(async event=>{
  const session=await requireUserSession(event)
  if(session.user.role!=='admin') throw createError({statusCode:403})
  setResponseHeader(event,'Cache-Control','no-store')
  const config=getAuthEmailConfig()
  return {configured:config.configured,from:config.from,provider:'Twilio Email',testMode:testIsolationEnabled(),testRecipient:config.testRecipient}
})
