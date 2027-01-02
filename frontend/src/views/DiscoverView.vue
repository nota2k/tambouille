<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiClient } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import { usePlayerStore } from '@/stores/player'
import { coverSrc, feedUrl, mediaSrcset, mediaUrl } from '@/utils/media'
import { mixCreditRoute, mixRoute, playlistRoute, tagRoute } from '@/utils/routes'
import { formatDate } from '@/utils/date'
import { formatDuration } from '@/utils/time'
import ArrivalsList from '@/components/ArrivalsList.vue'
import MixListItem from '@/components/MixListItem.vue'
import MixListItemSkeleton from '@/components/MixListItemSkeleton.vue'
import MixGrid from '@/components/MixGrid.vue'
import FavoriteButton from '@/components/FavoriteButton.vue'
import AddToPlaylistButton from '@/components/AddToPlaylistButton.vue'
import ShareButton from '@/components/ShareButton.vue'
import { mixEmbedUrl, mixShareUrl } from '@/utils/share'
import { HAUTEUR_EMBED_MIX } from '@/utils/embed'
import TagsOverlay from '@/components/TagsOverlay.vue'
import FourneeBanner from '@/components/FourneeBanner.vue'
import FeedLink from '@/components/FeedLink.vue'
import CoverImage from '@/components/CoverImage.vue'
import ListenedMark from '@/components/ListenedMark.vue'
import { useFournee } from '@/composables/useFournee'
import { mixCredit } from '@/composables/useMixCredit'
import { taireLeProchainVoile } from '@/composables/useTransitionDePage'
import { tagsPoses } from '@/utils/tags'
import { useRandomMix } from '@/composables/useRandomMix'
import { useSeo } from '@/composables/useSeo'
import { reservedScroll } from '@/router/scroll'
import { shareUrl } from '@/utils/share'
import { DEFAULT_DESCRIPTION, SITE_NAME } from '@/utils/seo'
import type { Arrival, FollowedMix, Mix, MixListResponse, AuthorSummary } from '@/types'

const authStore = useAuthStore()
const playerStore = usePlayerStore()
const route = useRoute()
const router = useRouter()

const search = ref(typeof route.query.q === 'string' ? route.query.q : '')
/** L'artiste ou la radio dont on a suivi le nom : `/?artiste=…`. Vide sans filtre. */
const artist = ref(typeof route.query.artiste === 'string' ? route.query.artiste : '')
/** `menu` est l'accueil lui-même ; les deux autres ouvrent une liste paginée. */
const sortBy = ref<'menu' | 'recent' | 'plays'>('menu')
/**
 * Vrai dès le départ, et non passé à vrai dans `loadSections` : la vue monte en
 * chargeant. À faux, le tout premier rendu montrerait une page vide avant que
 * `onMounted` ne déclenche le squelette — soit le saut qu'on cherche à supprimer,
 * repoussé d'une image.
 */
const loading = ref(true)
const showTagsOverlay = ref(false)
/** Les tags du filtre, lus dans l'adresse : `/?tags=dub,ambient`. Voir `applyTags`. */
const selectedTags = ref(typeof route.query.tags === 'string' ? tagsPoses(route.query.tags) : [])
/** Le filtre « Non écoutés » : `/?ecoute=non`. Une adresse reçue sans compte ne filtre rien. */
const wantsUnlistened = ref(route.query.ecoute === 'non')
const unlistenedOnly = computed(() => authStore.isAuthenticated && wantsUnlistened.value)
const isSearching = computed(
  () =>
    search.value.trim().length > 0 ||
    artist.value.length > 0 ||
    selectedTags.value.length > 0 ||
    unlistenedOnly.value ||
    sortBy.value !== 'menu',
)
/** Une recherche faite depuis le menu rend ses résultats du plus récent au plus ancien. */
const listSort = computed(() => (sortBy.value === 'menu' ? 'recent' : sortBy.value))

/**
 * L'accueil porte l'identité du site et le seul balisage qui vaille à l'échelle
 * du domaine : le `WebSite` et sa recherche, que Google peut reprendre pour
 * proposer un champ de recherche dans ses résultats.
 *
 * Une recherche en cours ne change ni le titre ni la canonique : `useSeo`
 * ignore la chaîne de requête, si bien que « /?q=techno » se déclare comme
 * l'accueil et n'ajoute pas à l'index une page de résultats maigre par terme
 * cherché.
 */
