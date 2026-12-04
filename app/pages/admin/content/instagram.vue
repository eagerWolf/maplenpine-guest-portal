<script setup lang="ts">
const { data: status, error: loadError, refresh } = await useFetch('/api/admin/settings/instagram')
const syncing = ref(false)
const message = ref('')

async function sync() {
  syncing.value = true
  message.value = ''
  try {
    status.value = await $fetch<NonNullable<typeof status.value>>('/api/admin/instagram/sync', { method: 'POST' })
  } catch {
    await refresh()
    message.value = status.value?.error || 'Osveževanje Instagrama ni uspelo.'
  } finally {
    syncing.value = false
  }
}
</script>

<template>
  <div class="space-y-4 p-6">
    <h1 class="text-xl font-semibold">Instagram</h1>
    <p v-if="loadError" role="alert">Podatkov ni bilo mogoče naložiti.</p>
    <div class="flex flex-wrap items-center gap-4">
      <button type="button" class="rounded bg-emerald-800 px-4 py-2 text-white disabled:opacity-50"
        :disabled="syncing || !status?.configured" @click="sync">
        {{ syncing ? 'Osvežujem…' : 'Osveži objave' }}
      </button>
      <NuxtLink to="/admin/settings/integrations/instagram" class="underline">Nastavitve Instagrama</NuxtLink>
    </div>
    <p v-if="message || status?.error" role="alert">{{ message || status?.error }}</p>
    <p v-if="status?.syncedAt" class="text-sm">
      Zadnji uspešni uvoz {{ new Intl.DateTimeFormat('sl-SI', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Ljubljana' }).format(new Date(status.syncedAt)) }}
    </p>
    <p v-if="status && !status.posts.length">Objave še niso na voljo.</p>
    <ul v-else class="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <li v-for="post in status?.posts" :key="post.id">
        <a :href="post.permalink" target="_blank" rel="noopener noreferrer" class="block">
          <img :src="post.imageUrl" alt="" class="aspect-square w-full rounded object-cover" loading="lazy">
          <span class="line-clamp-2 text-sm">{{ post.caption || 'Odpri objavo na Instagramu' }}</span>
        </a>
      </li>
    </ul>
  </div>
</template>
