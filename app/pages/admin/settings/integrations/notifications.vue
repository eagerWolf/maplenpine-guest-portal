<script setup lang="ts">
import { notificationEvents, notificationSamples, defaultNotificationTemplate, renderNotificationTemplate, type EditableNotificationEvent } from '#shared/notificationTemplates'
const selected = ref<EditableNotificationEvent>('arrival_today')
const templates = reactive<Record<string,string>>({})
const { data: testRecipient } = await useFetch<{recipient:string,valid:boolean}>('/api/admin/whatsapp/recipient')
const testStatus = ref('')
const testing = ref(false)
const testIsolation=computed(()=>settings.value?.notification_test_isolation==='1')
const {data:mailConfig,refresh:refreshMail}=await useFetch<{configured:boolean;testMode:boolean}>('/api/admin/auth-email')
const mailSending=ref(false),mailSent=ref(false),mailError=ref('')
async function sendMailTest(){
 if(mailSending.value) return
 mailSending.value=true;mailError.value=''
 try {await save();if(error.value)return;await $fetch('/api/admin/auth-email-test',{method:'POST',retry:0});mailSent.value=true}
 catch {mailError.value='Oddaje ni mogoče potrditi. Pred ponovitvijo preverite dnevnik.'}
 finally {mailSending.value=false}
}
const base = useRuntimeConfig().public.baseUrl as string
const preview = computed(() => '[TEST] ' + renderNotificationTemplate(templates[selected.value] || defaultNotificationTemplate, notificationSamples[selected.value] + '\n' + base + (selected.value === 'cleaning_reminder' ? '/cleaning/test-preview' : '/admin'),base))
async function sendTest() {
  testing.value = true; testStatus.value = ''
  try {
    await save()
    if (error.value) return
    await $fetch('/api/admin/whatsapp/test', {method:'POST',body:{type:selected.value}})
    testStatus.value = 'Test sprejet pri ponudniku. Preverite svoj WhatsApp.'
  } catch (err:any) { testStatus.value = err?.data?.statusMessage || 'Pošiljanje ni uspelo.' }
  finally { testing.value = false }
}

definePageMeta({ middleware: ['auth', 'admin'] })

const { data: settings, refresh } = await useFetch<Record<string, string>>('/api/admin/settings')

const form = reactive({
  notify_auth_email_enabled:'0',
  notify_whatsapp_enabled:'0',
  notify_worker_alerts_enabled:'0',
  notify_bentral_messages_enabled:'0',
  notify_test_email_to:'',
  auth_email_from:'portal@maplenpine.com',
  twilio_account_sid: '',
  twilio_auth_token: '',
  twilio_whatsapp_from: '',
  twilio_staff_content_sid: '',
  twilio_system_content_sid: '',
  twilio_worker_content_sid: '',
})

watch(settings, (s) => {
  if (!s) return
  for (const name of Object.keys(notificationEvents)) {
    templates[name] = s[`notification_template_${name}`] || defaultNotificationTemplate
  }
  for(const key of ['notify_auth_email_enabled','notify_whatsapp_enabled','notify_worker_alerts_enabled','notify_bentral_messages_enabled','notify_test_email_to','auth_email_from'] as const) form[key]=s[key] ?? form[key]
  form.twilio_account_sid = s.twilio_account_sid ?? ''
  form.twilio_auth_token = s.twilio_auth_token ?? ''
  form.twilio_whatsapp_from = s.twilio_whatsapp_from ?? ''
  form.twilio_worker_content_sid = s.twilio_worker_content_sid ?? ''
  form.twilio_system_content_sid = s.twilio_system_content_sid ?? ''
  form.twilio_staff_content_sid = s.twilio_staff_content_sid ?? ''
}, { immediate: true })

const configured = computed(() => !!(form.twilio_account_sid && form.twilio_auth_token && form.twilio_whatsapp_from && form.twilio_staff_content_sid))

const saving = ref(false)
const saved = ref(false)
const error = ref('')

