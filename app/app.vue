<script setup lang="ts">
import { portalPageTitle } from '#shared/pageTitles'
const config = useRuntimeConfig()

// Cleaning links are capabilities; never send their URLs to analytics.
const route = useRoute()
const { locale } = useLocale()
useHead(() => ({
  title: portalPageTitle(route.path, locale.value, String(config.public.baseUrl)),
  meta: [{name:'robots',content:'noindex, nofollow'}],
}))
</script>

<template>
  <EnvironmentBanner />
  <GuestAnalytics />
  <GuestPortalOpen />
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>
