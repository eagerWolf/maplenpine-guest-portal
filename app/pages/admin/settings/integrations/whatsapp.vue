<script setup lang="ts">
definePageMeta({middleware:['auth','admin']})
await navigateTo('/admin/settings/integrations/notifications',{replace:true,redirectCode:302})
</script>
<template><div /></template>
