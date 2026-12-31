<script setup lang="ts">
import { useRandomMix } from '@/composables/useRandomMix'
import type { LoadFailure } from '@/utils/apiError'

/**
 * Ce que dit une page qui n'a rien à montrer.
 *
 * `title` et `message` décrivent l'absence. Une panne a son propre texte : dire
 * d'un mix qu'il n'existe plus parce que l'API ne répond pas serait faux.
 */
defineProps<{ failure: LoadFailure; title: string; message: string }>()
const emit = defineEmits<{ retry: [] }>()

const { playRandom } = useRandomMix()
</script>

<template>
  <div class="mx-auto max-w-2xl px-4 py-16 text-center">
    <template v-if="failure === 'missing'">
      <h1 class="text-tambouille-clamp-big leading-tight">{{ title }}</h1>
      <p class="mt-4 text-tambouille-muted">{{ message }}</p>
      <div class="mt-8 flex flex-wrap justify-center gap-4">
        <RouterLink :to="{ name: 'discover' }" class="tb-btn">Découvrir des mix</RouterLink>
        <button type="button" class="tb-btn-outline" @click="playRandom()">Au hasard</button>
      </div>
    </template>

    <template v-else>
      <h1 class="text-tambouille-clamp-big leading-tight">La cuisine ne répond pas</h1>
      <p class="mt-4 text-tambouille-muted">
        La page n'a pas pu être chargée. Vérifie ta connexion, puis réessaie.
      </p>
      <div class="mt-8 flex justify-center">
        <button type="button" class="tb-btn" @click="emit('retry')">Réessayer</button>
      </div>
    </template>
  </div>
</template>