useSeo(() => ({
  title: SITE_NAME,
  description: DEFAULT_DESCRIPTION,
  canonical: shareUrl({ name: 'discover' }),
  jsonLd: {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE_NAME,
    url: shareUrl({ name: 'discover' }),
    description: DEFAULT_DESCRIPTION,
    inLanguage: 'fr-FR',
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${shareUrl({ name: 'discover' })}?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  },
}))

/**
 * Pose les tags du filtre, en passant par l'adresse.
 *
 * Elle est la seule source : les tags des mix y mènent par un lien, et un
 * filtre retiré ici sans y toucher rendrait ce lien inerte — on serait déjà à
 * son adresse. Le voile est tu, la page ne change pas : seule sa liste change.
 */
function applyTags(tags: string[]) {
  taireLeProchainVoile()
  void router.push({
    name: 'discover',
    query: { ...route.query, tags: tags.join(',') || undefined },
  })
}

/**
 * Retire tous les tags d'un coup.
 *
 * Les enlever un par un demandait autant de clics qu'on en avait posés, et la
 * rangée se réorganisait à chaque fois — la cible suivante n'était plus là où
 * on venait de cliquer.
 */
function reinitialiserLesTags() {
  if (selectedTags.value.length) applyTags([])
}

function toggleTag(tag: string) {
  applyTags(
    selectedTags.value.includes(tag)
      ? selectedTags.value.filter((selected) => selected !== tag)
      : [...selectedTags.value, tag],
  )
}

function toggleUnlistened() {
  taireLeProchainVoile()
  void router.push({
    name: 'discover',
    query: { ...route.query, ecoute: unlistenedOnly.value ? undefined : 'non' },
  })
}

/** « Au menu » : l'accueil, débarrassé de ce qui était cherché ou filtré. */
function goToMenu() {
  if (!isSearching.value) return
  sortBy.value = 'menu'
  page.value = 1
  // Une adresse qui filtre se vide, et l'accueil suit ; sinon seul le tri change.
  if (isSearching.value) void router.push({ name: 'discover' })
  else refresh()
}

function sortList(sort: 'recent' | 'plays') {
  sortBy.value = sort
  page.value = 1
  refresh()
}

// Curated sections (shown when not searching)
const menu = ref<Mix[]>([])
/** Le menu a répondu, fût-ce vide : de quoi distinguer un site sans mix d'une panne. */
const menuLoaded = ref(false)
const arrivals = ref<Arrival[]>([])
const followingTopMixes = ref<FollowedMix[]>([])
const recentlyPlayedMixes = ref<Mix[]>([])

// Flat search results (shown while searching)
const searchResults = ref<Mix[]>([])
const userResults = ref<AuthorSummary[]>([])
const page = ref(1)
const totalPages = ref(1)
/** Tous les mix trouvés, et non ceux de la page affichée. */
const totalResults = ref(0)

/** Recharge ce que la page montre : l'accueil, ou la liste. */
function refresh() {
  return isSearching.value ? loadSearchResults() : loadSections()
}

let searchTimeout: ReturnType<typeof setTimeout> | undefined

/**
 * Le menu du jour, tiré au sort par le serveur : le même pour tout le monde
 * jusqu'à minuit. Le premier est à la une, les autres le suivent.
 */
const featuredMix = computed(() => menu.value[0] ?? null)
const restOfMenu = computed(() => menu.value.slice(1))
const featuredDuration = computed(() => formatDuration(featuredMix.value?.durationSec))

/**
 * Le premier chargement de l'accueil : l'API n'a encore rien rendu. Distinct
 * d'un catalogue vide, qui lui se dit avec des mots et non avec un squelette.
 */
const chargementDuFlux = computed(() => loading.value && !menu.value.length)
// La règle artiste/compte vient du composable, comme sur les cinq autres
// surfaces : ce bloc écrivait le compte en dur et était le seul à la contourner.
const featuredCredit = computed(() => (featuredMix.value ? mixCredit(featuredMix.value) : null))

const { playRandom } = useRandomMix()
const { fournee, ready } = useFournee()

