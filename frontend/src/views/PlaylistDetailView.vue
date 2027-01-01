<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import FeedLink from '@/components/FeedLink.vue'
import PageNotice from '@/components/PageNotice.vue'
import MixListItem from '@/components/MixListItem.vue'
import PaginationBar from '@/components/PaginationBar.vue'
import PlaylistAddMix from '@/components/PlaylistAddMix.vue'
import PlaylistCover from '@/components/PlaylistCover.vue'
import PlaylistFollowButton from '@/components/PlaylistFollowButton.vue'
import PlaylistOrderEditor from '@/components/PlaylistOrderEditor.vue'
import ShareButton from '@/components/ShareButton.vue'
import { loadFailure, type LoadFailure } from '@/utils/apiError'
import { useSeo } from '@/composables/useSeo'
import { poserLaPage } from '@/composables/useSmoothScroll'
import { HAUTEUR_EMBED_PLAYLIST } from '@/utils/embed'
import { feedUrl, mediaUrl } from '@/utils/media'
import { PAR_PAGE } from '@/utils/pagination'
import {
  fetchPlaylist,
  fetchPlaylistAt,
  fetchPlaylistMixes,
  playlistAsList,
  removeMixFromPlaylist,
} from '@/utils/playlists'
import { playlistEditRoute, playlistRoute } from '@/utils/routes'
import { playlistEmbedUrl, playlistShareUrl } from '@/utils/share'
import type { Mix, Playlist } from '@/types'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const playlist = ref<Playlist | null>(null)
const mixes = ref<Mix[]>([])
const page = ref(1)
/** La page d'où viennent les mix affichés : `page` change avant eux. */
const shownPage = ref(1)
const totalPages = ref(1)
const loading = ref(true)
const loadingMixes = ref(false)
const failure = ref<LoadFailure | null>(null)
const ordering = ref(false)
const adding = ref(false)

const isOwner = computed(() => !!playlist.value && authStore.user?.id === playlist.value.userId)
const list = computed(() =>
  playlist.value
    ? playlistAsList(playlist.value.id, mixes.value, shownPage.value, PAR_PAGE)
    : undefined,
)
const byDate = computed(() => playlist.value?.order === 'date')

async function loadMixes(id: string) {
  loadingMixes.value = true
  try {
    const asked = page.value
    const data = await fetchPlaylistMixes(id, { page: asked, limit: PAR_PAGE })
    mixes.value = data.items
    shownPage.value = asked
    totalPages.value = data.totalPages
  } finally {
    loadingMixes.value = false
  }
}

async function load() {
  const { id, username, slug } = route.params
  loading.value = true
  failure.value = null
  ordering.value = false
  adding.value = false
  page.value = 1
  try {
    const found = id
      ? await fetchPlaylist(String(id))
      : await fetchPlaylistAt(String(username), String(slug))
    await loadMixes(found.id)
    playlist.value = found
    // Arrivé par l'ancienne adresse : on pose la nouvelle, celle qu'on partage.
    if (id) void router.replace(playlistRoute(found))
  } catch (error) {
    playlist.value = null
    failure.value = loadFailure(error)
  } finally {
    loading.value = false
  }
}

function goTo(target: number) {
  if (!playlist.value) return
  page.value = target
  poserLaPage(0)
  void loadMixes(playlist.value.id)
}

async function removeMix(mix: Mix) {
  if (!playlist.value) return
  const index = mixes.value.indexOf(mix)
  mixes.value.splice(index, 1)
  playlist.value.mixesCount -= 1

  try {
    await removeMixFromPlaylist(playlist.value.id, mix.id)
  } catch {
    mixes.value.splice(index, 0, mix)
    playlist.value.mixesCount += 1
  }
}

/** Un seul panneau à la fois : la liste à ranger ne verrait pas le mix ajouté. */
function toggleAdding() {
  adding.value = !adding.value
  if (adding.value && ordering.value) doneOrdering()
}

function startOrdering() {
  adding.value = false
  ordering.value = true
}

/** Relue au serveur : un mix déjà là ne change rien au compte, et la date peut le placer partout. */
async function onAdded() {
  const shown = playlist.value
  if (!shown) return
  try {
    const [fresh] = await Promise.all([fetchPlaylist(shown.id), loadMixes(shown.id)])
    if (playlist.value === shown) playlist.value = fresh
  } catch {
    // Le mix est ajouté, et le panneau l'a dit : la page se mettra à jour au prochain passage.
  }
}

function doneOrdering() {
  ordering.value = false
  if (playlist.value) void loadMixes(playlist.value.id)
}

useSeo(() => {
  const current = playlist.value
  if (failure.value === 'missing') return { title: 'Playlist introuvable', noindex: true }
  if (!current) return {}

  const image = mediaUrl(current.coverUrls[0])
  const url = playlistShareUrl(current)
  const common = {
    '@context': 'https://schema.org',
    name: current.title,
    url,
    author: { '@type': 'Person', name: current.user.displayName },
    ...(current.description ? { description: current.description } : {}),
    ...(image ? { image } : {}),
  }
  return {
    // Une virgule et non un tiret : le suffixe du site en pose déjà un.
    title: `${current.title}, une playlist de ${current.user.displayName}`,
    description:
      current.description ||
      `Une playlist de ${current.user.displayName} sur Tambouille, ${current.mixesCount} mix à écouter.`,
    image,
    type: 'music.playlist',
    canonical: url,
    // Par date, c'est une émission : un moteur la comprend comme telle.
    jsonLd: byDate.value
      ? { ...common, '@type': 'PodcastSeries', webFeed: feedUrl(`/playlists/${current.id}/rss`) }
      : {
          ...common,
          '@type': 'MusicPlaylist',
          numTracks: current.mixesCount,
          track: mixes.value.map((mix) => ({
            '@type': 'MusicRecording',
            name: mix.title,
            byArtist: { '@type': 'MusicGroup', name: mix.artist?.trim() || mix.user.displayName },
          })),
        },
  }
})

