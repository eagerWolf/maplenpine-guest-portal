<script setup lang="ts">
import { analyticsPath } from '#shared/analytics'
const route = useRoute()
const { locale } = useLocale()
const gaId = String(useRuntimeConfig().public.gaId || '')
const choice = ref<string | null>(null)
const ready = ref(false)
const settings = ref(false)
const path = computed(() => analyticsPath(route.path))
const eligible = computed(() => !!gaId && !!path.value && locationHost.value === 'guest.maplenpine.com')
const locationHost = ref('')
const sl = computed(() => locale.value === 'sl')
let initialized = false
const browser = () => window as any
function gtag(...args: unknown[]) { browser().dataLayer.push(args) }
function track() {
  if (!eligible.value || choice.value !== 'accepted') return
  browser()[`ga-disable-${gaId}`] = false
  const url = `https://guest.maplenpine.com${path.value}`
  if (!initialized) {
    initialized = true
    browser().dataLayer = browser().dataLayer || []
    gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' })
    gtag('js', new Date())
    gtag('config', gaId, { send_page_view: false, page_location: url, page_referrer: '', page_title: path.value, allow_google_signals: false, allow_ad_personalization_signals: false, cookie_domain: 'guest.maplenpine.com' })
    const script = document.createElement('script')
    script.async = true
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`
    document.head.appendChild(script)
  }
  gtag('set', { page_location: url, page_referrer: '', page_title: path.value })
  gtag('event', 'page_view', { page_location: url, page_referrer: '', page_title: path.value, send_to: gaId })
}
function choose(value: string) {
  choice.value = value
  try { localStorage.setItem('mp-portal-analytics', value) } catch { /* Respect the choice for this visit. */ }
  settings.value = false
  if (value !== 'accepted') {
    browser()[`ga-disable-${gaId}`] = true
    document.cookie.split(';').forEach(cookie => {
      const name = cookie.split('=')[0]!.trim()
      if (name.startsWith('_ga')) document.cookie = `${name}=; Max-Age=0; Path=/; Domain=guest.maplenpine.com; Secure; SameSite=Lax`
    })
  } else track()
}
onMounted(() => {
  locationHost.value = window.location.hostname
  try { choice.value = localStorage.getItem('mp-portal-analytics') } catch { /* Ask when storage is unavailable. */ }
  ready.value = true
  track()
})
watch(path, () => {
  if (initialized) browser()[`ga-disable-${gaId}`] = !eligible.value || choice.value !== 'accepted'
  track()
})
</script>

<template>
  <div v-if="ready && eligible" class="fixed bottom-3 left-3 right-3 z-50 sm:left-auto sm:max-w-sm">
    <section v-if="!choice || settings" aria-label="Analytics cookies" class="rounded-xl border bg-white p-4 text-sm text-gray-800 shadow-lg">
      <p>{{ sl ? 'Dovolite analitične piškotke Google Analytics za izboljšanje portala? Merimo obisk rubrik brez imen, PIN-ov ali vaše osebne povezave. Izbiro lahko kadarkoli spremenite.' : 'Allow Google Analytics cookies to help improve the portal? We measure section visits without names, PINs or your personal link. You can change your choice anytime.' }}</p>
      <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" class="mt-2 inline-block underline">{{ sl ? 'Google in zasebnost' : 'Google privacy policy' }}</a>
      <div class="mt-3 flex gap-2">
        <button class="flex-1 rounded-lg border px-3 py-2" @click="choose('rejected')">{{ sl ? 'Zavrni' : 'Reject' }}</button>
        <button class="flex-1 rounded-lg bg-gray-900 px-3 py-2 text-white" @click="choose('accepted')">{{ sl ? 'Dovoli' : 'Allow' }}</button>
      </div>
    </section>
    <button v-else class="rounded-full border bg-white px-3 py-1 text-xs text-gray-600 shadow" @click="settings = true">{{ sl ? 'Piškotki' : 'Cookies' }}</button>
  </div>
</template>
