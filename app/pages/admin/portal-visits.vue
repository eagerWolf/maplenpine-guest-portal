<script setup lang="ts">
definePageMeta({ middleware: ['auth','admin'] })
const initial = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Ljubljana'}).format(new Date())
const period = ref(initial.slice(0,7))
const year = computed(() => Number(period.value.split('-')[0]))
const month = computed(() => Number(period.value.split('-')[1]))
</script>
<template>
  <div class="space-y-5">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div><h1 class="text-xl font-semibold text-stone-800">Odpiranja portala</h1><p class="mt-1 text-sm text-stone-500">Katera rezervacija je odprla osebno povezavo in kdaj.</p></div>
      <label class="text-sm text-stone-600">Mesec bivanja<input v-model="period" type="month" min="2020-01" max="2100-12" class="ml-2 rounded-lg border border-stone-300 bg-white px-3 py-2"></label>
    </div>
    <AdminPortalVisits v-if="period && month >= 1 && month <= 12" :year="year" :month="month" />
  </div>
</template>
