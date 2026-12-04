import { createHash, timingSafeEqual } from 'node:crypto'
import { getDb, now } from '../db/index'
import { isActiveToday } from './dateRange'
import { normalizeLocalizedLabel } from './localized'
import { getSettingValue } from './secretSettings'
import { instagramFeed, instagramLimits } from './instagram'
import { sortGuestNews, type NewsTag } from '../../shared/news'

export const WEBSITE_EXPORT_SCHEMA_VERSION = 1
export const WEBSITE_LOCALES = ['en', 'sl', 'de', 'hr', 'sr'] as const

function parseJson<T>(value: string | null, fallback: T): T {
  if (!value) return fallback
  try { return JSON.parse(value) as T } catch { return fallback }
}

function setting(key: string): string {
  return getSettingValue(key).trim()
}

function safeTokenEqual(actual: string, expected: string): boolean {
  const a = Buffer.from(actual)
  const b = Buffer.from(expected)
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b)
}

export function validateWebsiteExportToken(header: string | undefined): void {
  const expected = setting('website_export_token')
  const actual = header?.replace(/^Bearer\s+/i, '').trim() || ''
  if (!expected || !safeTokenEqual(actual, expected)) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }
}

function slugify(value: string, fallback: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || fallback
}

function mediaUrl(category: string, path: string | null): string | null {
  if (!path) return null
  const base = setting('website_portal_public_url').replace(/\/$/, '')
  return `${base}/api/uploads/${category}/${encodeURIComponent(path)}`
}

function active(row: any, date: string): boolean {
  return !!row.active && isActiveToday(row.valid_from, row.valid_to, !!row.recurring, date)
}

