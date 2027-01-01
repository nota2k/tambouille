<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { usePlayerStore, type MixList } from '@/stores/player'
import {
  fetchPlaylist,
  fetchPlaylistMixes,
  MIX_PAR_REQUETE,
  playlistAsList,
} from '@/utils/playlists'
import { mixCredit } from '@/composables/useMixCredit'
import { mediaUrl } from '@/utils/media'
import { playlistRoute } from '@/utils/routes'
import { formatDuration } from '@/utils/time'
import { useSeo } from '@/composables/useSeo'
import type { Mix, Playlist } from '@/types'

/**
 * Une playlist telle qu'elle s'affiche chez quelqu'un d'autre.
 *
 * Même principe que `EmbedMixView` : la lecture appartient entièrement à
 * `PlayerBar`, cette vue ne fait que désigner le morceau courant. La liste
 * défile à l'intérieur du cadre — l'hôte fixe une hauteur une fois pour toutes
 * et une playlist de quarante mix ne doit pas la faire déborder.
 */

const route = useRoute()
const playerStore = usePlayerStore()

const playlist = ref<Playlist | null>(null)
const mixes = ref<Mix[]>([])
const page = ref(1)
const totalPages = ref(1)
const loading = ref(true)
const chargeLaSuite = ref(false)
const introuvable = ref(false)

async function charger() {
  loading.value = true
  introuvable.value = false
  try {
    const id = String(route.params.id)
    const [data, premiers] = await Promise.all([
      fetchPlaylist(id),
      fetchPlaylistMixes(id, { page: 1, limit: MIX_PAR_REQUETE }),
    ])
    playlist.value = data
    mixes.value = premiers.items
    page.value = 1
    totalPages.value = premiers.totalPages
    // Le premier mix est posé sans être lancé : le lecteur s'affiche prêt,
    // et le clic choisit ensuite. Voir `load` dans le magasin.
    const premier = premiers.items[0]
    if (premier) playerStore.load(premier, currentList())
  } catch {
    introuvable.value = true
  } finally {
    loading.value = false
  }
}

async function chargerLaSuite() {
  if (!playlist.value) return
  chargeLaSuite.value = true
  try {
    const data = await fetchPlaylistMixes(playlist.value.id, {
      page: page.value + 1,
      limit: MIX_PAR_REQUETE,
    })
    page.value += 1
    // Un ajout entre deux pages décale la liste : un mix déjà là reviendrait.
    const connus = new Set(mixes.value.map((mix) => mix.id))
    mixes.value.push(...data.items.filter((mix) => !connus.has(mix.id)))
  } catch {
    // Le bouton reste : c'est lui qui permet de réessayer.
  } finally {
    chargeLaSuite.value = false
  }
}

watch(() => route.params.id, charger, { immediate: true })

/** Sans fin sur le site, mais pas chez un hôte : il a intégré cette playlist, rien d'autre. */
function currentList(): MixList {
  const id = String(route.params.id)
  return { ...playlistAsList(id, mixes.value, page.value, MIX_PAR_REQUETE), endless: false }
}

function lire(mix: Mix) {
  playerStore.play(mix, currentList())
}

// Voir `EmbedMixView` : l'intégration ne doit pas concurrencer dans l'index la
// page de la playlist, dont elle reprend le contenu.
useSeo(() => ({ noindex: true, title: playlist.value?.title ?? 'Lecteur' }))
</script>

<template>
  <div class="flex h-full flex-col bg-tambouille-bg">
    <p v-if="loading" class="px-4 py-6 text-sm text-tambouille-muted">Chargement…</p>

    <p v-else-if="introuvable || !playlist" class="px-4 py-6 text-sm text-tambouille-muted">
      Cette playlist n'est plus disponible.
      <a href="/" target="_blank" rel="noopener" class="text-tambouille-accent hover:underline">
        Aller sur Tambouille
      </a>
    </p>

    <template v-else>
      <!-- L'en-tête ne défile pas : il porte le titre et le lien de retour, qui
           doivent rester visibles quelle que soit la position dans la liste. -->
      <header class="flex shrink-0 items-center gap-3 border-b border-tambouille-border px-4 py-3">
        <img
          v-if="playlist.coverUrls[0]"
          :src="mediaUrl(playlist.coverUrls[0])"
          decoding="async"
          class="h-10 w-10 shrink-0 object-cover"
          alt=""
        />
        <div v-else class="h-10 w-10 shrink-0 bg-tambouille-border"></div>

        <div class="min-w-0 flex-1">
          <RouterLink
            :to="playlistRoute(playlist)"
            target="_blank"
            rel="noopener"
            class="block truncate font-display text-sm font-bold leading-tight hover:underline"
          >
            {{ playlist.title }}
          </RouterLink>
          <p class="truncate text-xs text-tambouille-muted">
            {{ playlist.user.displayName }} · {{ playlist.mixesCount }} mix
          </p>
        </div>

        <RouterLink
          :to="{ name: 'discover' }"
          target="_blank"
          rel="noopener"
          class="shrink-0 font-wordmark text-xs uppercase tracking-wide text-tambouille-accent hover:underline"
        >
          Tambouille
        </RouterLink>
      </header>

      <p v-if="!mixes.length" class="px-4 py-6 text-sm text-tambouille-muted">
        Cette playlist est vide.
      </p>

      <ul v-else class="min-h-0 flex-1 overflow-y-auto">
        <li v-for="(mix, index) in mixes" :key="mix.id">
          <button
            type="button"
            class="flex w-full items-center gap-3 px-4 py-2 text-left text-sm transition hover:bg-tambouille-surface-hover"
            :class="playerStore.currentMix?.id === mix.id ? 'bg-tambouille-surface-hover' : ''"
            @click="lire(mix)"
          >
            <span
              class="w-5 shrink-0 text-right text-xs tabular-nums"
              :class="
                playerStore.currentMix?.id === mix.id
                  ? 'text-tambouille-accent'
                  : 'text-tambouille-muted'
              "
            >
              {{ index + 1 }}
            </span>
            <span class="min-w-0 flex-1">
              <span class="block truncate font-display font-bold leading-tight">
                {{ mix.title }}
              </span>
              <span class="block truncate text-xs text-tambouille-muted">
                {{ mixCredit(mix).primary }}
              </span>
            </span>
            <span
              v-if="mix.durationSec"
              class="shrink-0 text-xs text-tambouille-muted tabular-nums"
            >
              {{ formatDuration(mix.durationSec) }}
            </span>
          </button>
        </li>
        <li v-if="page < totalPages">
          <button
            type="button"
            :disabled="chargeLaSuite"
            class="w-full px-4 py-3 text-center text-sm font-bold hover:bg-tambouille-surface-hover"
            @click="chargerLaSuite"
          >
            {{ chargeLaSuite ? 'Chargement…' : 'Voir la suite' }}
          </button>
        </li>
      </ul>
    </template>
  </div>
</template>
