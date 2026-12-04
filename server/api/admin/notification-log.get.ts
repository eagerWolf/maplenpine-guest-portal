import { getDb } from '../../db/index'

export default defineEventHandler(async (event) => {
  const session = await requireUserSession(event)
  if (session.user.role !== 'admin') {
    throw createError({ statusCode: 403, statusMessage: 'Ni dovoljenja' })
  }

  const { limit = '100', offset = '0', event_type, channel, status } = getQuery(event) as {
    limit?: string
    offset?: string
    event_type?: string
    channel?: string
    status?: string
  }

  const db = getDb()

  const conditions: string[] = []
  const params: unknown[] = []

  if (event_type) { conditions.push('event_type = ?'); params.push(event_type) }
  if (channel) { conditions.push('channel = ?'); params.push(channel) }
  if (status) { conditions.push('delivery_status = ?'); params.push(status) }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''

  const rows = db.prepare(`
    SELECT id, user_email, channel, event_type, recipient, subject, delivery_status AS status, delivery_error AS error, message_sid, reference_id, created_at
    FROM (SELECT n.*,d.message_sid,d.error_code,
    COALESCE(d.status,CASE WHEN n.channel='whatsapp' AND n.status='sent' THEN 'legacy_sent' ELSE n.status END) AS delivery_status,
    COALESCE(CASE WHEN d.error_code IS NOT NULL THEN 'Twilio ' || d.error_code || CASE WHEN d.error_code='63049' THEN ': Meta je omejila marketinško dostavo; brez takojšnje ponovitve.' ELSE '' END END,n.error) AS delivery_error
    FROM notification_log n LEFT JOIN notification_delivery_links l ON l.notification_id=n.id
    LEFT JOIN whatsapp_deliveries d ON d.id=l.delivery_id)
    ${where}
    ORDER BY created_at DESC
    LIMIT ? OFFSET ?
  `).all(...params, Number(limit), Number(offset))

  const total = (db.prepare(`SELECT COUNT(*) AS cnt FROM (SELECT n.*,d.message_sid,d.error_code,
    COALESCE(d.status,CASE WHEN n.channel='whatsapp' AND n.status='sent' THEN 'legacy_sent' ELSE n.status END) AS delivery_status,
    COALESCE(CASE WHEN d.error_code IS NOT NULL THEN 'Twilio ' || d.error_code || CASE WHEN d.error_code='63049' THEN ': Meta je omejila marketinško dostavo; brez takojšnje ponovitve.' ELSE '' END END,n.error) AS delivery_error
    FROM notification_log n LEFT JOIN notification_delivery_links l ON l.notification_id=n.id
    LEFT JOIN whatsapp_deliveries d ON d.id=l.delivery_id) ${where}`)
    .get(...params) as { cnt: number }).cnt

  return { rows, total }
})