/** De quoi retrouver sa place dans une page encore vide. */
const waitingHeight = computed(() =>
  reservedScroll.value ? { minHeight: `calc(${reservedScroll.value}px + 100vh)` } : undefined,
)
/** Le squelette du menu peut être plus court que lui : la place reste gardée. */
const contentHeight = computed(() =>
  !isSearching.value && chargementDuFlux.value ? waitingHeight.value : undefined,
)

/** Les tags les plus portés par le menu — pas un classement, une porte d'entrée. */
const trendingTags = computed(() => {
  const counts = new Map<string, number>()
  for (const mix of menu.value) {
    for (const tag of mix.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([tag]) => tag)
})

const cooks = computed(() => {
  const seen = new Map<string, AuthorSummary>()
  for (const mix of menu.value) {
    if (!seen.has(mix.user.id)) seen.set(mix.user.id, mix.user)
  }
  return [...seen.values()].slice(0, 4)
})

/** Une section en panne se tait : elle n'emporte pas le reste de l'accueil. */
async function section<T>(url: string, limit?: number): Promise<T | null> {
  try {
    return (await apiClient.get<T>(url, { params: { limit } })).data
  } catch {
    return null
  }
}

async function loadSections() {
  loading.value = true
  const connected = authStore.isAuthenticated
  const [today, latest, followingTop, recentlyPlayed] = await Promise.all([
    section<{ items: Mix[] }>('/mixes/menu'),
    section<{ items: Arrival[] }>('/mixes/arrivals'),
    connected ? section<{ items: FollowedMix[] }>('/mixes/feed/following', 10) : null,
    connected ? section<MixListResponse>('/mixes/me/recent', 10) : null,
  ])
  menu.value = today?.items ?? []
  menuLoaded.value = today !== null
  arrivals.value = latest?.items ?? []
  followingTopMixes.value = followingTop?.items ?? []
  recentlyPlayedMixes.value = recentlyPlayed?.items ?? []
  loading.value = false
}

async function loadSearchResults() {
  loading.value = true
  try {
    const mixesPromise = apiClient.get<MixListResponse>('/mixes', {
      params: {
        q: search.value || undefined,
        artist: artist.value || undefined,
        tags: selectedTags.value.length ? selectedTags.value.join(',') : undefined,
        unlistened: unlistenedOnly.value ? '1' : undefined,
        sort: listSort.value,
        page: page.value,
        limit: 20,
      },
    })

    const q = search.value.trim()
    const usersPromise =
      q.length >= 2
        ? apiClient.get<{ items: AuthorSummary[] }>('/users/search', { params: { q, limit: 5 } })
        : Promise.resolve(null)

    const [mixesRes, usersRes] = await Promise.all([mixesPromise, usersPromise])
    searchResults.value = mixesRes.data.items
    totalPages.value = mixesRes.data.totalPages
    totalResults.value = mixesRes.data.total
    userResults.value = usersRes?.data.items ?? []
  } finally {
    loading.value = false
  }
}

watch(search, () => {
  clearTimeout(searchTimeout)
  searchTimeout = setTimeout(() => {
    page.value = 1
    if (!isSearching.value) userResults.value = []
    refresh()
  }, 300)
})

watch(
  () => [route.query.q, route.query.artiste, route.query.tags, route.query.ecoute],
  ([q, name, tags, listened]) => {
    // En partant vers une autre page, l'adresse se vide avant que la vue ne
    // soit démontée : sans cette garde, l'accueil réapparaîtrait sous le voile.
    if (route.name !== 'discover') return
    search.value = typeof q === 'string' ? q : ''
    artist.value = typeof name === 'string' ? name : ''
    selectedTags.value = typeof tags === 'string' ? tagsPoses(tags) : []
    wantsUnlistened.value = listened === 'non'
  },
)

// `join` : le tableau est neuf à chaque changement d'adresse, son contenu pas forcément.
watch([artist, () => selectedTags.value.join(','), unlistenedOnly], () => {
  page.value = 1
  if (!isSearching.value) userResults.value = []
  refresh()
})

watch(page, () => {
  if (isSearching.value) loadSearchResults()
})

// Une adresse partagée ou rechargée peut déjà porter une recherche.
onMounted(refresh)
</script>

<template>
  <!-- Hors de l'attente : cette balise du `<head>` ne montre rien. -->
  <FeedLink head-only :href="feedUrl('/rss')" title="Tambouille" />

  <!-- Le fond vide, le temps de savoir s'il y a une fournée : le bandeau
       pousserait tout ce qui serait déjà là. Une recherche n'en montre pas, donc
       n'attend pas. La hauteur garde le bas de page hors de l'écran, y compris
       quand on revient au milieu de la page. -->
  <div
    v-if="!isSearching && !ready"
    data-test="attente"
    class="min-h-screen"
    :style="waitingHeight"
  />

  <template v-else>
    <!-- Hors du conteneur paginé, délibérément : l'aplat de saison va d'un bord à
       l'autre de la fenêtre, seul son contenu s'aligne sur la grille de la page.
       Masqué pendant une recherche, où la home cède la place aux résultats. -->
    <FourneeBanner v-if="fournee && !isSearching" :fournee="fournee" />

    <div
      class="mx-auto max-w-[1280px] min-[1600px]:max-w-[1900px] px-4 py-9"
      :style="contentHeight"
    >
      <!-- Titre et filtres sur une seule ligne, posés sur le filet noir : c'est la
         barre qui donne son échelle à toute la page. -->
      <div
        class="flex flex-wrap items-end justify-between gap-4 border-b-2 border-tambouille-rule pb-3"
      >
        <div class="flex items-center gap-3">
          <h1 class="text-tambouille-title-big leading-none">Découvrir</h1>
          <!-- Un seul bouton de flux ici, celui de la fournée : deux boutons jumeaux
             ne disaient pas lequel menait où. Celui du site n'est qu'une balise
             du `<head>`, en tête de ce gabarit : les lecteurs RSS l'y trouvent.

             Il suit le bandeau, et se tait donc pendant une recherche : la
             réponse arrivée en cours de lecture y décalerait la barre. -->
          <FeedLink
            v-if="fournee && !isSearching"
            :href="feedUrl(`/fournees/${fournee.number}/rss`)"
            :title="`La fournée n°${fournee.number} — ${fournee.title}`"
          />
        </div>
        <div class="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-tambouille-muted">
          <button
            type="button"
            class="pb-2 transition"
            :class="
              !isSearching
                ? 'border-b-[3px] border-tambouille-accent font-bold text-tambouille-text text-lg'
                : 'hover:text-tambouille-text text-lg'
            "
            @click="goToMenu"
          >
            Au menu
          </button>
          <button
            type="button"
            class="pb-2 transition"
            :class="
              isSearching && listSort === 'recent'
                ? 'border-b-[3px] border-tambouille-accent font-bold text-tambouille-text text-lg'
                : 'hover:text-tambouille-text text-lg'
            "
            @click="sortList('recent')"
          >
            Récents
          </button>
          <button
            type="button"
            class="pb-2 transition"
            :class="
              sortBy === 'plays'
                ? 'border-b-[3px] border-tambouille-accent font-bold text-tambouille-text text-lg'
                : 'hover:text-tambouille-text text-lg'
            "
            @click="sortList('plays')"
          >
            Plus écoutés
          </button>
          <button
            type="button"
            class="pb-2 hover:text-tambouille-text text-lg"
            @click="showTagsOverlay = true"
          >
            Par tag<span v-if="selectedTags.length" class="text-tambouille-accent text-lg">
              ({{ selectedTags.length }})</span
            >
          </button>
          <!-- Une bascule, et non un tri : elle se combine avec ses voisins. -->
          <button
            v-if="authStore.isAuthenticated"
            type="button"
            class="pb-2 text-lg transition"
            :class="
              unlistenedOnly
                ? 'border-b-[3px] border-tambouille-accent font-bold text-tambouille-text'
                : 'hover:text-tambouille-text'
            "
            :aria-pressed="unlistenedOnly"
            title="Retirer les mix écoutés depuis 24 heures"
            @click="toggleUnlistened"
          >
            Non écoutés
          </button>
          <!-- Le jaune de la maquette vit sur les panneaux noirs, où il tient
             12:1. Posé sur du papier il tombe à 1,38 — un texte qu'on devine
             plutôt qu'on ne le lit.

             L'aplat rose le remplace, et dit mieux ce que ce bouton est : ses
             quatre voisins changent la liste, celui-ci lance un mix. Un onglet
             de plus le faisait passer pour un tri. -->
          <button
            type="button"
            class="min-h-9 bg-tambouille-accent px-3.5 py-1.5 text-lg text-tambouille-ink-on-accent transition-opacity hover:opacity-80"
            @click="playRandom"
          >
            Au hasard
          </button>
        </div>
      </div>

      <div v-if="artist || selectedTags.length" class="mt-4 flex flex-wrap items-center gap-2">
        <button
          v-if="artist"
          type="button"
          class="tb-chip tb-chip-on"
          :aria-label="`Ne plus filtrer sur ${artist}`"
          @click="router.push({ name: 'discover', query: { ...route.query, artiste: undefined } })"
        >
          Mix de {{ artist }}
          <svg viewBox="0 0 24 24" class="h-3 w-3 fill-current" aria-hidden="true">
            <path
              d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"
            />
          </svg>
        </button>
        <button
          v-for="tag in selectedTags"
          :key="tag"
          class="tb-chip tb-chip-on"
          @click="toggleTag(tag)"
        >
          {{ tag }}
          <svg viewBox="0 0 24 24" class="h-3 w-3 fill-current">
            <path
              d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"
            />
          </svg>
        </button>

        <!-- Après les tags et non avant : on lit ce qui est filtré, puis le moyen
           de tout défaire. Souligné plutôt que cerclé — ce n'est pas un filtre
           de plus, et une quatrième pastille dans la rangée se serait lue comme
           un tag qu'on peut activer. -->
        <button
          v-if="selectedTags.length > 1"
          type="button"
          class="ml-1 text-sm text-tambouille-muted underline hover:text-tambouille-text"
          @click="reinitialiserLesTags"
        >
          Tout effacer
        </button>
      </div>

      <TagsOverlay
        v-if="showTagsOverlay"
        :selected="selectedTags"
        @toggle="toggleTag"
        @reset="reinitialiserLesTags"
        @close="showTagsOverlay = false"
      />

      <template v-if="isSearching">
        <!-- Le flux avant ses données : six lignes plutôt qu'un « Chargement… »
           centré, qui ne réservait rien et laissait les résultats pousser le bas
           de page d'un coup. -->
        <div v-if="loading && !searchResults.length" class="mt-9">
          <MixListItemSkeleton v-for="n in 6" :key="n" />
        </div>

        <section v-if="userResults.length > 0" class="mt-9">
          <p class="tb-eyebrow">Comptes</p>
          <div class="flex flex-wrap gap-6 pt-4">
            <RouterLink
              v-for="user in userResults"
              :key="user.id"
              :to="{ name: 'profile', params: { username: user.username } }"
              class="flex items-center gap-3"
            >
              <img
                v-if="user.avatarUrl"
                :src="mediaUrl(user.avatarUrl)"
                loading="lazy"
                decoding="async"
                class="h-11 w-11 object-cover"
                alt=""
              />
              <div
                v-else
                class="flex h-11 w-11 items-center justify-center bg-tambouille-accent text-sm font-bold text-tambouille-ink-on-accent"
              >
                {{ user.displayName?.[0]?.toUpperCase() }}
              </div>
              <span class="min-w-0">
                <span class="block truncate font-display text-[15px] font-bold">{{
                  user.displayName
                }}</span>
                <span class="block truncate text-[13px] text-tambouille-muted"
                  >@{{ user.username }}</span
                >
              </span>
            </RouterLink>
          </div>
        </section>

        <div
          v-if="!loading && searchResults.length === 0 && userResults.length === 0"
          class="py-16 text-center text-tambouille-muted"
        >
          <template v-if="unlistenedOnly">
            <p>Aucun mix non écouté ici.</p>
            <button type="button" class="tb-btn-outline tb-btn-sm mt-4" @click="toggleUnlistened">
              Montrer aussi les mix écoutés
            </button>
          </template>
          <template v-else>Aucun résultat trouvé.</template>
        </div>

        <div v-if="searchResults.length > 0" class="mt-9">
          <p class="tb-eyebrow">{{ totalResults }} mix</p>
          <MixListItem v-for="mix in searchResults" :key="mix.id" :mix="mix" />
        </div>

        <div v-if="totalPages > 1" class="mt-8 flex items-center justify-center gap-4">
          <button class="tb-btn-outline tb-btn-sm" :disabled="page <= 1" @click="page--">
            Précédent
          </button>
          <span class="text-sm text-tambouille-muted">Page {{ page }} / {{ totalPages }}</span>
          <button class="tb-btn-outline tb-btn-sm" :disabled="page >= totalPages" @click="page++">
            Suivant
          </button>
        </div>
      </template>

      <template v-else>
        <!-- Trois blocs : le menu, la colonne de découverte, puis ce qui est propre
           au compte connecté. Sur téléphone ils s'empilent dans cet ordre, si bien
           que les nouveautés suivent directement le menu. Sur grand écran, la
           colonne occupe la droite des deux autres. -->
        <div class="mt-8 grid gap-12 lg:grid-cols-[1fr_320px] lg:grid-rows-[auto_1fr] lg:gap-y-0">
          <div class="min-w-0">
            <!-- La colonne avant ses données. Sans elle, l'accueil s'affichait
               presque vide : la bande « Écoutez ailleurs » se retrouvait dans la
               fenêtre, puis les mix arrivaient et la chassaient trois mille
               pixels plus bas. Ce saut-là valait à lui seul 1,47 de décalage
               cumulé, sur un seuil de 0,1.

               Un mis en avant et cinq lignes : les six mix du menu. -->
            <template v-if="chargementDuFlux">
              <p class="tb-eyebrow">À la une</p>
              <div
                class="flex flex-col gap-6 border-b border-black/15 py-7 sm:flex-row"
                aria-hidden="true"
              >
                <div
                  class="aspect-square w-full max-w-[var(--width-max-large)] shrink-0 bg-tambouille-surface-hover"
                />
                <div class="flex min-w-0 flex-1 flex-col">
                  <!-- Le titre : `text-5xl leading-tight`, deux lignes. Réserver
                     au plus court rendrait le saut qu'on cherche à supprimer. -->
                  <div class="h-[60px] w-11/12 bg-tambouille-surface-hover" />
                  <div class="mt-2 h-[60px] w-2/3 bg-tambouille-surface-hover" />
                  <!-- Le compte et la date, puis la ligne durée · morceaux. -->
                  <div class="mt-4 h-[26px] w-1/2 bg-tambouille-surface-hover" />
                  <div class="mt-2.5 h-5 w-2/5 bg-tambouille-surface-hover" />
                  <!-- Le bouton « Écouter », `tb-btn`. -->
                  <div class="mt-auto h-[43px] w-40 bg-tambouille-surface-hover" />
                </div>
              </div>

              <section class="pt-8">
                <p class="tb-eyebrow">Au menu aujourd'hui</p>
                <MixListItemSkeleton v-for="n in 5" :key="n" />
              </section>
            </template>

            <template v-if="featuredMix">
              <p class="tb-eyebrow">À la une</p>
              <div class="flex flex-col gap-6 border-b border-black/15 py-7 sm:flex-row">
                <!-- Hors de l'arborescence d'accessibilité et de l'ordre de
                   tabulation : le titre à droite mène au même mix. Le lien ne
                   contenant qu'une image décorative, il n'annoncerait rien. -->
                <RouterLink
                  :to="mixRoute(featuredMix)"
                  class="aspect-square w-full max-w-[var(--width-max-large)] shrink-0 overflow-hidden bg-tambouille-surface-hover"
                  aria-hidden="true"
                  tabindex="-1"
                >
                  <!-- Éclaircissement au survol, comme les pochettes des cartes
                     et des lignes. `hover:` sur l'image et non sur le lien : le
                     mis en avant a deux liens vers le même mix, la pochette et
                     le titre, et chacun doit répondre pour lui seul. -->
                  <CoverImage
                    :src="coverSrc(featuredMix.coverUrl)"
                    :srcset="mediaSrcset(featuredMix.coverUrl)"
                    sizes="(min-width: 640px) 380px, 100vw"
                    priority
                    img-class="transition duration-200 hover:brightness-110"
                  />
                </RouterLink>

                <div class="flex min-w-0 flex-1 flex-col">
                  <RouterLink :to="mixRoute(featuredMix)">
                    <!-- `inline-block` pour que la zone de survol épouse le texte :
                       un `h2` occupe toute la largeur, et sans lui le titre
                       s'éclaircirait alors que le curseur est dans le vide à
                       droite. Même raison que sur les lignes de liste. -->
                    <h2
                      class="inline-block font-display text-5xl font-medium leading-tight transition-colors hover:text-tambouille-text-hover sm:text-[46px]"
                    >
                      {{ featuredMix.title }}
                    </h2>
                  </RouterLink>

                  <!-- Même règle que sur la page du mix : la ligne ne paraît que
                     lorsqu'il y a deux noms distincts à montrer. Sans artiste,
                     ou quand l'artiste est le compte qui a mis en ligne, elle se
                     tait — sinon on lirait le même nom deux fois de suite. -->
                  <p
                    v-if="featuredCredit?.secondary"
                    class="pt-2 text-[17px] text-tambouille-muted"
                  >
                    par
                    <RouterLink :to="mixCreditRoute(featuredMix)" class="hover:underline">{{
                      featuredCredit.primary
                    }}</RouterLink>
                  </p>

                  <p class="pb-1.5 pt-2.5 text-[17px] text-tambouille-muted">
                    <!-- Le compte mène à son profil, comme sur les cartes et les
                       lignes. Pas de lien étendu à contourner ici : ce bloc
                       n'est pas enveloppé dans un lien, la pochette et le titre
                       portent chacun le leur. -->
                    <RouterLink
                      :to="{ name: 'profile', params: { username: featuredMix.user.username } }"
                      class="font-bold hover:underline"
                    >
                      {{ featuredMix.user.displayName }}
                    </RouterLink>
                    · {{ formatDate(featuredMix.createdAt) }}
                    <template v-if="featuredMix.playlist">
                      · dans la playlist
                      <RouterLink
                        :to="playlistRoute({ ...featuredMix.playlist, user: featuredMix.user })"
                        class="font-bold hover:underline"
                        >{{ featuredMix.playlist.title }}</RouterLink
                      >
                    </template>
                  </p>

                  <p class="flex flex-wrap items-baseline gap-x-2 pb-4 text-sm">
                    <b v-if="featuredDuration">{{ featuredDuration }}</b>
                    <span v-if="featuredDuration" class="text-tambouille-faint">·</span>
                    <ListenedMark v-if="featuredMix.isListened" />
                    <span v-if="featuredMix.isListened" class="text-tambouille-faint">·</span>
                    <span v-if="featuredMix.tracklist.length"
                      >{{ featuredMix.tracklist.length }} morceaux</span
                    >
                    <span v-if="featuredMix.tracklist.length" class="text-tambouille-faint">·</span>
                    <RouterLink
                      v-for="tag in featuredMix.tags.slice(0, 3)"
                      :key="tag"
                      :to="tagRoute(tag)"
                      class="tb-tag"
                      >{{ tag }}</RouterLink
                    >
                  </p>

                  <div class="mt-auto flex flex-wrap items-center gap-4">
                    <button class="tb-btn" @click="playerStore.play(featuredMix, { mixes: menu })">
                      Écouter
                    </button>
                    <!-- Les trois mêmes commandes qu'ailleurs, à la suite du
                       bouton principal — l'ordre de la page d'un mix. -->
                    <div class="flex items-center gap-3">
                      <FavoriteButton :mix="featuredMix" />
                      <AddToPlaylistButton :mix-id="featuredMix.id" />
                      <ShareButton
                        :url="mixShareUrl(featuredMix)"
                        :embed-url="mixEmbedUrl(featuredMix)"
                        :embed-height="HAUTEUR_EMBED_MIX"
                      />
                    </div>
                    <!-- Aucune condition : ni sur `audioUrl` — les écoutes se
                       comptent aussi dans les widgets —, ni sur le zéro : un mix
                       tiré au sort peut n'avoir jamais été écouté, et le dire
                       ne lui retire pas sa place. -->
                    <span class="text-[13px] text-tambouille-muted">
                      {{ featuredMix.playsCount }}
                      {{ featuredMix.playsCount > 1 ? 'écoutes' : 'écoute' }}
                    </span>
                  </div>
                </div>
              </div>
            </template>

            <section v-if="restOfMenu.length" class="pt-8">
              <p class="tb-eyebrow">Au menu aujourd'hui</p>
              <MixListItem
                v-for="mix in restOfMenu"
                :key="mix.id"
                :mix="mix"
                :list="{ mixes: menu }"
              />
            </section>

            <p v-if="menuLoaded && !menu.length" class="py-10 text-center text-tambouille-muted">
              Aucun mix pour l'instant. Sois le premier à en mettre un à la casserole&nbsp;!
            </p>
          </div>

          <!-- L'`aside` s'étire sur toute la hauteur de la grille, et c'est lui qui
             donne sa fin de course au bloc collant. Les nouveautés n'en sont pas :
             avec elles, le bloc dépasserait la fenêtre et son bas resterait hors
             d'atteinte. Le `top-20` dégage la barre de navigation. -->
          <aside class="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <section v-if="chargementDuFlux" class="pb-8" aria-hidden="true">
              <p class="tb-eyebrow">Nouveautés</p>
              <div v-for="n in 5" :key="n" class="border-b border-black/12 py-2.5">
                <div class="h-[39px] w-4/5 bg-tambouille-surface-hover" />
              </div>
            </section>
            <ArrivalsList v-else-if="arrivals.length" :arrivals="arrivals" class="pb-8" />

            <div class="lg:sticky lg:top-20">
              <div class="tb-panel-dark">
                <p class="uppercase text-lg border-b border-white pb-2.5 text-tambouille-jaune">
                  Au hasard
                </p>
                <p class="mb-4 mt-3.5 text-sm leading-relaxed">
                  Pas d'idée&nbsp;? On te sert un mix au pif. L'arbitraire y est roi.
                </p>
                <button class="tb-btn" @click="playRandom">Sers-moi quelque chose</button>
              </div>

              <div v-if="trendingTags.length" class="pt-8">
                <p class="tb-eyebrow">Tags du menu</p>
                <div class="flex flex-wrap gap-2 pt-3.5">
                  <button
                    v-for="tag in trendingTags"
                    :key="tag"
                    class="tb-chip"
                    @click="toggleTag(tag)"
                  >
                    {{ tag }}
                  </button>
                </div>
              </div>

              <div v-if="cooks.length" class="pt-8">
                <p class="tb-eyebrow">Contributeurs</p>
                <div class="flex flex-col gap-3.5 pt-3.5">
                  <RouterLink
                    v-for="cook in cooks"
                    :key="cook.id"
                    :to="{ name: 'profile', params: { username: cook.username } }"
                    class="flex items-center gap-3"
                  >
                    <img
                      v-if="cook.avatarUrl"
                      :src="mediaUrl(cook.avatarUrl)"
                      loading="lazy"
                      decoding="async"
                      class="h-11 w-11 shrink-0 object-cover"
                      alt=""
                    />
                    <span
                      v-else
                      class="flex h-11 w-11 shrink-0 items-center justify-center bg-tambouille-surface-hover font-display font-bold"
                    >
                      {{ cook.displayName?.[0]?.toUpperCase() }}
                    </span>
                    <span class="min-w-0">
                      <span class="block truncate font-display text-[15px] font-bold">{{
                        cook.displayName
                      }}</span>
                      <span class="block truncate text-[12.5px] text-tambouille-muted"
                        >@{{ cook.username }}</span
                      >
                    </span>
                  </RouterLink>
                </div>
              </div>
            </div>
          </aside>

          <div v-if="followingTopMixes.length || recentlyPlayedMixes.length" class="min-w-0">
            <section v-if="followingTopMixes.length" class="pt-10">
              <p class="tb-eyebrow">Chez tes abonnements</p>
              <MixListItem
                v-for="mix in followingTopMixes"
                :key="mix.id"
                :mix="mix"
                :via="mix.via"
              />
            </section>

            <section v-if="recentlyPlayedMixes.length" class="pt-10">
              <p class="tb-eyebrow">Repris là où tu t'es arrêté⋅e</p>
              <MixGrid :mixes="recentlyPlayedMixes" class="mt-4" />
            </section>
          </div>
        </div>
      </template>
    </div>
  </template>
</template>
