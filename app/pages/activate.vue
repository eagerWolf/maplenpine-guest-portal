<script setup lang="ts">
definePageMeta({ layout: 'auth' })
const route=useRoute()
const token = computed(()=>String(route.query.token || ''))
const password = ref('')
const confirmation = ref('')
const loading = ref(false)
const error = ref('')
const email=ref(''), requestMessage=ref('')
async function requestActivation(){
 if(loading.value)return
 loading.value=true;error.value='';requestMessage.value=''
 try {const result=await $fetch<{message:string}>('/api/auth/resend-activation',{method:'POST',retry:0,body:{email:email.value}});requestMessage.value=result.message}
 catch(cause:any){error.value=cause?.data?.statusMessage || 'Zahteve ni bilo mogoče poslati.'}
 finally{loading.value=false}
}

async function activate(event: SubmitEvent) {
  if (loading.value) return
  const fields = new FormData(event.currentTarget as HTMLFormElement)
  password.value = String(fields.get('password') || '')
  confirmation.value = String(fields.get('confirm-password') || '')
  error.value = ''
  if (!token.value) error.value = 'Aktivacijska povezava ni veljavna.'
  else if (password.value.length < 10) error.value = 'Geslo mora imeti vsaj 10 znakov.'
  else if (password.value !== confirmation.value) error.value = 'Gesli se ne ujemata.'
  if (error.value) return
  loading.value = true
  try {
    await $fetch('/api/auth/activate', { method: 'POST', body: { token:token.value, password: password.value } })
    await navigateTo('/admin')
  } catch (cause: any) {
    error.value = cause?.data?.statusMessage || 'Aktivacija ni uspela.'
  } finally { loading.value = false }
}
</script>

<template>
  <div class="w-full max-w-sm border border-stone-200 bg-white p-8 shadow-sm">
    <img src="/logo-text-only.webp" alt="Maple & Pine" class="mx-auto mb-6 h-12" />
    <h1 class="mb-2 text-xl font-semibold text-stone-800">Aktivacija računa</h1>
    <p v-if="token" class="mb-5 text-sm text-stone-500">Izberite geslo za prijavo v portal.</p>
    <form v-if="token" id="activate-form" action="/api/auth/activate" method="post" autocomplete="on" class="space-y-4" @submit.prevent="activate">
      <input id="new-password" name="password" v-model="password" type="password" minlength="10" autocomplete="new-password" placeholder="Novo geslo (vsaj 10 znakov)" class="w-full rounded-lg border p-3" required />
      <input id="confirm-password" name="confirm-password" v-model="confirmation" type="password" minlength="10" autocomplete="new-password" placeholder="Ponovite geslo" class="w-full rounded-lg border p-3" required />
      <p v-if="error" class="text-sm text-red-600">{{ error }}</p>
      <button type="submit" class="w-full rounded-lg bg-pine-600 p-3 font-medium text-white disabled:opacity-50" :disabled="loading">{{ loading ? 'Aktiviram…' : 'Aktiviraj račun' }}</button>
    </form>
    <form v-else class="mt-5 space-y-4" @submit.prevent="requestActivation">
      <p class="text-sm text-stone-600">Vnesite naslov računa, ki še ni aktiviran. Poslali vam bomo novo aktivacijsko povezavo.</p>
      <label class="block text-sm">E-poštni naslov<input v-model="email" name="email" type="email" required maxlength="254" autocomplete="email" class="mt-1 w-full rounded-lg border p-3" /></label>
      <p v-if="requestMessage" role="status" class="text-sm text-pine-700">{{requestMessage}}</p><p v-if="error" role="alert" class="text-sm text-red-700">{{error}}</p>
      <button :disabled="loading" class="w-full rounded-lg bg-pine-600 p-3 text-white disabled:opacity-50">{{loading?'Pošiljam…':'Pošlji aktivacijsko povezavo'}}</button>
    </form>
    <NuxtLink v-if="token" to="/activate" class="mt-4 block text-sm text-pine-700 underline">Povezava je potekla? Zahtevaj novo</NuxtLink>
    <NuxtLink to="/login" class="mt-4 block text-center text-sm text-pine-700">Nazaj na prijavo</NuxtLink>
  </div>
</template>