onMounted(load)
watch(
  () => route.params,
  ({ id, slug, username }) => {
    const shown = playlist.value
    // L'adresse que `load` vient de poser : la playlist est déjà là.
    if (!id && shown && slug === shown.slug && username === shown.user.username) return
    if (id || slug) void load()
  },
)
</script>

<template>
  <div class="mx-auto max-w-4xl px-4 py-8">
    <div v-if="loading" class="py-16 text-center text-tambouille-muted">Chargement...</div>

    <PageNotice
      v-else-if="failure"
      :failure="failure"
      title="Cette playlist n'existe pas"
      message="Elle a été supprimée, ou son adresse est incomplète."
      @retry="load"
    />

    <template v-else-if="playlist">
      <div class="flex flex-col gap-6 sm:flex-row">
        <PlaylistCover
          :urls="playlist.coverUrls"
          class="mx-auto max-w-48 shrink-0 self-start sm:mx-0"
        />

        <div class="min-w-0 flex-1">
          <p class="text-xs uppercase tracking-wide text-tambouille-muted">Playlist</p>
          <h1 class="break-words text-[clamp(1.75rem,4vw,2.75rem)] leading-[1.05]">
            {{ playlist.title }}
          </h1>
          <p class="text-tambouille-muted">
            <RouterLink
              :to="{ name: 'profile', params: { username: playlist.user.username } }"
              class="hover:underline"
              >{{ playlist.user.displayName }}</RouterLink
            >
            · {{ playlist.mixesCount }} mix · {{ playlist.followersCount }}
            {{ playlist.followersCount > 1 ? 'abonnés' : 'abonné' }}
          </p>

          <!-- Dite à tous, compte ou non : ces épisodes viennent d'ailleurs. -->
          <p v-if="playlist.source" class="mt-2 text-sm">
            Relaie
            <a
              :href="playlist.source.url"
              target="_blank"
              rel="noopener noreferrer"
              class="font-bold hover:underline"
              >{{ playlist.source.label }}</a
            >
          </p>

          <div class="mt-4 flex flex-wrap items-center gap-3">
            <PlaylistFollowButton :playlist="playlist" />
            <button
              v-if="isOwner"
              type="button"
              class="tb-btn"
              :aria-expanded="adding"
              @click="toggleAdding"
            >
              Ajouter un mix
            </button>
            <RouterLink v-if="isOwner" :to="playlistEditRoute(playlist)" class="tb-btn-outline">
              Modifier cette playlist
            </RouterLink>
            <ShareButton
              :url="playlistShareUrl(playlist)"
              :embed-url="playlistEmbedUrl(playlist.id)"
              :embed-height="HAUTEUR_EMBED_PLAYLIST"
            />
            <FeedLink :href="feedUrl(`/playlists/${playlist.id}/rss`)" :title="playlist.title" />
          </div>

          <p
            v-if="playlist.description"
            class="mt-4 whitespace-pre-line text-sm text-tambouille-text/90"
          >
            {{ playlist.description }}
          </p>
        </div>
      </div>

      <PlaylistAddMix
        v-if="adding"
        :playlist-id="playlist.id"
        class="mt-8"
        @added="onAdded"
        @close="adding = false"
      />

      <div class="mt-10">
        <PlaylistOrderEditor v-if="ordering" :playlist-id="playlist.id" @done="doneOrdering" />

        <p
          v-else-if="!mixes.length"
          class="border border-tambouille-border p-8 text-center text-sm text-tambouille-muted"
        >
          Cette playlist est vide.
          <template v-if="isOwner">
            Remplis-la avec « Ajouter un mix », ou relie une source depuis « Modifier cette playlist
            ».
          </template>
        </p>

        <template v-else>
          <div v-if="isOwner && !byDate && playlist.mixesCount > 1" class="flex justify-end pb-2">
            <button type="button" class="tb-btn-outline" @click="startOrdering">
              Changer l'ordre
            </button>
          </div>
          <ul>
            <li v-for="mix in mixes" :key="mix.id" class="flex items-center gap-2">
              <MixListItem
                :mix="mix"
                :show-published="byDate"
                :list="list"
                class="min-w-0 flex-1"
              />
              <button
                v-if="isOwner"
                type="button"
                class="ml-2 flex h-11 w-11 shrink-0 items-center justify-center text-tambouille-muted transition hover:bg-tambouille-surface-hover hover:text-red-700"
                title="Retirer de la playlist"
                :aria-label="`Retirer « ${mix.title} » de la playlist`"
                @click="removeMix(mix)"
              >
                <svg viewBox="0 0 24 24" class="h-5 w-5 fill-current" aria-hidden="true">
                  <path d="M19 13H5v-2h14v2z" />
                </svg>
              </button>
            </li>
          </ul>
          <PaginationBar
            :page="page"
            :total-pages="totalPages"
            :disabled="loadingMixes"
            @update:page="goTo"
          />
        </template>
      </div>
    </template>
  </div>
</template>
