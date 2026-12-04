<script setup lang="ts">
import { formatLogTimestamp } from '#shared/logTimestamp'
definePageMeta({ middleware: ['auth','admin'] })
const page=ref(0), perPage=50
interface SyncRun {id:number;isError:boolean;tier:string;from:string|null;to:string|null;fetched:number|null;inserted:number|null;updated:number|null;cancelled:number|null;error:string|null;triggeredBy:string;createdAt:string}
const {data:syncData,pending:syncPending,error,refresh}=await useFetch<{runs:SyncRun[];total:number}>('/api/admin/sync-runs',{query:computed(()=>({limit:perPage,offset:page.value*perPage}))})
function syncMessage(run: { isError: boolean; tier: string; from: string | null; to: string | null; fetched: number | null; inserted: number | null; updated: number | null; cancelled: number | null; triggeredBy: string }) {
  const who = run.triggeredBy === 'cron' ? 'Samodejni' : `Ročni (${run.triggeredBy.replace('manual:', '')})`
  if (run.isError) return `${who} sync (${run.tier}) — napaka pri povezavi z Bentral`
  const parts: string[] = []
  if (run.fetched !== null) parts.push(`prebrano ${run.fetched}`)
  if (run.inserted) parts.push(`${run.inserted} nova`)
  if (run.updated) parts.push(`${run.updated} posob.`)
  if (run.cancelled) parts.push(`${run.cancelled} preklic`)
  if (!run.inserted && !run.updated && !run.cancelled) parts.push('brez sprememb')
  return `${who} sync (${run.tier}) — ${parts.join(', ')}`
}

</script>
<template><div class="space-y-5"><h1 class="text-xl font-semibold">Log Bentral sync</h1><p class="text-xs text-stone-500">Časi: Europe/Ljubljana.</p>
<p v-if="error" role="alert" class="text-red-700">Dnevnika ni mogoče naložiti. <button @click="refresh()">Poskusi znova</button></p>
    <!-- Sync runs -->
    <div>
      <div class="flex items-center justify-between mb-3">
        <h2 class="text-base font-semibold text-stone-700">Sinhronizacije iz Bentrala</h2>
        <div class="text-xs text-stone-400">Zadnjih {{ syncData?.runs?.length ?? 0 }} sinhronizacij</div>
      </div>

      <div class="bg-white rounded-xl border border-stone-200 divide-y divide-stone-100">
        <div
          v-for="run in syncData?.runs"
          :key="run.id"
          class="flex items-start gap-3 px-4 py-3"
          :class="run.isError ? 'bg-red-50' : ''"
        >
          <span class="text-base mt-0.5 flex-shrink-0">{{ run.isError ? '🔴' : (run.inserted || run.updated || run.cancelled) ? '🟡' : '🟢' }}</span>
          <div class="flex-1 min-w-0">
            <p class="text-sm text-stone-700 leading-snug">{{ syncMessage(run) }}</p>
            <p v-if="run.isError && run.error" class="text-xs text-red-600 mt-0.5 break-all">{{ run.error }}</p>
          </div>
          <span :title="run.createdAt" class="text-xs text-stone-400 whitespace-nowrap font-mono flex-shrink-0 mt-0.5">{{ formatLogTimestamp(run.createdAt) }}</span>
        </div>
        <div v-if="syncPending" class="px-4 py-5 text-center text-stone-400 text-sm">Nalagam…</div>
        <div v-else-if="!syncData?.runs?.length" class="px-4 py-5 text-center text-stone-400 text-sm">
          Še ni sinhronizacij. Naslednja sinhronizacija se bo pojavila tukaj.
        </div>
      </div>
    </div>


<AdminLogPagination v-model="page" :total="syncData?.total ?? 0" :per-page="perPage" />
</div></template>
