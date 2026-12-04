import { createHash } from 'node:crypto'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getDb, now } from '../db/index'
import { encodeSetting, getSettingValue } from './secretSettings'
import { testIsolationEnabled } from './servicePolicy'

const tokenKey = 'instagram_access_token'
const graph = 'https://graph.instagram.com'
const expectedUsername = 'maple.and.pine.bled'
const day = 86_400_000
const validPost = /^https:\/\/(?:www\.)?instagram\.com\/(?:p|reel|tv)\/[\w-]+\/?$/
const imageExtensions: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
}

export interface InstagramPost {
  id: string
  permalink: string
  caption: string
  timestamp: string
  imageUrl: string
}

export function instagramLimits() {
  return {
    website: Number(getSettingValue('instagram_website_limit') || 4),
    guest: Number(getSettingValue('instagram_guest_limit') || 2),
  }
}

export function instagramFeed() {
  const snapshot = getSettingValue('instagram_snapshot')
  const feed = snapshot ? JSON.parse(snapshot) as { posts: InstagramPost[]; syncedAt: string } : null
  return { profileUrl: `https://www.instagram.com/${expectedUsername}/`, posts: feed?.posts ?? [], syncedAt: feed?.syncedAt ?? null }
}

function saveSetting(key: string, value: string) {
  getDb().prepare('INSERT INTO app_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at')
    .run(key, encodeSetting(key, value), now())
}

let running: Promise<void> | undefined

export function saveInstagramSettings(token: string | undefined, website: number, guest: number) {
  if (running) throw createError({ statusCode: 409, statusMessage: 'Osveževanje že poteka.' })
  getDb().transaction(() => {
    if (token) {
      saveSetting(tokenKey, token)
      saveSetting('instagram_sync_error', '')
    }
    saveSetting('instagram_website_limit', String(website))
    saveSetting('instagram_guest_limit', String(guest))
  })()
}

export function instagramStatus() {
  return {
    ...instagramFeed(),
    limits: instagramLimits(),
    configured: Boolean(getSettingValue(tokenKey)),
    error: getSettingValue('instagram_sync_error'),
  }
}

async function graphRequest<T>(path: string, token: string, parameters: Record<string, string>): Promise<T> {
  const url = new URL(path, graph)
  url.search = new URLSearchParams({ ...parameters, access_token: token }).toString()
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000), redirect: 'error' })
  if (!response.ok) throw new Error(`Meta Instagram API je vrnil HTTP ${response.status}.`)
  return await response.json() as T
}

interface Media {
  id: string
  permalink?: string
  caption?: string
  timestamp: string
  media_type: string
  media_url?: string
  thumbnail_url?: string
  children?: { data: Pick<Media, 'media_type' | 'media_url' | 'thumbnail_url'>[] }
}

async function cachePost(media: Media): Promise<InstagramPost> {
  const permalink = media.permalink?.split('?')[0]
  if (!/^\d+$/.test(media.id) || !permalink || !validPost.test(permalink) || !Number.isFinite(Date.parse(media.timestamp))) {
    throw new Error('Instagram je vrnil neveljavno objavo.')
  }
  const cover = media.children?.data[0] ?? media
  const source = new URL((cover.media_type === 'VIDEO' ? cover.thumbnail_url : cover.media_url) ?? '')
  if (source.protocol !== 'https:' || source.username || source.password || source.port ||
      !['cdninstagram.com', 'fbcdn.net', 'instagram.com'].some(domain => source.hostname === domain || source.hostname.endsWith(`.${domain}`))) {
    throw new Error('Instagram je vrnil neveljaven naslov sličice.')
  }
  const response = await fetch(source, { signal: AbortSignal.timeout(20_000), redirect: 'error' })
  const extension = imageExtensions[response.headers.get('content-type')?.split(';')[0] ?? '']
  if (!response.ok || !extension || !response.body) throw new Error('Sličice z Instagrama ni bilo mogoče prenesti.')

  const chunks: Uint8Array[] = []
  let size = 0
  const reader = response.body.getReader()
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 5 * 1024 * 1024) throw new Error('Instagramova sličica presega 5 MB.')
      chunks.push(value)
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  if (!size) throw new Error('Instagram je vrnil prazno sličico.')
  const image = Buffer.concat(chunks)
  const hash = createHash('sha256').update(image).digest('hex')
  const filename = `${hash}.${extension}`
  const dir = join(process.cwd(), 'data', 'uploads', 'instagram')
  await mkdir(dir, { recursive: true })
  const temporary = join(dir, `${filename}.${process.pid}.tmp`)
  await writeFile(temporary, image)
  await rename(temporary, join(dir, filename))
  return { id: media.id, permalink, caption: media.caption ?? '', timestamp: media.timestamp, imageUrl: `/api/uploads/instagram/${filename}` }
}

export async function verifyInstagramAccount(token: string) {
  type Account = { user_id?: string; id?: string; username?: string }
  const profile = await graphRequest<Account & { data?: Account[] }>('/v27.0/me', token, { fields: 'user_id,username' })
  const account = profile.data?.[0] ?? profile
  if (account.username?.toLowerCase() !== expectedUsername) throw new Error(`Žeton mora pripadati računu @${expectedUsername}.`)
  const accountId = account.user_id ?? account.id
  if (!accountId || !/^\d+$/.test(accountId)) throw new Error('Instagram ni vrnil veljavnega ID računa.')

  return accountId
}

async function sync(token: string) {
  const accountId = await verifyInstagramAccount(token)
  const tokenRow = getDb().prepare('SELECT updated_at FROM app_settings WHERE key = ?').get(tokenKey) as { updated_at: string }
  if (Date.now() - Date.parse(tokenRow.updated_at) >= 25 * day) {
    const refreshed = await graphRequest<{ access_token?: string }>('/refresh_access_token', token, { grant_type: 'ig_refresh_token' })
    if (!refreshed.access_token) throw new Error('Meta ni vrnila obnovljenega žetona.')
    token = refreshed.access_token
    saveSetting(tokenKey, token)
  }

  const { website, guest } = instagramLimits()
  const limit = Math.max(website, guest)
  if (!limit) return
  const media = await graphRequest<{ data: Media[] }>(`/v27.0/${accountId}/media`, token, {
    fields: 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,children.limit(1){media_type,media_url,thumbnail_url}',
    limit: String(limit),
  })
  const latest = media.data.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp)).slice(0, limit)
  const posts: InstagramPost[] = []
  for (const item of latest) posts.push(await cachePost(item))
  getDb().transaction(() => {
    saveSetting('instagram_snapshot', JSON.stringify({ posts, syncedAt: now() }))
    saveSetting('instagram_sync_error', '')
  })()
}

export function instagramSyncEnabled() {
  return !testIsolationEnabled() || (
    process.env.PORTAL_TEST_INSTAGRAM_ENABLED === 'true' &&
    process.env.NUXT_PUBLIC_BASE_URL === 'https://guesttest.maplenpine.com'
  )
}

export async function syncInstagram() {
  if (!instagramSyncEnabled()) return
  const token = getSettingValue(tokenKey)
  if (!token) return
  if (running) return running
  running = sync(token).catch(error => {
    // Network exceptions can contain the request URL and its access token.
    const message = error instanceof Error && /^(Meta |Instagram|Sličice )/.test(error.message)
      ? error.message : 'Osveževanje Instagrama ni uspelo.'
    saveSetting('instagram_sync_error', message)
    throw new Error(message)
  }).finally(() => { running = undefined })
  return running
}
