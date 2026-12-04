<script setup lang="ts">
import { portalSection, portalActions, type PortalAction } from '#shared/portalActivity'
const route=useRoute()
// Document lifetime only. No cookie, storage, visitor fingerprint or URL persistence.
const openings=new Map<string,{id:string;ready:Promise<unknown>}>()
let lastView=''
function context() {
  const token=typeof route.params.token==='string'?route.params.token:''
  const section=portalSection(route.path)
  if (!token || !section || document.visibilityState!=='visible') return null
  let opening=openings.get(token)
  if (!opening) {
    const id=crypto.randomUUID()
    const ready=$fetch('/api/guest/portal-open',{method:'POST',body:{token,openingId:id},keepalive:true,retry:2,retryDelay:500}).catch(()=>undefined)
    opening={id,ready};openings.set(token,opening)
  }
  return {token,section,opening}
}
async function record(kind:'view'|'click',action:string) {
  const current=context()
  if (!current) return
  const body={token:current.token,openingId:current.opening.id,eventId:crypto.randomUUID(),kind,section:current.section,action}
  await current.opening.ready
  try { await $fetch('/api/guest/portal-action',{method:'POST',body,keepalive:true,retry:2,retryDelay:500}) } catch { /* Never block guest access. */ }
}
function view() {
  if (!context() || lastView===route.path) return
  lastView=route.path
  void record('view','view')
}
function click(event:MouseEvent) {
  const element=event.target instanceof Element?event.target.closest('a,button'):null
  if (!element || !context()) return
  const tagged=element.getAttribute('data-portal-action')
  if (tagged && Object.hasOwn(portalActions,tagged)) { void record('click',tagged as PortalAction);return }
  if (!(element instanceof HTMLAnchorElement) || !element.href) return
  const url=new URL(element.href,location.href)
  let action:PortalAction|null=null
  if (url.protocol==='tel:') action='call'
  else if (['wa.me','api.whatsapp.com'].includes(url.hostname)) action='whatsapp'
  else if (/(^|\.)instagram\.com$/.test(url.hostname)) action='instagram'
  else if (/(^|\.)facebook\.com$/.test(url.hostname)) action='facebook'
  else if (['https:','http:'].includes(url.protocol) && url.origin!==location.origin) action='external_link'
  if (action) void record('click',action)
}
onMounted(()=>{
  watch(()=>route.path,view,{immediate:true})
  document.addEventListener('visibilitychange',view)
  document.addEventListener('click',click,{capture:true})
})
onBeforeUnmount(()=>{
  document.removeEventListener('visibilitychange',view)
  document.removeEventListener('click',click,{capture:true})
})
</script>
<template><span hidden aria-hidden="true" /></template>
