<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiClient } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import { mixRoute } from '@/utils/routes'
import MixForm from '@/components/MixForm.vue'
import type { Mix } from '@/types'
import { useSeo } from '@/composables/useSeo'

// Écran de compte, sans contenu public : il n'a rien à indexer et répondrait
// de toute façon la même page vide à un robot, faute de session.
useSeo({
  title: 'Modifier un mix',
  description: 'Modifiez les informations de votre mix.',
  noindex: true,
})

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

/**
 * L'adresse du mix dans l'API, selon la route empruntée.
 *
 * La route canonique, `/mixes/<compte>/<slug>/edit`, ne porte plus
 * d'identifiant ; l'ancienne, `/mixes/<id>/edit`, ne porte que lui. Le
 * paramètre présent suffit à les distinguer.
 */
function urlDeLApi(): string {
  const { username, slug, id } = route.params
  if (typeof id === 'string') return `/mixes/${id}`
  return `/mixes/by-slug/${encodeURIComponent(String(username))}/${encodeURIComponent(String(slug))}`
}

/** Le mix à modifier : posé seulement pour son titulaire. */
const mix = ref<Mix | null>(null)
const loading = ref(true)
const notFound = ref(false)

async function load() {
  loading.value = true
  try {
    const { data } = await apiClient.get<Mix>(urlDeLApi())

    if (authStore.user?.id !== data.userId) {
      router.replace(mixRoute(data))
      return
    }

    mix.value = data
  } catch {
    notFound.value = true
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="mx-auto max-w-2xl px-4 py-8">
    <h1 class="mb-6 text-2xl font-bold">Modifier le mix</h1>

    <div v-if="loading" class="py-16 text-center text-tambouille-muted">Chargement...</div>
    <div v-else-if="notFound" class="py-16 text-center text-tambouille-muted">Mix introuvable.</div>

    <!-- L'identifiant vient du mix chargé : l'URL canonique ne le porte pas. -->
    <MixForm
      v-else-if="mix"
      :mix="mix"
      :endpoint="`/mixes/${mix.id}`"
      @saved="router.push(mixRoute(mix))"
    >
      <template #actions="{ saving }">
        <div class="flex gap-3">
          <button type="submit" :disabled="saving" class="flex-1 tb-btn">
            {{ saving ? 'Enregistrement...' : 'Enregistrer' }}
          </button>
          <RouterLink :to="mixRoute(mix)" class="tb-btn-outline"> Annuler </RouterLink>
        </div>
      </template>
    </MixForm>
  </div>
</template>
