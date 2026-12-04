<script setup lang="ts">
const page=defineModel<number>({required:true})
const props=defineProps<{total:number;perPage:number}>()
const pages=computed(()=>Math.ceil(props.total/props.perPage))
</script>
<template><div v-if="pages>1" class="flex items-center justify-between text-sm text-stone-600"><button :disabled="page===0" class="rounded-lg border px-3 py-2 disabled:opacity-40" @click="page--">← Prejšnja</button><span>Stran {{page+1}} / {{pages}}</span><button :disabled="page>=pages-1" class="rounded-lg border px-3 py-2 disabled:opacity-40" @click="page++">Naslednja →</button></div></template>