export function buildWebsiteExport(date = new Intl.DateTimeFormat('en-CA', {timeZone:'Europe/Ljubljana',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())) {
  const db = getDb()
  const locations = db.prepare('SELECT * FROM locations WHERE active=1 ORDER BY name,id').all() as any[]
  const locationMap = new Map(locations.map(location => [location.id, location]))
  const restaurants = (db.prepare('SELECT * FROM restaurants ORDER BY sort_order,id').all() as any[])
    .filter(row => active(row, date)).map(row => ({
      id: row.id,
      slug: row.website_slug?.trim() || slugify(row.name, `restaurant-${row.id}`),
      name: row.name,
      type: row.type,
      website: row.website,
      description: parseJson(row.description, {}),
      imageUrl: mediaUrl('restaurants', row.image_path),
      location: row.location_id ? locationMap.get(row.location_id) || null : null,
      sortOrder: row.sort_order,
    }))
  const suggestionCatalog = (db.prepare('SELECT * FROM suggestions ORDER BY sort_order,id').all() as any[])
    .filter(row => !!row.active).map(row => {
      const title = parseJson<Record<string, string>>(row.title, {})
      return {
        id: row.id,
        slug: row.website_slug?.trim() || slugify(title.en || title.sl || '', `suggestion-${row.id}`),
        title,
        available: active(row, date),
        validFrom: row.valid_from, validTo: row.valid_to, recurring: !!row.recurring,
        description: parseJson(row.description, {}),
        buttons: parseJson<any[]>(row.buttons, []).map(button => ({ ...button, label: normalizeLocalizedLabel(button.label) })),
        imageUrl: mediaUrl('suggestions', row.image_path),
        youtubeUrl: row.youtube_url || null,
        sortOrder: row.sort_order,
      }
    })
  const suggestions = suggestionCatalog.filter(item => item.available)
  const simple = (table: string, fields: string[], imageCategory?: string) =>
    (db.prepare(`SELECT * FROM ${table} ORDER BY sort_order,id`).all() as any[]).filter(row => active(row, date)).map(row => ({
      id: row.id, sortOrder: row.sort_order,
      ...Object.fromEntries(fields.map(field => [field, parseJson(row[field], field === 'links' ? [] : {})])),
      ...(imageCategory ? { imageUrl: mediaUrl(imageCategory, row.image_path) } : {}),
    }))
  const news = sortGuestNews((db.prepare('SELECT * FROM news ORDER BY created_at DESC,id DESC').all() as any[])
    .filter(row => active(row, date)).map(row => ({...row, tags: parseJson<NewsTag[]>(row.tags, [])})), date)
    .map(row => ({ id: row.id, title: parseJson(row.title, {}), content: parseJson(row.content, {}), tags: row.tags, createdAt: row.created_at }))

  const { profileUrl, posts } = instagramFeed()
  const portalUrl = setting('website_portal_public_url').replace(/\/$/, '')
  const instagramPosts = portalUrl ? posts.slice(0, instagramLimits().website)
    .map(post => ({ ...post, imageUrl: `${portalUrl}${post.imageUrl}` })) : []

  const content = {
    ...(instagramPosts.length ? { instagram: { profileUrl }, instagramPosts } : {}),
    schemaVersion: WEBSITE_EXPORT_SCHEMA_VERSION,
    generatedAt: now(),
    effectiveDate: date,
    locales: WEBSITE_LOCALES,
    restaurants,
    suggestions,
    suggestionCatalog,
    news,
    faq: simple('faq_items', ['title', 'description', 'links']),
    howTo: simple('howto_items', ['title', 'description', 'links'], 'howto'),
    houseRules: simple('house_rules', ['text']),
  }
  const {generatedAt, effectiveDate, ...stableContent} = content
  return { ...content, contentHash: createHash('sha256').update(JSON.stringify(stableContent)).digest('hex') }
}

export async function triggerWebsitePublish(triggeredBy = 'scheduled', contentHash?: string) {
  const db = getDb()
  const hook = setting('cloudflare_deploy_hook')
  if (!hook) throw new Error('Cloudflare Deploy Hook ni nastavljen.')
  let parsed: URL
  try { parsed = new URL(hook) } catch { throw new Error('Cloudflare Deploy Hook ni veljaven URL.') }
  if (parsed.protocol !== 'https:') throw new Error('Cloudflare Deploy Hook mora uporabljati HTTPS.')

  const ts = now()
  try {
    const response = await fetch(hook, { method: 'POST', signal: AbortSignal.timeout(15_000) })
    if (!response.ok) throw new Error(`Cloudflare je vrnil HTTP ${response.status}.`)
    const upsert = db.prepare("INSERT INTO app_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at")
    const transaction = db.transaction(() => {
      upsert.run('website_last_publish_at', ts, ts)
      upsert.run('website_last_publish_status', 'triggered', ts)
      upsert.run('website_last_publish_error', '', ts)
      if (contentHash) upsert.run('website_last_published_hash', contentHash, ts)
      db.prepare("INSERT INTO audit_log(user_email,action,detail,created_at) VALUES(?, 'website_publish_trigger', ?, ?)")
        .run(triggeredBy, JSON.stringify({ triggeredBy }), ts)
    })
    transaction()
    return { success: true, triggeredAt: ts }
  } catch (error: any) {
    const message = error?.message || 'Napaka pri sprožitvi objave.'
    const upsert = db.prepare("INSERT INTO app_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at")
    upsert.run('website_last_publish_at', ts, ts)
    upsert.run('website_last_publish_status', 'failed', ts)
    upsert.run('website_last_publish_error', message, ts)
    throw new Error(message)
  }
}

// Persistent comparison catches edits, image changes, deletion and season boundaries.
// Two identical minute observations combine multiple edits into one deployment.
let websitePublishRunning = false
export async function checkWebsitePublication() {
  if (websitePublishRunning || setting('website_auto_publish') !== '1') return
  if (!setting('cloudflare_deploy_hook') || !setting('website_export_token')) return
  websitePublishRunning = true
  try {
    const hash = buildWebsiteExport().contentHash
    if (hash === setting('website_last_published_hash')) return
    const db = getDb()
    const upsert = db.prepare('INSERT INTO app_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at')
    const timestamp = now()
    if (hash !== setting('website_pending_hash')) {
      upsert.run('website_pending_hash', hash, timestamp)
      upsert.run('website_pending_since', timestamp, timestamp)
      return
    }
    const pendingSince = Date.parse(setting('website_pending_since'))
    const lastAttempt = Date.parse(setting('website_last_publish_at'))
    if (Date.parse(timestamp) - pendingSince < 60_000 || Date.parse(timestamp) - lastAttempt < 300_000) return
    await triggerWebsitePublish('content-change', hash)
  } finally { websitePublishRunning = false }
}
