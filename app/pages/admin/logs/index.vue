<script setup lang="ts">
import { formatLogTimestamp } from '#shared/logTimestamp'
definePageMeta({ middleware: ['auth','admin'] })
const page=ref(0), perPage=50
const {data,pending,error,refresh}=await useFetch<{entries:Array<{id:number;action:string;user:string;summary:string;createdAt:string}>;total:number}>('/api/admin/activity-log',{query:computed(()=>({limit:perPage,offset:page.value*perPage}))})
</script>
<template><div class="space-y-5"><h1 class="text-xl font-semibold">Log aktivnosti</h1><p class="text-sm text-stone-500">Spremembe nastavitev, vsebine, osebja in rezervacij. Časi: Europe/Ljubljana.</p>
<p v-if="error" role="alert" class="text-red-700">Dnevnika ni mogoče naložiti. <button @click="refresh()">Poskusi znova</button></p>
<div class="overflow-x-auto rounded-xl border border-stone-200 bg-white"><table class="w-full text-sm"><thead class="bg-stone-50 text-left"><tr><th class="p-3">Čas</th><th class="p-3">Aktivnost</th><th class="p-3">Uporabnik</th><th class="p-3">Podrobnosti</th></tr></thead><tbody class="divide-y divide-stone-100"><tr v-for="entry in data?.entries" :key="entry.id"><td class="p-3 whitespace-nowrap" :title="entry.createdAt">{{formatLogTimestamp(entry.createdAt)}}</td><td class="p-3">{{entry.action}}</td><td class="p-3">{{entry.user}}</td><td class="p-3">{{entry.summary}}</td></tr></tbody></table><p v-if="pending" class="p-5 text-stone-500">Nalagam…</p><p v-else-if="!data?.entries.length" class="p-5 text-stone-500">Ni aktivnosti.</p></div>
<AdminLogPagination v-model="page" :total="data?.total ?? 0" :per-page="perPage" /></div></template>
