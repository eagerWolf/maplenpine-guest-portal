<script setup lang="ts">
import { portalSections, portalActions, type PortalSection, type PortalAction } from '#shared/portalActivity'
interface ActionRow {id:number;kind:'view'|'click';section:PortalSection;action:string;occurredAt:string}
interface Popular {kind:'view'|'click';section:PortalSection;action:string;count:number}
const sectionLabel=(key:PortalSection)=>portalSections[key] || key
const actionLabel=(key:string)=>key==='view'?'Ogled rubrike':portalActions[key as PortalAction] || key

interface VisitRow { id:number; bookingId:string; guestName:string; door:string; checkIn:string; checkOut:string; openings:number; views:number; clicks:number; firstOpenedAt:string|null; lastOpenedAt:string|null }
interface Overview { reservations:VisitRow[]; popular:Popular[]; totalViews:number; totalClicks:number; totalOpenings:number; openedReservations:number; unopenedReservations:number }
const props = defineProps<{ year:number; month:number }>()
const { data, pending, error, refresh } = await useFetch<Overview>('/api/admin/portal-visits', { query: computed(() => ({ year:props.year, month:props.month })) })
const onlyUnopened = ref(false)
const rows = computed(() => (data.value?.reservations ?? []).filter(r => !onlyUnopened.value || !r.openings))
const selected = ref<VisitRow|null>(null)
const actions=ref<ActionRow[]>([])
const popularViews=computed(()=>(data.value?.popular ?? []).filter(r=>r.kind==='view'))
const popularClicks=computed(()=>(data.value?.popular ?? []).filter(r=>r.kind==='click'))
const visits = ref<Array<{id:number;openedAt:string}>>([])
const historyLoading = ref(false)
const historyError = ref('')
const more = ref(false)
let historyRequest = 0
const formatTime = (value:string|null) => value ? new Intl.DateTimeFormat('sl-SI', {dateStyle:'short',timeStyle:'short',timeZone:'Europe/Ljubljana'}).format(new Date(value)) : '—'
async function showHistory(row:VisitRow, append=false) {
  const request = ++historyRequest
  selected.value = row
  if (!append) { visits.value = []; actions.value=[] }
  historyLoading.value = true
  historyError.value = ''
  try {
    const result = await $fetch<{visits:Array<{id:number;openedAt:string}>;actions:ActionRow[]}>('/api/admin/portal-visits', {query:{reservationId:row.id,offset:visits.value.length}})
    if (request !== historyRequest) return
    visits.value.push(...result.visits)
    actions.value=result.actions
    more.value = result.visits.length === 50
  } catch { if (request === historyRequest) historyError.value = 'Zgodovine ni bilo mogoče naložiti.' }
  finally { if (request === historyRequest) historyLoading.value = false }
}
watch(() => [props.year,props.month], () => { historyRequest++; selected.value=null; historyLoading.value=false })
</script>
<template>
  <section class="rounded-xl border border-stone-200 bg-white p-4 sm:p-5" aria-labelledby="portal-visits-heading">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div><h2 id="portal-visits-heading" class="font-semibold text-stone-800">Odpiranja guest portala</h2><p class="mt-1 text-xs text-stone-500">Rezervacije z bivanjem v izbranem mesecu · {{ month }} / {{ year }}</p></div>
      <button class="rounded-lg border px-3 py-1.5 text-sm disabled:opacity-50" :disabled="pending" @click="refresh()">{{ pending ? 'Osvežujem…' : 'Osveži' }}</button>
    </div>
    <p v-if="error" role="alert" class="mt-3 text-sm text-red-700">Podatkov ni bilo mogoče naložiti. Poskusite osvežiti.</p>
    <template v-else-if="data">
      <div class="my-4 grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2">
        <div class="rounded-lg bg-stone-50 p-3"><div class="text-xl font-semibold">{{ data.totalOpenings }}</div><div class="text-xs text-stone-500">odpiranj</div></div>
        <div class="rounded-lg bg-green-50 p-3"><div class="text-xl font-semibold text-green-800">{{ data.openedReservations }}</div><div class="text-xs text-stone-500">rezervacij z obiskom</div></div>
        <div class="rounded-lg bg-amber-50 p-3"><div class="text-xl font-semibold text-amber-800">{{ data.unopenedReservations }}</div><div class="text-xs text-stone-500">še brez obiska</div></div>
        <div class="rounded-lg bg-sky-50 p-3"><div class="text-xl font-semibold text-sky-800">{{ data.totalViews }}</div><div class="text-xs text-stone-500">ogledov rubrik</div></div>
        <div class="rounded-lg bg-violet-50 p-3"><div class="text-xl font-semibold text-violet-800">{{ data.totalClicks }}</div><div class="text-xs text-stone-500">pomembnih klikov</div></div>
      </div>
      <div class="mb-4 grid gap-3 md:grid-cols-2">
        <div class="rounded-lg border border-stone-200 p-3"><h3 class="mb-2 text-sm font-semibold">Najbolj gledane rubrike</h3><ol class="space-y-1 text-sm"><li v-for="item in popularViews" :key="item.section" class="flex justify-between gap-3"><span>{{ sectionLabel(item.section) }}</span><strong>{{ item.count }}×</strong></li></ol><p v-if="!popularViews.length" class="text-xs text-stone-500">Ogledov še ni.</p></div>
        <div class="rounded-lg border border-stone-200 p-3"><h3 class="mb-2 text-sm font-semibold">Najpogostejši kliki</h3><ol class="space-y-1 text-sm"><li v-for="item in popularClicks" :key="item.section+item.action" class="flex justify-between gap-3"><span>{{ sectionLabel(item.section) }} · {{ actionLabel(item.action) }}</span><strong>{{ item.count }}×</strong></li></ol><p v-if="!popularClicks.length" class="text-xs text-stone-500">Klikov še ni.</p></div>
      </div>
      <label class="mb-3 inline-flex items-center gap-2 text-sm"><input v-model="onlyUnopened" type="checkbox"> Samo rezervacije brez obiska</label>
      <div class="overflow-x-auto">
        <table class="w-full text-left text-sm"><thead class="border-b text-xs text-stone-500"><tr><th class="p-2">Gost / rezervacija</th><th class="p-2">Apartma / bivanje</th><th class="p-2">Odprto</th><th class="p-2">Ogledi / kliki</th><th class="p-2">Prvič</th><th class="p-2">Zadnjič</th></tr></thead>
          <tbody><tr v-for="row in rows" :key="row.id" class="border-b border-stone-100"><td class="p-2"><div class="font-medium">{{ row.guestName }}</div><div class="text-xs text-stone-500">{{ row.bookingId }}</div></td><td class="p-2 whitespace-nowrap"><div>{{ row.door }}</div><div class="text-xs text-stone-500">{{ row.checkIn }} – {{ row.checkOut }}</div></td><td class="p-2"><button v-if="row.openings" class="rounded-full bg-green-50 px-3 py-1 font-medium text-green-800 underline" :aria-label="`Zgodovina odpiranj: ${row.guestName}`" @click="showHistory(row)">{{ row.openings }}×</button><span v-else class="whitespace-nowrap rounded-full bg-amber-50 px-2 py-1 text-xs text-amber-800">Še ni odprto</span></td><td class="p-2"><button class="whitespace-nowrap text-stone-700 underline" @click="showHistory(row)">{{ row.views }} / {{ row.clicks }}</button></td><td class="p-2 whitespace-nowrap">{{ formatTime(row.firstOpenedAt) }}</td><td class="p-2 whitespace-nowrap">{{ formatTime(row.lastOpenedAt) }}</td></tr></tbody>
        </table>
        <p v-if="!rows.length" class="py-5 text-center text-sm text-stone-500">Ni rezervacij za izbrani prikaz.</p>
      </div>
      <div v-if="selected" class="mt-4 rounded-lg border border-stone-200 bg-stone-50 p-3">
        <div class="flex justify-between gap-3"><h3 class="text-sm font-semibold">Zgodovina · {{ selected.guestName }} · {{ selected.bookingId }}</h3><button class="text-sm underline" @click="selected=null; historyRequest++">Zapri</button></div>
        <p v-if="historyError" role="alert" class="mt-2 text-sm text-red-700">{{ historyError }}</p>
        <h4 class="mt-3 text-xs font-semibold uppercase text-stone-500">Odpiranja</h4><ul class="mt-2 space-y-1 text-sm"><li v-for="visit in visits" :key="visit.id">{{ formatTime(visit.openedAt) }}</li></ul>
        <p v-if="historyLoading" class="mt-2 text-sm">Nalagam…</p>
        <button v-else-if="more" class="mt-2 text-sm underline" @click="showHistory(selected,true)">Naloži starejša odpiranja</button>
        <h4 class="mt-4 text-xs font-semibold uppercase text-stone-500">Zadnjih 50 ogledov in klikov</h4>
        <ul class="mt-2 space-y-1 text-sm"><li v-for="item in actions" :key="item.id">{{ formatTime(item.occurredAt) }} · {{ sectionLabel(item.section) }} · {{ actionLabel(item.action) }}</li></ul>
        <p v-if="!actions.length && !historyLoading" class="mt-2 text-xs text-stone-500">Akcij še ni.</p>
      </div>
      <p class="mt-3 text-xs leading-relaxed text-stone-500">Evidenca se začne z uvedbo te funkcije. Štejemo odpiranja osebne povezave, tudi osvežitve strani, ne unikatnih oseb. Menjava rubrik šteje kot ogled, ne novo odprtje. Kliki pomenijo izbrane zunanje povezave, navigacijo, kontakt in prikaz PIN-a; vsebine PIN-a ne shranjujemo. Prijavljeni skrbniki se ne štejejo. Posredovana povezava se pripiše isti rezervaciji. Vsi časi: Slovenija.</p>
    </template>
  </section>
</template>
