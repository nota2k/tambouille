<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import FourneeEditor from '@/components/FourneeEditor.vue'

/**
 * Sert la création et l'édition. Le routeur garde cette vue d'une fournée à
 * l'autre, par l'historique par exemple : l'éditeur, lui, repart de zéro, sans
 * quoi il enregistrerait l'ancienne sous l'adresse de la nouvelle.
 */
const route = useRoute()

const addressed = () => (typeof route.params.id === 'string' ? route.params.id : undefined)

/** La fournée que l'éditeur tient. Absente, c'est une nouvelle. */
const opened = ref(addressed())
const visit = ref(0)

watch(
  () => route.fullPath,
  () => {
    // En partant vers une autre page, la vue n'a plus rien à ouvrir.
    if (route.name !== 'fournee-new' && route.name !== 'fournee-edit') return
    if (addressed() === opened.value) return
    opened.value = addressed()
    visit.value++
  },
)
</script>

<template>
  <!-- `created` arrive avant le changement d'adresse : ce n'est pas une autre fournée. -->
  <FourneeEditor :id="opened" :key="visit" @created="opened = $event" />
</template>
