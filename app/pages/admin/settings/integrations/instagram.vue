<script setup lang="ts">
const endpoint = '/api/admin/settings/instagram'
const { data: status, error: loadError } = await useFetch(endpoint)
const token = ref('')
const appSecret = ref('')
const route = useRoute()
const oauthMessages: Record<string, string> = {
  connected: 'Račun je povezan in objave so osvežene.',
  'import-failed': 'Račun je povezan. Uvoz ni uspel. Podrobnosti so v Vsebina → Instagram.',
  cancelled: 'Povezava z Instagramom je bila preklicana.',
  expired: 'Seja za povezavo je potekla. Poskusi znova.',
  failed: 'Povezovanje z Instagramom ni uspelo. Preveri Instagram App Secret in poskusi znova.',
}
const oauthMessage = computed(() => typeof route.query.instagram === 'string' ? oauthMessages[route.query.instagram] : '')
const website = ref(status.value?.limits.website ?? 4)
const guest = ref(status.value?.limits.guest ?? 2)
const saving = ref(false)
const message = ref('')
const failure = ref(false)

async function save() {
  saving.value = true
  message.value = ''
  failure.value = false
  try {
    status.value = await $fetch<NonNullable<typeof status.value>>(endpoint, {
      method: 'POST',
      body: { token: token.value || undefined, appSecret: appSecret.value || undefined, website: website.value, guest: guest.value },
    })
    token.value = ''
    appSecret.value = ''
    message.value = 'Nastavitve so shranjene. Za takojšen uvoz odpri Vsebina → Instagram.'
  } catch (error: any) {
    failure.value = true
    message.value = error.data?.statusMessage || 'Nastavitev ni bilo mogoče shraniti.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="mx-auto max-w-2xl space-y-4 p-6">
    <h1 class="text-xl font-semibold">Instagram</h1>
    <p v-if="oauthMessage" role="status">{{ oauthMessage }}</p>
    <p v-if="loadError" role="alert">Nastavitev ni bilo mogoče naložiti.</p>
    <form v-else class="grid gap-4" @submit.prevent="save">
      <label v-if="status?.oauthAvailable" class="grid gap-1">
        Instagram App Secret
        <input v-model="appSecret" type="password" autocomplete="off" class="rounded border p-2"
          :placeholder="status.oauthConfigured ? 'Skrivnost je shranjena' : 'Prilepi Instagram App Secret iz Mete'">
      </label>
      <a v-if="status?.oauthConfigured" href="/api/admin/instagram/oauth/start" class="underline">Poveži Instagram za branje objav</a>
      <label class="grid gap-1">
        Dolgoživi dostopni žeton za @maple.and.pine.bled
        <input v-model="token" type="password" autocomplete="off" class="rounded border p-2"
          :placeholder="status?.configured ? 'Žeton je shranjen' : 'Prilepi žeton iz Meta for Developers'">
      </label>
      <label class="grid gap-1">
        Število objav na spletni strani
        <input v-model.number="website" type="number" min="0" max="12" required class="rounded border p-2">
      </label>
      <label class="grid gap-1">
        Število objav na portalu za goste
        <input v-model.number="guest" type="number" min="0" max="12" required class="rounded border p-2">
      </label>
      <p class="text-sm">Vrednost 0 skrije objave na izbranem mestu.</p>
      <div>
        <button type="submit" :disabled="saving" class="rounded bg-emerald-800 px-4 py-2 text-white disabled:opacity-50">Shrani</button>
      </div>
      <p v-if="message" :role="failure ? 'alert' : 'status'">{{ message }}</p>
    </form>
    <NuxtLink to="/admin/content/instagram" class="inline-block underline">Vsebina → Instagram</NuxtLink>
  </div>
</template>
