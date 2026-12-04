import { sendingFlag,sendingSetting } from './sendingSettings'
import { getDb } from '../db/index'
import { getTwilioConfig } from './whatsapp'
import { getSettingValue } from './secretSettings'
import { testIsolationEnabled } from './servicePolicy'

// Dedicated account activation/password-reset transport. Enabling it never enables staff/guest notification mail.
export function getAuthEmailConfig() {
  const enabled=sendingFlag('notify_auth_email_enabled')
  const testRecipient=sendingSetting('notify_test_email_to',process.env.PORTAL_TEST_AUTH_EMAIL_TO || '').trim().toLowerCase()
  const from=getSettingValue('auth_email_from') || process.env.PORTAL_AUTH_EMAIL_FROM || 'portal@maplenpine.com'
  if(!enabled || (testIsolationEnabled() && !testRecipient)) return {configured:false,from,accountSid:'',authToken:'',testRecipient}
  const credentials=getTwilioConfig({manualTest:true})
  return {configured:Boolean(credentials.accountSid && credentials.authToken && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(from)),from,accountSid:credentials.accountSid,authToken:credentials.authToken,testRecipient}
}
export function passwordResetContent(link:string,demonstration=false) {
  const safe=link.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  const subject=demonstration?'Preizkus pošte — Maple & Pine Portal':'Ponastavitev gesla — Maple & Pine Portal'
  const introduction=demonstration?'To je dogovorjeno testno sporočilo. Pošiljanje pošte portala deluje. Gesla nismo spreminjali.':'Prejeli smo zahtevo za ponastavitev gesla vašega računa v portalu.'
  const button=demonstration?'Odpri testni portal':'Ponastavi geslo'
  const footer=demonstration?'To ni povezava za ponastavitev gesla. Produkcijski portal še ni posodobljen.':'Povezava velja 30 minut in je za enkratno uporabo. Če zahteve niste poslali vi, sporočilo prezrite; vaše geslo ostane nespremenjeno.'
  return {subject,html:`<html lang="sl"><body style="margin:0;background:#f5f5f4;color:#292524;font-family:Arial,sans-serif"><div style="max-width:520px;margin:32px auto;background:#fff;border:1px solid #e7e5e4;border-radius:12px;padding:32px"><div style="font-size:20px;font-weight:bold;color:#315b49">Maple &amp; Pine</div><h1 style="font-size:22px;margin-top:24px">${demonstration?'Preizkus e-pošte':'Ponastavitev gesla'}</h1><p style="line-height:1.6">${introduction}</p><p style="margin:28px 0"><a clicktracking="off" href="${safe}" style="display:inline-block;background:#315b49;color:white;padding:13px 20px;border-radius:7px;text-decoration:none">${button}</a></p><p style="font-size:13px;line-height:1.6;color:#78716c">${footer}</p><hr style="border:0;border-top:1px solid #e7e5e4;margin-top:28px"><p style="font-size:12px;color:#78716c">Maple &amp; Pine Apartments · Bled</p></div></body></html>`,text:`Maple & Pine Portal\n\n${introduction}\n\n${button}: ${link}\n\n${footer}`}
}
export async function sendAuthEmail(opts:{to:string;subject:string;html:string;text?:string;timeoutMs?:number;demonstration?:boolean;purpose?:'activation'}) {
  const config=getAuthEmailConfig()
  const recipient=opts.to.trim().toLowerCase()
  if(!config.configured) throw new Error('E-pošta za aktivacijo in ponastavitev gesla ni omogočena ali nastavljena.')
  if(testIsolationEnabled() && recipient!==config.testRecipient) throw new Error('Testna pošta je omejena na dogovorjeni naslov.')
  let operationId:string|undefined
  let failure:string|undefined
  try {
    const response=await fetch('https://comms.twilio.com/v1/Emails',{
      method:'POST',signal:AbortSignal.timeout(opts.timeoutMs || 10000),
      headers:{Authorization:'Basic '+Buffer.from(config.accountSid+':'+config.authToken).toString('base64'),'Content-Type':'application/json'},
      body:JSON.stringify({from:{address:config.from,name:'Maple & Pine Portal'},to:[{address:recipient}],content:{subject:opts.subject,html:opts.html,...(opts.text?{text:opts.text}:{})}}),
    })
    if(response.status!==202) {failure='Twilio Email HTTP '+response.status;throw new Error(failure)}
    const receipt=await response.json() as {operationId?:string}
    if(typeof receipt.operationId!=='string' || !/^comms_operation_[a-z0-9_-]+$/i.test(receipt.operationId)) throw new Error('Neveljavno potrdilo sprejema e-pošte.')
    operationId=receipt.operationId
    return {operationId,status:'accepted' as const}
  } catch(error) {
    failure=failure || 'Izid oddaje e-pošte ni potrjen; brez samodejne ponovitve.'
    throw Object.assign(new Error(failure),{deliveryUnknown:!failure.startsWith('Twilio Email HTTP')})
  } finally {
    // Never persist a reset link/token or provider credentials in notification logs.
    try {getDb().prepare('INSERT INTO notification_log(channel,event_type,recipient,subject,body,status,error,created_at) VALUES(?,?,?,?,?,?,?,?)')
      .run('email',opts.purpose==='activation'?'account_activation':opts.demonstration?'test_password_reset':'password_reset',recipient,opts.subject,operationId?JSON.stringify({operationId}):'Brez vsebine povezave',operationId?'accepted':failure?.startsWith('Twilio Email HTTP')?'failed':'unknown',failure || null,new Date().toISOString())}
    catch {console.error('[auth-email] Delivery log unavailable')}
  }
}
