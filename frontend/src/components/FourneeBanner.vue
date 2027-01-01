<script setup lang="ts">
import FourneeLarge from './FourneeLarge.vue'
import FourneeTall from './FourneeTall.vue'
import type { Fournee } from '@/types'

defineProps<{
  fournee: Fournee
  /** L'aperçu de l'éditeur : les mix encore à choisir y gardent leur place. */
  preview?: boolean
}>()
</script>

<template>
  <FourneeLarge v-if="fournee.layout === 'large'" :fournee="fournee" :preview="preview" />
  <FourneeTall v-else :fournee="fournee" :preview="preview" />
</template>
