import { getAuthEmailConfig,sendAuthEmail,passwordResetContent } from '../../utils/authEmail'
import { testIsolationEnabled } from '../../utils/servicePolicy'
import { enforceRateLimit } from '../../utils/rateLimit'
export default defineEventHandler(async event=>{
  const session=await requireUserSession(event)
  if(session.user.role!=='admin') throw createError({statusCode:403})
  if(!testIsolationEnabled()) throw createError({statusCode:403,statusMessage:'Ta preizkus je dovoljen samo na testnem portalu.'})
  enforceRateLimit(event,'auth-email-test',3,60*60_000)
  const config=getAuthEmailConfig()
  if(!config.configured || !config.testRecipient) throw createError({statusCode:503,statusMessage:'Testno pošiljanje še ni nastavljeno.'})
  const link=new URL('/forgot-password',String(useRuntimeConfig().public.baseUrl)).href
  const receipt=await sendAuthEmail({to:config.testRecipient,demonstration:true,...passwordResetContent(link,true)})
  return {accepted:true,recipient:config.testRecipient,operationId:receipt.operationId}
})
