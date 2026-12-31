<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import { formatDate } from '@/utils/date'
import { mixRoute, playlistRoute } from '@/utils/routes'
import type { Arrival } from '@/types'

/**
 * Les derniers dépôts, une ligne chacun. Importer deux cents mix n'en prend
 * qu'une : l'accueil annonce ce qui arrive sans se laisser remplir.
 */
defineProps<{ arrivals: Arrival[] }>()

/** Un mix seul mène à lui-même ; plusieurs, à ce qui les réunit. */
function target({ count, mix }: Arrival): RouteLocationRaw {
  if (count === 1) return mixRoute(mix)
  if (mix.playlist) return playlistRoute({ ...mix.playlist, user: mix.user })
  return { name: 'profile', params: { username: mix.user.username } }
}

function day({ mix }: Arrival): string {
  const date = formatDate(mix.createdAt)
  return date === formatDate(new Date().toISOString()) ? "aujourd'hui" : date
}
</script>

<template>
  <section>
    <p class="tb-eyebrow">Nouveautés</p>
    <ul>
      <li v-for="arrival in arrivals" :key="arrival.mix.id" class="border-b border-black/12">
        <!-- Toute la ligne est le lien : une seule destination, et une cible
             assez haute pour le doigt. -->
        <RouterLink :to="target(arrival)" class="group block py-2.5 text-sm leading-snug">
          <template v-if="arrival.count === 1">
            <b class="group-hover:underline">{{ arrival.mix.title }}</b
            >, par {{ arrival.mix.user.displayName }}
          </template>
          <template v-else>
            <b>{{ arrival.mix.user.displayName }}</b> a ajouté {{ arrival.count }} mix<template
              v-if="arrival.mix.playlist"
            >
              à <b class="group-hover:underline">{{ arrival.mix.playlist.title }}</b></template
            >
          </template>
          <span class="block text-[13px] text-tambouille-muted">{{ day(arrival) }}</span>
        </RouterLink>
      </li>
    </ul>
  </section>
</template>
