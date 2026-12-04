import { getDb } from '../db/index'
import { staffActivation } from './staffDirectory'
import { sendAuthEmail } from './authEmail'

export function activationEmailContent(link:string) {
 const safe=link.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;')
 return {subject:'Aktivacija računa — Maple & Pine Portal',text:`V portalu Maple & Pine vam je omogočena prijava.\n\nIzberite geslo in aktivirajte račun:\n${link}\n\nPovezava velja 24 ur in je za enkratno uporabo. Če je potekla, na prijavni strani izberite »Zahtevaj aktivacijsko povezavo«. Če računa ne pričakujete, sporočilo prezrite.`,html:`<html lang="sl"><body style="font-family:Arial,sans-serif;background:#f5f5f4;color:#292524"><div style="max-width:520px;margin:32px auto;background:white;border-radius:12px;padding:32px"><h1 style="font-size:22px;color:#315b49">Aktivacija računa Maple &amp; Pine</h1><p>V portalu vam je omogočena prijava. Izberite geslo in aktivirajte svoj račun.</p><p style="margin:28px 0"><a clicktracking="off" href="${safe}" style="background:#315b49;color:white;padding:13px 20px;border-radius:7px;text-decoration:none">Aktiviraj račun</a></p><p>Povezava velja 24 ur in je za enkratno uporabo. Če je potekla, na prijavni strani izberite »Zahtevaj aktivacijsko povezavo«.</p><p style="font-size:13px;color:#78716c">Če računa ne pričakujete, sporočilo prezrite.</p></div></body></html>`}
}
export async function sendStaffActivation(email:string,link:string):Promise<boolean> {
 try {await sendAuthEmail({to:email,...activationEmailContent(link),purpose:'activation',timeoutMs:3000});return true}
 catch {console.error('[activation-email] Delivery not confirmed');return false}
}
export async function requestStaffActivation(email:string,baseUrl:string):Promise<void> {
 const db=getDb()
 const user=db.prepare('SELECT email FROM users WHERE email=? AND active != 0 AND portal_access != 0 AND password_hash IS NULL').get(email) as {email:string}|undefined
 if(!user)return
 const recent=db.prepare('SELECT created_at FROM auth_tokens WHERE email=? ORDER BY created_at DESC LIMIT 1').get(email) as {created_at:string}|undefined
 if(recent && Date.now()-Date.parse(recent.created_at)<60_000)return
 const link=staffActivation(db,email,baseUrl)
 await sendStaffActivation(email,link)
}
