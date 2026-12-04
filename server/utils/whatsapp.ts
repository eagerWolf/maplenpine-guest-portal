import { createDelivery, updateDelivery } from './whatsappDelivery'
import { testIsolationEnabled, messagingEnabled, workerAlertsEnabled } from './servicePolicy'
import { useRuntimeConfig } from '#imports'
import { getDb } from '../db/index'
import { decodeSetting } from './secretSettings'

interface WhatsAppProvider {
  send(to: string, message: string): Promise<{deliveryId:string}|void>
}

function normalizePhone(phone: string): string {
  const cleaned = phone.replace(/\s+/g, '')
  return cleaned.startsWith('+') ? cleaned : `+${cleaned}`
}

class StubProvider implements WhatsAppProvider {
  async send(to: string, message: string): Promise<void> {
    throw new Error('WhatsApp delivery is disabled or not configured')
  }
}

class TwilioProvider implements WhatsAppProvider {
  constructor(
    private accountSid: string,
    private authToken: string,
    private from: string,
    private contentSid: string,
    private shortTemplate = false,
  ) {}

  async send(to: string, message: string): Promise<{deliveryId:string}> {
    const url = `https://api.twilio.com/2010-04-01/Accounts/${this.accountSid}/Messages.json`
    const body = new URLSearchParams({
      From: `whatsapp:${this.from}`,
      To: `whatsapp:${normalizePhone(to)}`,
    })
    if (this.contentSid) {
      const lines = message.split('\n').filter(Boolean)
      const link = lines.find(line => /^https?:\/\//.test(line)) || String(useRuntimeConfig().public.baseUrl)
      body.set('ContentSid',this.contentSid)
      body.set('ContentVariables',JSON.stringify({
        '1':lines[0] || 'Obvestilo',
        '2':lines.slice(1).filter(line => line !== link).join(' · ') || 'Preverite portal za podrobnosti.',
        '3':link,
      }))
      if(this.shortTemplate) body.set('ContentVariables',JSON.stringify({'1':lines[0] || 'sprememba stanja'}))
    } else {
      throw new Error('Za samodejna WhatsApp obvestila nastavite odobreni Twilio Content SID.')
    }
    const deliveryId=createDelivery(this.accountSid)
    const callback=new URL('/api/webhook/twilio-status',String(useRuntimeConfig().public.baseUrl))
    if(callback.protocol!=='https:') throw new Error('Dostavna potrdila zahtevajo HTTPS naslov portala')
    callback.searchParams.set('dispatch',deliveryId)
    body.set('StatusCallback',callback.href)
    let res:Response
    try { res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + Buffer.from(`${this.accountSid}:${this.authToken}`).toString('base64'),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
      signal: AbortSignal.timeout(30000),
    })
    } catch {
      getDb().prepare("UPDATE whatsapp_deliveries SET status='unknown',updated_at=? WHERE id=? AND message_sid IS NULL").run(new Date().toISOString(),deliveryId)
      throw Object.assign(new Error('Izid oddaje Twiliu ni znan; pred ponovitvijo preverite ponudnika.'),{deliveryId})
    }
    if (!res.ok) {
      getDb().prepare("UPDATE whatsapp_deliveries SET status='failed',updated_at=? WHERE id=?").run(new Date().toISOString(),deliveryId)
      throw Object.assign(new Error(`Twilio je zavrnil zahtevo (HTTP ${res.status})`),{deliveryId})
    }
    try {
      const result=await res.json() as {sid:string;status:string;error_code?:number}
      if(!updateDelivery(getDb(),deliveryId,this.accountSid,result.sid,result.status || 'accepted',result.error_code?String(result.error_code):null)) throw new Error('Invalid Twilio receipt')
    } catch {
      throw Object.assign(new Error('Oddaja Twiliu je sprejeta, dostavno potrdilo še ni potrjeno. Ne pošiljajte ponovno.'),{deliveryId})
    }
    return {deliveryId}
  }
}

class WebhookProvider implements WhatsAppProvider {
  constructor(private webhookUrl: string) {}

  async send(to: string, message: string): Promise<void> {
    const res = await fetch(this.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: normalizePhone(to), message }),
      signal: AbortSignal.timeout(30000),
    })
    if (!res.ok) {
      throw new Error(`Webhook error ${res.status}: ${await res.text()}`)
    }
  }
}

export function getWhatsAppProvider(options: { manualTest?: boolean; workerAlert?: boolean; serviceNotice?:boolean } = {}): WhatsAppProvider {
  if (testIsolationEnabled()) return new StubProvider()
  if (!options.manualTest && !(options.workerAlert && workerAlertsEnabled()) && !messagingEnabled()) return new StubProvider()
  const twilio = getTwilioConfig(options)

  if (twilio.configured) {
    return new TwilioProvider(twilio.accountSid, twilio.authToken, twilio.whatsappFrom, twilio.staffContentSid, Boolean((options.workerAlert || options.serviceNotice) && twilio.workerContentSid))
  }

  const config = useRuntimeConfig()

  const provider = (config.whatsappProvider as string) || 'stub'
  if (provider === 'webhook' && config.whatsappWebhookUrl) {
    return new WebhookProvider(config.whatsappWebhookUrl as string)
  }
  return new StubProvider()
}

export function getTwilioConfig(options: { manualTest?: boolean; workerAlert?: boolean; serviceNotice?:boolean } = {}): {
  accountSid: string
  authToken: string
  whatsappFrom: string
  configured: boolean
  staffContentSid: string
  workerContentSid?:string
} {
  if (!options.manualTest && !(options.workerAlert && workerAlertsEnabled()) && !messagingEnabled()) return { accountSid: '', authToken: '', whatsappFrom: '', configured: false, staffContentSid: '' }
  const config = useRuntimeConfig()

  const db = getDb()
  const rows = db.prepare(
    `SELECT key, value FROM app_settings WHERE key IN ('twilio_account_sid', 'twilio_auth_token', 'twilio_whatsapp_from', 'twilio_staff_content_sid', 'twilio_system_content_sid', 'twilio_worker_content_sid')`,
  ).all() as Array<{ key: string; value: string }>
  const dbSettings = Object.fromEntries(rows.map(r => [r.key, decodeSetting(r.key, r.value)]))

  const accountSid = dbSettings.twilio_account_sid || (config.twilioAccountSid as string)
  const authToken = dbSettings.twilio_auth_token || (config.twilioAuthToken as string)
  const whatsappFrom = dbSettings.twilio_whatsapp_from || (config.twilioWhatsappFrom as string)

  return {
    accountSid,
    authToken,
    whatsappFrom,
    staffContentSid: ((options.workerAlert || options.serviceNotice) && (dbSettings.twilio_worker_content_sid || dbSettings.twilio_system_content_sid)) || dbSettings.twilio_staff_content_sid || '',
    workerContentSid:dbSettings.twilio_worker_content_sid,
    configured: Boolean(accountSid && authToken && whatsappFrom),
  }
}
