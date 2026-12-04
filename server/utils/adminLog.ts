import { getDb } from '../db/index'
import { workerProblemLabels } from '../../shared/workerWatchdog'

export function logPagination(query: Record<string, unknown>) {
  const number = (value: unknown, fallback: number, max: number) => {
    const n = Number(value)
    return typeof value === 'string' && /^\d+$/.test(value) && Number.isSafeInteger(n) ? Math.min(max, n) : fallback
  }
  return { limit: Math.max(1, number(query.limit, 50, 100)), offset: number(query.offset, 0, 1_000_000) }
}
const actions: Record<string,string> = {
 restaurant_create:'Dodana restavracija',suggestion_create:'Dodan predlog',faq_create:'Dodano vprašanje',house_rule_create:'Dodano hišno pravilo',howto_create:'Dodano navodilo',extend_access:'Sprememba veljavnosti dostopa',set_guest_lang_override:'Sprememba jezika gosta',create_pin:'Zahteva za novo kodo',adopt_existing_pin:'Prevzem obstoječe kode',update_user_notifications:'Sprememba osebja in obveščanja',
 update_settings:'Sprememba nastavitev',add_staff:'Dodano osebje',update_staff:'Sprememba osebja',remove_staff:'Odstranjeno osebje',
 password_reset:'Ponastavitev gesla',news_create:'Dodana novica',website_publish_trigger:'Objava spletne strani',
 queue_portal_link_bentral:'Pripravljena povezava do portala',queue_pin_bentral:'Pripravljeno sporočilo s kodo',
 retry_orchestrator_job:'Ponovitev opravila',dismiss_orchestrator_job:'Odstranitev opravila s seznama',retry_integration_outbox:'Ponovitev integracije',
}
export function readActivityLog(query: Record<string,unknown>) {
 const {limit,offset}=logPagination(query), db=getDb()
 const where="action NOT IN ('sync_run','sync_error','worker_watchdog')"
 const rows=db.prepare(`SELECT id,action,user_email,detail,created_at FROM audit_log WHERE ${where} ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?`).all(limit,offset) as Array<{id:number;action:string;user_email:string|null;detail:string|null;created_at:string}>
 return {entries:rows.map(row=>{
  let detail: Record<string,unknown>={};try{detail=JSON.parse(row.detail || '{}') || {}}catch{}
  // Deliberately never expose raw JSON: audit details may contain credentials, guest links or PINs.
  const id=typeof detail.reservation_id==='number' ? `Rezervacija #${detail.reservation_id}` : typeof detail.id==='number' ? `Zapis #${detail.id}` : ''
  const count=Array.isArray(detail.updated) ? `Spremenjenih nastavitev: ${detail.updated.length}` : ''
  return {id:row.id,action:actions[row.action] || row.action,user:row.user_email || 'Sistem',summary:count || id || '—',createdAt:row.created_at}
 }),total:(db.prepare(`SELECT COUNT(*) AS n FROM audit_log WHERE ${where}`).get() as {n:number}).n}
}
export function readWorkerLog(query: Record<string,unknown>) {
 const {limit,offset}=logPagination(query),db=getDb()
 const labels:Record<string,string>={detected:'Zaznana težava',problem:'Pripravljeno opozorilo',recovered:'Worker ponovno deluje',resolved_silently:'Kratek izpad odpravljen brez opozorila',deferred:'Ponovni zagon zadržan',reboot:'Odobren ponovni zagon','recovery-failed':'Obnova ni potrjena'}
 const rows=db.prepare("SELECT id,detail,created_at FROM audit_log WHERE action='worker_watchdog' ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?").all(limit,offset) as Array<{id:number;detail:string|null;created_at:string}>
 return {entries:rows.map(row=>{let detail:Record<string,string>={};try{detail=JSON.parse(row.detail || '{}') || {}}catch{}
 return {id:row.id,event:labels[detail.event || ''] || 'Dogodek workerja',reason:workerProblemLabels[detail.reason || ''] || '',createdAt:row.created_at}
 }),total:(db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action='worker_watchdog'").get() as {n:number}).n}
}