async function save() {
  saving.value = true
  saved.value = false
  error.value = ''
  try {
    await $fetch('/api/admin/settings', { method: 'POST', body: { ...form, ...Object.fromEntries(Object.entries(templates).map(([key,value])=>[`notification_template_${key}`,value])) } })
    saved.value = true
    await refresh()
    await refreshMail()
    setTimeout(() => { saved.value = false }, 3000)
  } catch (err: any) {
    error.value = err?.data?.statusMessage ?? 'Napaka pri shranjevanju'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="max-w-3xl space-y-6"><h1 class="text-xl font-semibold text-stone-800">Obveščanje</h1>
    <section class="bg-white rounded-xl border border-stone-200 p-6 space-y-4">
      <h2 class="font-medium">Kaj naj portal pošilja?</h2>
      <p v-if="testIsolation" class="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Testni strežnik: samodejna sporočila, WhatsApp in zunanje integracije so blokirani tudi ob vključenem stikalu. E-poštni preizkus je dovoljen samo spodnjemu testnemu naslovniku.</p>
      <label class="flex items-center gap-3 text-sm"><input v-model="form.notify_auth_email_enabled" type="checkbox" true-value="1" false-value="0">E-pošta za aktivacijo in ponastavitev gesla (Twilio Email)</label>
      <label class="flex items-center gap-3 text-sm"><input v-model="form.notify_whatsapp_enabled" type="checkbox" true-value="1" false-value="0">Samodejna WhatsApp obvestila osebju</label>
      <label class="flex items-center gap-3 text-sm"><input v-model="form.notify_worker_alerts_enabled" type="checkbox" true-value="1" false-value="0">WhatsApp opozorila o stanju sistema</label>
      <label class="flex items-center gap-3 text-sm"><input v-model="form.notify_bentral_messages_enabled" type="checkbox" true-value="1" false-value="0">Sporočila gostom prek Bentrala</label>
      <p class="text-xs text-stone-500">Stikala veljajo takoj po shranjevanju, brez ponovnega zagona. Vklop zahteva tudi pravilno nastavljeno povezavo in odobrene predloge.</p>
    </section>
    <section class="bg-white rounded-xl border border-stone-200 p-6 space-y-4">
      <h2 class="font-medium">E-pošta za aktivacijo in ponastavitev gesla</h2>
      <label class="block text-sm">Pošiljatelj<input v-model="form.auth_email_from" type="email" class="mt-1 w-full border rounded-lg p-2"></label>
      <p class="text-sm text-stone-500">Twilio Email uporablja spodnjo skupno Twilio povezavo. Ponastavitev gesla ne vključi drugih e-poštnih obvestil.</p>
      <template v-if="testIsolation">
        <label class="block text-sm">Dovoljeni testni naslov<input v-model="form.notify_test_email_to" type="email" class="mt-1 w-full border rounded-lg p-2"></label>
        <button class="rounded-lg bg-pine-600 px-4 py-2 text-sm text-white disabled:opacity-50" :disabled="mailSending || mailSent || !form.notify_test_email_to || form.notify_auth_email_enabled!=='1'" @click="sendMailTest">{{mailSending?'Pošiljam…':mailSent?'Testno sporočilo sprejeto':'Shrani in pošlji testno e-pošto'}}</button>
        <p v-if="mailSent" role="status" class="text-sm text-pine-700">Ponudnik je sprejel testno sporočilo. Gesla nismo spreminjali.</p><p v-if="mailError" role="alert" class="text-sm text-red-700">{{mailError}}</p>
      </template>
    </section>


    <div class="bg-white rounded-xl border border-stone-200 p-6">
      <div class="flex items-center justify-between mb-1">
        <h2 class="font-medium text-stone-700">Skupna Twilio povezava</h2>
        <span
          class="text-xs px-2 py-0.5 rounded-full font-medium"
          :class="configured ? 'bg-pine-100 text-pine-700' : 'bg-stone-100 text-stone-500'"
        >
          {{ configured ? 'Konfiguracija izpolnjena' : 'Ni nastavljeno' }}
        </span>
      </div>
      <p class="text-xs text-stone-400 mb-4">
        Account SID in Auth Token uporabljata tako Twilio Email kot WhatsApp. Spodnja številka in Content SID veljata samo za WhatsApp.
        PIN in povezava do gostovega portala sta namenjena pošiljanju prek Bentrala.
      </p>
      <div class="space-y-4">
        <div>
          <label class="block text-sm font-medium text-stone-600 mb-1">Account SID</label>
          <input v-model="form.twilio_account_sid" type="text" placeholder="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" autocomplete="off" class="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-pine-500 font-mono" />
        </div>
        <div>
          <label class="block text-sm font-medium text-stone-600 mb-1">Auth Token</label>
          <input v-model="form.twilio_auth_token" type="password" autocomplete="new-password" class="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-pine-500 font-mono" />
        </div>
        <div>
          <label class="block text-sm font-medium text-stone-600 mb-1">WhatsApp številka (Twilio sender)</label>
          <input v-model="form.twilio_whatsapp_from" type="tel" placeholder="+14155238886" class="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-pine-500 font-mono" />
          <p class="text-xs text-stone-400 mt-1">Twilio WhatsApp-enabled številka, brez predpone "whatsapp:"</p>
        </div>
        <div>
          <label class="block text-sm font-medium text-stone-600 mb-1">Predloga za delovna obvestila osebju (Content SID)</label>
          <input v-model="form.twilio_staff_content_sid" placeholder="HX…" class="w-full px-3 py-2 border rounded-lg font-mono text-sm" />
          <label class="mt-3 block text-sm">Skupna predloga za sistemska opozorila (3 spremenljivke)</label><input v-model="form.twilio_system_content_sid" placeholder="HX…" class="mt-1 w-full px-3 py-2 border rounded-lg font-mono text-sm" />
          <label class="mt-3 block text-sm">WhatsApp predloga za sistemska opozorila (neobvezno)</label><input v-model="form.twilio_worker_content_sid" placeholder="HX…" class="mt-1 w-full px-3 py-2 border rounded-lg font-mono text-sm" />
          <p v-pre class="text-xs text-stone-400 mt-1">Delovna obvestila uporabljajo predlogo za osebje. Sistemska uporabljajo svojo skupno predlogo s tremi spremenljivkami ali neobvezno enovrstično predlogo z eno spremenljivko po odobritvi Mete. Spremenljivke skupnih predlog: {{1}} naslov, {{2}} podrobnosti, {{3}} povezava. Enovrstična sistemska predloga uporablja samo {{1}}. Pred uporabo mora biti odobrena v Twiliu/WhatsAppu.</p>
        </div>
      </div>
    </div>

    <section class="bg-white rounded-xl border border-stone-200 p-6 space-y-4">
      <h2 class="font-medium">Besedila obvestil in preizkus</h2>
      <p class="text-sm text-stone-500">Urejate vsebino spremenljivk odobrene Twilio predloge. Njenega zunanjega besedila s tem ne spreminjate. Test vsebuje izmišljene podatke in se vedno pošlje samo trenutno prijavljenemu administratorju.</p>
      <div class="rounded-lg bg-stone-50 p-3 text-sm">
        <p>Moja WhatsApp številka: <strong>{{ testRecipient?.recipient || 'Ni izpolnjena' }}</strong></p>
        <p v-if="!testRecipient?.valid" class="mt-1 text-maple-600">Pred preizkusom v nastavitvah uporabnikov pri svojem računu izpolnite WhatsApp številko v mednarodni obliki (+386…).</p>
      </div>
      <label class="block text-sm">Vrsta obvestila
        <select v-model="selected" class="w-full border rounded-lg p-2"><option v-for="(label,key) in notificationEvents" :key="key" :value="key">{{ label }}</option></select>
      </label>
      <textarea v-model="templates[selected]" rows="6" class="w-full border rounded-lg p-2 font-mono text-sm" aria-label="Predloga obvestila" />
      <p class="text-xs text-stone-500">Ohranite {title} (naslov), {details} (podatki) in {link} (povezava). Okoli njih lahko dodate svoje besedilo. Največ 1500 znakov.</p>
      <details class="rounded-lg border border-stone-200 p-3 text-sm text-stone-600">
        <summary class="cursor-pointer font-medium">Kako oblikujem WhatsApp sporočilo?</summary>
        <div class="mt-3 space-y-3">
          <p>Oznake vnesite neposredno v besedilo. WhatsApp podpira poudarke in emojije, ne podpira pa CSS, izbire pisave, velikosti ali barv.</p>
          <ul class="space-y-1">
            <li><code>*krepko*</code> → <strong>krepko</strong></li>
            <li><code>_ležeče_</code> → <em>ležeče</em></li>
            <li><code>~prečrtano~</code> → <s>prečrtano</s></li>
            <li><code>```enaka širina znakov```</code> → <span class="font-mono">enaka širina znakov</span></li>
          </ul>
          <p>Primer z vsemi obveznimi spremenljivkami:</p>
          <pre class="whitespace-pre-wrap rounded-lg bg-stone-50 p-3 font-mono text-xs">🧹 *{title}*

{details}

Povezava:
{link}

_Maple &amp; Pine_</pre>
          <p>Predogled spodaj prikazuje izvorno besedilo z oznakami. Končni videz preverite z ročnim testom na svoji številki. Trenutna Twilio predloga podrobnosti združi v eno vrstico; prazne vrstice iz urejevalnika se zato ne ohranijo v celoti. Za drugačno razporeditev je treba prilagoditi in ponovno odobriti Twilio predlogo.</p>
        </div>
      </details>
      <pre class="whitespace-pre-wrap rounded-lg bg-stone-50 p-3 text-sm">{{ preview }}</pre>
      <p class="text-xs text-stone-500">Na WhatsAppu se uporabi predloga za izbrano vrsto: delovna obvestila za osebje, sistemska opozorila za skrbnika. Testna povezava za čiščenje ne omogoča potrditve.</p>
      <button :disabled="testIsolation || testing || saving || !testRecipient?.valid" class="bg-pine-600 text-white rounded-lg px-4 py-2 disabled:opacity-50" @click="sendTest">{{ testing ? 'Pošiljam…' : 'Shrani in pošlji ta test meni' }}</button>
      <p role="status" class="text-sm">{{ testStatus }}</p>
    </section>

    <div v-if="error" class="text-sm text-maple-600 bg-maple-50 rounded-lg px-4 py-3">{{ error }}</div>
    <div v-if="saved" class="text-sm text-pine-700 bg-pine-50 rounded-lg px-4 py-3">✓ Nastavitve shranjene</div>

    <button class="w-full bg-pine-600 hover:bg-pine-700 text-white font-medium py-2.5 px-4 rounded-lg transition-colors disabled:opacity-50" :disabled="saving" @click="save">
      {{ saving ? 'Shranjujem…' : 'Shrani nastavitve' }}
    </button>
  </div>
</template>
