<script setup lang="ts">
import PageNotice from '@/components/PageNotice.vue'
import { useSeo } from '@/composables/useSeo'

useSeo({ title: 'Page introuvable', noindex: true })
</script>

<template>
  <PageNotice
    failure="missing"
    title="Il n'y a rien dans cette casserole"
    message="Cette page n'existe pas, ou son adresse a été mal recopiée."
  />
</template>
