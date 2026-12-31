<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { apiClient } from '@/api/client'
import ChannelListItem from '@/components/ChannelListItem.vue'
import UserListItem from '@/components/UserListItem.vue'
import { fetchFollowedChannels } from '@/utils/channels'
import type { AuthorSummary, Channel } from '@/types'
import { useSeo } from '@/composables/useSeo'

const route = useRoute()

const users = ref<AuthorSummary[]>([])
const channels = ref<Channel[]>([])
const total = ref(0)
const loading = ref(true)

/** The same view backs both routes; the route name picks which side of the follow graph to show. */
const kind = computed(() => (route.name === 'user-following' ? 'following' : 'followers'))
const title = computed(() => (kind.value === 'following' ? 'Abonnements' : 'Abonnés'))
const username = computed(() => String(route.params.username))

/** Suivre une chaîne n'est pas suivre son compte : elles ont leur propre liste. */
async function loadChannels() {
  try {
    return (await fetchFollowedChannels(username.value, { limit: 50 })).items
  } catch {
    return []
  }
}

async function load() {
  loading.value = true
  try {
    const { data } = await apiClient.get<{ items: AuthorSummary[]; total: number }>(
      `/users/${username.value}/${kind.value}`,
      { params: { limit: 50 } },
    )
    users.value = data.items
    total.value = data.total
    channels.value = kind.value === 'following' ? await loadChannels() : []
  } finally {
    loading.value = false
  }
}

/**
 * Deux listes de comptes, sans contenu propre : elles se laissent parcourir
 * pour atteindre les profils, mais n'ont rien à faire dans l'index.
 */
useSeo(() => ({
  title: `${title.value} de ${username.value}`,
  description: `${title.value} de ${username.value} sur Tambouille.`,
  noindex: true,
}))

onMounted(load)
watch(() => [route.params.username, route.name], load)
</script>

<template>
  <div class="mx-auto max-w-4xl px-4 py-8">
    <RouterLink
      :to="{ name: 'profile', params: { username } }"
      class="text-sm text-tambouille-muted hover:underline"
    >
      ← Retour au profil
    </RouterLink>

    <h1 class="mb-6 mt-2 text-2xl font-bold">{{ title }} ({{ total }})</h1>

    <div v-if="loading" class="py-12 text-center text-tambouille-muted">Chargement...</div>
    <div v-else-if="!users.length" class="py-12 text-center text-tambouille-muted">
      {{
        kind === 'following' ? 'Aucun abonnement pour l’instant.' : 'Aucun abonné pour l’instant.'
      }}
    </div>
    <div v-else class="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <UserListItem v-for="user in users" :key="user.id" :user="user" />
    </div>

    <section v-if="!loading && channels.length" class="pt-10">
      <h2 class="mb-2 text-lg font-bold">Chaînes suivies</h2>
      <ChannelListItem v-for="item in channels" :key="item.id" :channel="item" show-author />
    </section>
  </div>
</template>
