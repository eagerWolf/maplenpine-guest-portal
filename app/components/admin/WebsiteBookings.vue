<script setup lang="ts">
const period = ref(new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Ljubljana'}).format(new Date()).slice(0,7))
const offset = ref(0)
watch(period,()=>{offset.value=0})
interface Total {kind:string;currency:string|null;count:number;value:number|null}
interface Campaign {source:string;medium:string;campaign:string;currency:string;purchases:number;value:number}
interface Booking {kind:string;transactionId:string|null;value:number|null;currency:string|null;language:string;source:string;medium:string;campaign:string;receivedAt:string}
const {data,pending,error,refresh}=await useFetch<{totals:Total[];campaigns:Campaign[];events:Booking[];count:number}>('/api/admin/website-bookings',{query:computed(()=>({year:Number(period.value.slice(0,4)),month:Number(period.value.slice(5,7)),offset:offset.value}))})
const starts=computed(()=>data.value?.totals.find(t=>t.kind==='begin_checkout')?.count ?? 0)
const purchases=computed(()=>data.value?.totals.filter(t=>t.kind==='purchase') ?? [])
const purchaseCount=computed(()=>purchases.value.reduce((sum,t)=>sum+t.count,0))
const money=(value:number|null,currency:string|null)=>new Intl.NumberFormat('sl-SI',{style:'currency',currency:currency || 'EUR'}).format(value || 0)
const time=(value:string)=>new Date(value).toLocaleString('sl-SI',{timeZone:'Europe/Ljubljana'})
</script>
<template>
  <section class="mb-8 rounded-xl border border-stone-200 bg-white p-4 sm:p-6" aria-labelledby="website-bookings-title">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <h2 id="website-bookings-title" class="text-lg font-semibold">Direktne rezervacije s spletne strani</h2>
      <div class="flex flex-wrap items-center gap-3"><label>Mesec oddaje <input v-model="period" type="month" min="2020-01" max="2100-12" class="rounded border p-2"></label><button class="rounded border px-3 py-2" :disabled="pending" @click="refresh()">Osveži</button></div>
    </div>
    <p class="mt-3 text-sm text-stone-600">Dogodek purchase se zabeleži ob oddaji rezervacije pred plačilom. Znesek je skupna vrednost iz Bentrala, ne potrjeno plačilo ali prihodek brez davkov. Prikaz vključuje samo dogodke s soglasjem za merjenje, od uvedbe dalje; ni celoten seznam rezervacij.</p>
    <p v-if="error" role="alert" class="mt-4 text-red-700">Statistike ni mogoče naložiti. Poskusite znova.</p>
    <p v-else-if="pending" class="mt-4" role="status">Nalaganje …</p>
    <template v-else>
      <div class="my-5 grid gap-4 sm:grid-cols-3">
        <div><p class="text-sm text-stone-500">Začetki postopka</p><p class="text-2xl font-bold">{{ starts }}</p></div>
        <div><p class="text-sm text-stone-500">Oddane rezervacije (purchase)</p><p class="text-2xl font-bold">{{ purchaseCount }}</p></div>
        <div><p class="text-sm text-stone-500">Skupna vrednost</p><p v-for="total in purchases" :key="total.currency || ''" class="text-xl font-bold">{{ money(total.value,total.currency) }}</p><p v-if="!purchases.length">—</p></div>
      </div>
      <h3 class="font-semibold">Kampanje</h3>
      <div class="overflow-x-auto"><table v-if="data?.campaigns.length" class="my-3 w-full text-left text-sm"><thead><tr><th class="p-2">Vir / medij</th><th>Kampanja</th><th>Rezervacije</th><th>Vrednost</th></tr></thead><tbody><tr v-for="(row,i) in data.campaigns" :key="i" class="border-t"><td class="p-2">{{ row.source || 'Brez oznake' }} / {{ row.medium || '—' }}</td><td>{{ row.campaign || '—' }}</td><td>{{ row.purchases }}</td><td>{{ money(row.value,row.currency) }}</td></tr></tbody></table><p v-else class="my-3 text-sm text-stone-500">Za izbrani mesec še ni oddanih rezervacij.</p></div>
      <h3 class="mt-5 font-semibold">Zabeleženi dogodki</h3>
      <div class="overflow-x-auto"><table class="my-3 w-full text-left text-sm"><thead><tr><th class="p-2">Čas (Slovenija)</th><th>Dogodek / dokument</th><th>Vrednost</th><th>Kampanja</th></tr></thead><tbody><tr v-for="(row,i) in data?.events" :key="i" class="border-t"><td class="p-2 whitespace-nowrap">{{ time(row.receivedAt) }}</td><td>{{ row.kind==='purchase' ? 'Purchase' : 'Začetek' }} {{ row.transactionId }}</td><td class="whitespace-nowrap">{{ row.value==null ? '—' : money(row.value,row.currency) }}</td><td>{{ row.source || 'Brez oznake' }} / {{ row.campaign || '—' }}</td></tr></tbody></table></div>
      <div class="flex items-center gap-3 text-sm"><button class="rounded border px-3 py-2" :disabled="offset===0" @click="offset-=50">Prejšnja</button><span>{{ data?.count || 0 }} dogodkov · stran {{ offset/50+1 }}</span><button class="rounded border px-3 py-2" :disabled="offset+50>=(data?.count || 0)" @click="offset+=50">Naslednja</button></div>
    </template>
  </section>
</template>
