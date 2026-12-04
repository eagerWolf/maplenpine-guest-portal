import { randomBytes, timingSafeEqual } from 'node:crypto'
import type { H3Event } from 'h3'
import { getDb, now } from '../db/index'
import { encodeSetting, getSettingValue } from './secretSettings'

export const instagramSettingsPath = '/admin/settings/integrations/instagram'
export const instagramCallbackPath = '/api/admin/instagram/oauth/callback'
const stateCookie = 'mp_instagram_oauth_state'
const appId = '889197093450196'
const scope = 'instagram_business_basic'
function instagramOrigin() {
  const origin = process.env.NUXT_PUBLIC_BASE_URL
  if (origin === 'https://guesttest.maplenpine.com' && process.env.PORTAL_TEST_INSTAGRAM_ENABLED === 'true') return origin
  if (origin === 'https://guest.maplenpine.com' && process.env.PORTAL_INSTAGRAM_OAUTH_ENABLED === 'true' &&
      process.env.PORTAL_TEST_ISOLATION !== 'true') return origin
}

export function instagramOAuthAvailable() {
  return !!instagramOrigin()
}

function redirectUri() {
  const origin = instagramOrigin()
  if (!origin) throw new Error('Instagram OAuth is disabled')
  return origin + instagramCallbackPath
}

export function requireInstagramOAuth() {
  if (!instagramOAuthAvailable()) throw createError({ statusCode: 404 })
}

export function setInstagramAppSecret(secret: string) {
  const key = 'instagram_app_secret'
  getDb().prepare('INSERT INTO app_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at')
    .run(key, encodeSetting(key, secret), now())
}

export function instagramOAuthConfigured() {
  return instagramOAuthAvailable() && !!getSettingValue('instagram_app_secret')
}

export function beginInstagramOAuth(event: H3Event) {
  const state = randomBytes(32).toString('hex')
  setCookie(event, stateCookie, state, {
    httpOnly: true, secure: true, sameSite: 'lax', path: instagramCallbackPath, maxAge: 600,
  })
  const url = new URL('https://www.instagram.com/oauth/authorize')
  url.search = new URLSearchParams({
    client_id: appId, redirect_uri: redirectUri(), response_type: 'code',
    scope, state, enable_fb_login: '0',
  }).toString()
  return url.toString()
}

export function consumeInstagramState(event: H3Event, state: unknown) {
  const expected = getCookie(event, stateCookie)
  deleteCookie(event, stateCookie, { httpOnly: true, secure: true, sameSite: 'lax', path: instagramCallbackPath })
  return typeof state === 'string' && /^[a-f0-9]{64}$/.test(state) &&
    typeof expected === 'string' && /^[a-f0-9]{64}$/.test(expected) &&
    timingSafeEqual(Buffer.from(state), Buffer.from(expected))
}

async function tokenRequest(url: URL, init?: RequestInit): Promise<string> {
  const result = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000), redirect: 'error' })
  if (!result.ok) throw new Error('Instagram token exchange failed')
  const body = await result.json() as { access_token?: string; permissions?: string | string[] }
  if (!body.access_token || !/^[A-Za-z0-9_-]+$/.test(body.access_token)) throw new Error('Instagram returned an invalid token')
  const permissions = typeof body.permissions === 'string' ? body.permissions.split(',') : body.permissions
  if (permissions && (permissions.length !== 1 || permissions[0] !== scope)) throw new Error('Unexpected Instagram permissions')
  return body.access_token
}

export async function exchangeInstagramCode(code: string) {
  const secret = getSettingValue('instagram_app_secret')
  if (!secret) throw new Error('Instagram app secret missing')
  const shortToken = await tokenRequest(new URL('https://api.instagram.com/oauth/access_token'), {
    method: 'POST',
    body: new URLSearchParams({
      client_id: appId, client_secret: secret, grant_type: 'authorization_code',
      redirect_uri: redirectUri(), code,
    }),
  })
  const exchangeUrl = new URL('https://graph.instagram.com/access_token')
  exchangeUrl.search = new URLSearchParams({
    grant_type: 'ig_exchange_token', client_secret: secret, access_token: shortToken,
  }).toString()
  return tokenRequest(exchangeUrl)
}
