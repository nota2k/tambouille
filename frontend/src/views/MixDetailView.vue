<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiClient } from '@/api/client'
import { usePlayerStore } from '@/stores/player'
import { useAuthStore } from '@/stores/auth'
import { mixCredit } from '@/composables/useMixCredit'
import { coverSrc, mediaSrcset, mediaUrl } from '@/utils/media'
import CoverImage from '@/components/CoverImage.vue'
import { formatTime, formatDuration, isoDuration } from '@/utils/time'
import { formatDate } from '@/utils/date'
import { isTimed } from '@/utils/tracklist'
import PageNotice from '@/components/PageNotice.vue'
import UploaderCard from '@/components/UploaderCard.vue'
import CommentsSection from '@/components/CommentsSection.vue'
import MixGrid from '@/components/MixGrid.vue'
import MixMiniCard from '@/components/MixMiniCard.vue'
import WaveformPlayer from '@/components/WaveformPlayer.vue'
import ShareButton from '@/components/ShareButton.vue'
import AddToPlaylistButton from '@/components/AddToPlaylistButton.vue'
import FavoriteButton from '@/components/FavoriteButton.vue'
import { mixEmbedUrl, mixShareUrl } from '@/utils/share'
import { HAUTEUR_EMBED_MIX } from '@/utils/embed'
import { nomDeLaSource } from '@/utils/source'
import { mixCreditRoute, mixEditRoute, mixRoute, playlistRoute, tagRoute } from '@/utils/routes'
import { taireLeProchainVoile } from '@/composables/useTransitionDePage'
import { loadFailure, type LoadFailure } from '@/utils/apiError'
import { useSeo } from '@/composables/useSeo'
import type { Mix, TracklistEntry, UserProfile } from '@/types'

const route = useRoute()
const router = useRouter()
const playerStore = usePlayerStore()
const authStore = useAuthStore()

const mix = ref<Mix | null>(null)
const uploaderProfile = ref<UserProfile | null>(null)
// La règle « artiste sinon compte » vit dans le composable, pas ici : sans
// lui, un mix importé par son propre artiste lirait « par Nelly Babillon »
// puis « Dégoté par Nelly Babillon », juste en dessous.
const credit = computed(() => (mix.value ? mixCredit(mix.value) : null))
const suggestions = ref<Mix[]>([])
const duMemeArtiste = ref<Mix[]>([])
const loading = ref(true)
const failure = ref<LoadFailure | null>(null)
const deleting = ref(false)

const sourceLabel = computed(() => nomDeLaSource(mix.value?.sourceType, mix.value?.sourceRef))

/**
 * L'adresse du mix dans l'API, selon la route par laquelle on est arrivé.
 *
 * Deux routes mènent ici : la canonique, `/mixes/<compte>/<slug>`, et l'ancienne
 * à un seul segment, qui ne connaît qu'un identifiant. Le paramètre présent
 * suffit à les distinguer.
 */
function urlDeLApi(): string {
  const { username, slug, id } = route.params
  if (typeof id === 'string') return `/mixes/${id}`
  return `/mixes/by-slug/${encodeURIComponent(String(username))}/${encodeURIComponent(String(slug))}`
}

/**
 * Remplace une ancienne adresse `/mixes/<id>` par la canonique.
 *
 * C'est ce qui fait vivre les liens déjà partagés sans les dupliquer : ils
 * affichent la page, puis l'adresse devient la bonne. Aucune requête de plus —
 * celle du mix venait d'aboutir, et c'est elle qui apprend compte et slug.
 *
 * `taireLeProchainVoile` parce que rien de ce qui est affiché ne change : sans
 * lui, le voile rose tomberait sur une page déjà lue.
 *
 * Query et fragment sont reconduits : un lien partagé peut porter un `?t=` ou
 * une ancre, et les perdre en chemin viderait le partage de son sens.
 */
function canoniserLUrl(courant: Mix) {
  // Sur la route canonique il n'y a rien à corriger. Un username qui ne
  // correspond pas n'y est plus rattrapable : le slug n'est unique que par
  // compte, donc l'username fait partie de la désignation — l'API répond 404,
  // ce qui est la bonne réponse.
  if (typeof route.params.id !== 'string') return
  taireLeProchainVoile()
  router.replace({ ...mixRoute(courant), query: route.query, hash: route.hash })
}

async function loadMix() {
  loading.value = true
  failure.value = null
  mix.value = null
  try {
    const { data } = await apiClient.get<Mix>(urlDeLApi())
    mix.value = data
    canoniserLUrl(data)
    const { data: profileData } = await apiClient.get<UserProfile>(`/users/${data.user.username}`)
    uploaderProfile.value = profileData
  } catch (error) {
    // Le mix est là, seul le reste manque : la page se lit quand même.
    if (mix.value) throw error
    failure.value = loadFailure(error)
  } finally {
    loading.value = false
  }
}

/**
 * Les autres mixs du même artiste, que le backend définit exactement comme
 * `mixCredit` définit le nom affiché — artiste quand la source le donne, compte
 * sinon. Le même complément que les suggestions : un échec efface la section
 * plutôt que la page.
 */
async function loadDuMemeArtiste(id: string) {
  try {
    const { data } = await apiClient.get<{ items: Mix[] }>(`/mixes/${id}/by-artist`, {
      // Quatre et non trois : une ligne compacte tient dans la hauteur qu'une
      // carte de la grille occupait toute seule.
      params: { limit: 4 },
    })
    duMemeArtiste.value = data.items
  } catch {
    duMemeArtiste.value = []
  }
}

async function loadSuggestions(id: string) {
  // Les suggestions sont un complément : si l'appel échoue, la page du mix reste
  // entière et la section disparaît, plutôt que de faire tomber le tout.
  try {
    const { data } = await apiClient.get<{ items: Mix[] }>(`/mixes/${id}/suggestions`, {
      // Douze, et non trois : trois cartes remplissaient la grille d'avant, mais
      // la bande en montre jusqu'à six par vue — un carrousel qui ne défile
      // jamais n'est qu'une rangée trop courte. Douze est le plafond que
      // `QuerySuggestionsDto` fixe côté serveur, en prévoyant ce cas.
      params: { limit: 12 },
    })
    suggestions.value = data.items
  } catch {
    suggestions.value = []
  }
}

/**
 * Les deux chargements, en séquence et non plus de front.
 *
 * L'identifiant du mix n'est plus dans l'URL : il faut le mix pour demander ses
 * suggestions. C'est un aller-retour de plus avant qu'elles n'arrivent, et
 * c'est sans conséquence — elles sont sous la ligne de flottaison, et déjà
 * traitées comme un complément qui peut manquer.
 */
async function loadAll() {
  suggestions.value = []
  duMemeArtiste.value = []
  await loadMix()
  // Les deux sections de bas de page tiennent l'une à côté de l'autre : elles
  // ne dépendent que du mix, et les enchaîner retarderait la seconde pour rien.
  if (mix.value) {
    const id = mix.value.id
    await Promise.all([loadSuggestions(id), loadDuMemeArtiste(id)])
  }
}

function playFromTrack(entry: TracklistEntry) {
  if (mix.value) playerStore.playAt(mix.value, entry.timecodeSec)
}

async function removeMix() {
  if (!mix.value) return
  if (!confirm('Supprimer définitivement ce mix ?')) return
  deleting.value = true
  try {
    await apiClient.delete(`/mixes/${mix.value.id}`)
    router.push('/')
  } finally {
    deleting.value = false
  }
}

/**
 * Le compte de commentaires du mix, tenu ici parce que le mix est ici.
 *
 * `CommentsSection` et `CommentItem` l'écrivaient directement, à travers la
 * prop : cela fonctionnait, mais cette vue ne savait pas que sa donnée bougeait.
 * Elles annoncent maintenant l'écart, et c'est cette vue qui l'applique — à sa
 * propre référence, ce qui est son droit.
 */
function onCommentsCountChanged(ecart: number) {
  if (mix.value) mix.value.commentsCount += ecart
}

const duration = computed(() => formatDuration(mix.value?.durationSec))

/**
 * Ce qui suit, dans la ligne d'infos, chacun des membres qu'un point médian
 * peut précéder.
 *
 * La ligne énumère trois choses — source, durée, tags — et chacune peut
 * manquer. Un séparateur écrit sans condition sépare alors du
 * vide : « The Brain Radioshow · 1 h · » sur un mix sans tag,
 * avec en prime la classe `tb-tag` qui l'affiche encadré, comme un tag nommé
 * « · ». Un point médian ne sort donc que s'il a quelque chose des deux côtés.
 */
const suiteApresLaSource = computed(() => {
  const current = mix.value
  if (!current) return false
  return Boolean(duration.value) || current.tags.length > 0
})

const suiteApresLaDuree = computed(() => {
  const current = mix.value
  if (!current) return false
  return current.tags.length > 0
})
const isCurrent = computed(() => mix.value != null && playerStore.currentMix?.id === mix.value.id)

/** Sans minutage, un morceau ne se lance pas : rien ne dit où il commence. */
const timed = computed(() => mix.value != null && isTimed(mix.value.tracklist))

/** La date de parution chez la source, ou celle du dépôt quand c'est la même. */
const dateLabel = computed(() => {
  if (!mix.value) return ''
  const published = formatDate(mix.value.publishedAt)
  const added = formatDate(mix.value.createdAt)
  return published === added ? added : `paru le ${published}`
})

/**
 * Le morceau en cours, d'après la position de lecture : c'est ce qui rend la
 * tracklist vivante au lieu d'être une liste morte saisie à l'upload.
 */
const currentTrackId = computed(() => {
  if (!isCurrent.value || !mix.value || !timed.value) return null
  let active: string | null = null
  for (const entry of mix.value.tracklist) {
    if (entry.timecodeSec <= playerStore.currentTime) active = entry.id
    else break
  }
  return active
})

/**
 * La page d'un mix est la seule du site qui décrive une œuvre précise : c'est
 * elle qui a une chance d'être trouvée sur le nom d'un artiste ou d'un mix, et
 * elle porte donc les données structurées les plus riches.
 *
 * Le descripteur est une fonction parce que le mix arrive après le montage :
 * `useSeo` réécrit le `<head>` quand la réponse est là, ce que Googlebot voit,
 * exécutant le JavaScript avant de lire la page.
 */
useSeo(() => {
  const current = mix.value
  // Pendant le chargement, les valeurs par défaut du site : mieux vaut ça
  // qu'un titre inventé qui resterait affiché si la requête échoue.
  if (failure.value === 'missing') return { title: 'Mix introuvable', noindex: true }
  if (!current) return {}

  const auteur = credit.value?.primary ?? current.user.displayName
  const duree = formatDuration(current.durationSec)
  const cover = mediaUrl(current.coverUrl)

  return {
    // « par » plutôt qu'un tiret : le suffixe du site en pose déjà un, et
    // « Mix — Artiste — Tambouille » se lit comme trois choses sans lien.
    //
    // Les DEUX noms quand ils diffèrent, comme dans l'aperçu que le backend
    // sert aux robots de partage (`backend/src/seo/preview.service.ts`) : un
    // mix importé annoncerait sinon son artiste et rien du membre qui l'a
    // déposé, alors que c'est précisément le lien qu'un partage fait
    // connaître. Les deux surfaces doivent se lire pareil.
    title: credit.value?.secondary
      ? `${current.title} par ${credit.value.primary}, dégoté par ${credit.value.secondary}`
      : `${current.title} par ${auteur}`,
    description:
      current.description ||
      [`${current.title}, un mix de ${auteur} à écouter sur Tambouille`, duree]
        .filter(Boolean)
        .join(' · '),
    image: cover,
    type: 'music.song',
    canonical: mixShareUrl(current),
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'MusicRecording',
      name: current.title,
      url: mixShareUrl(current),
      byArtist: { '@type': 'MusicGroup', name: auteur },
      datePublished: current.createdAt,
      ...(current.description ? { description: current.description } : {}),
      ...(cover ? { image: cover } : {}),
      ...(isoDuration(current.durationSec) ? { duration: isoDuration(current.durationSec) } : {}),
      ...(current.tags.length ? { genre: current.tags } : {}),
    },
  }
})

/**
 * Ce qui est affiché correspond-il déjà à ce que l'URL demande ?
 *
 * La question se pose parce que la réécriture d'une ancienne adresse change
 * tous les paramètres d'un coup : sans cette comparaison, le veilleur y verrait
 * un autre mix et redemanderait celui qu'il vient de recevoir.
 */
function correspondALUrl(): boolean {
  const courant = mix.value
  if (!courant) return false
  if (typeof route.params.id === 'string') return route.params.id === courant.id
  return route.params.username === courant.user.username && route.params.slug === courant.slug
}

// Une carte de suggestion mène d'un mix à un autre : même route, même composant, que Vue
// Router réutilise sans le remonter. `onMounted` seul laissait alors l'ancien mix affiché
// sous la nouvelle URL. On suit donc les paramètres, `immediate` remplaçant le montage.
watch(
  () => [route.params.username, route.params.slug, route.params.id] as const,
  () => {
    if (!correspondALUrl()) loadAll()
  },
  { immediate: true },
)
</script>

<template>
  <div class="mx-auto max-w-[1280px] min-[1600px]:max-w-[1900px] px-4 py-10">
    <div v-if="loading" class="py-16 text-center text-tambouille-muted">Chargement...</div>

    <PageNotice
      v-else-if="failure"
      :failure="failure"
      title="Ce mix n'est plus au menu"
      message="Il a été supprimé, ou son adresse est incomplète."
      @retry="loadAll"
    />

    <template v-else-if="mix">
      <!-- En-tête : la pochette carrée, le titre en grand, et la ligne d'infos
           qui manquait — durée, nombre de morceaux, tags. -->
      <div class="flex flex-col gap-7 sm:flex-row">
        <div
          class="aspect-square w-full max-w-[360px] shrink-0 overflow-hidden bg-tambouille-surface-hover"
        >
          <!-- `sizes` : le conteneur plafonne à 360 px et n'occupe toute la
               largeur qu'en dessous, où `100vw` surestime des 32 px de marge —
               dans le bon sens, celui d'une image un cran trop grande. -->
          <CoverImage
            :src="coverSrc(mix.coverUrl)"
            :srcset="mediaSrcset(mix.coverUrl)"
            sizes="(min-width: 640px) 360px, 100vw"
            priority
          />
        </div>

        <div class="min-w-0 flex-1 flex flex-col">
          <h1 class="text-[clamp(1.75rem,4vw,2.75rem)] leading-[1.05]">{{ mix.title }}</h1>

          <!-- N'apparaît que lorsqu'il y a deux noms distincts à montrer : pas
               d'artiste, ou artiste identique au compte qui a mis en ligne
               (import de son propre mix), et la ligne se tait — sinon on
               lirait « par Nelly Babillon » puis « Dégoté par Nelly Babillon »
               juste en dessous. -->
          <p v-if="credit?.secondary" class="pt-1 text-lg text-tambouille-muted">
            par
            <RouterLink :to="mixCreditRoute(mix)" class="hover:underline">{{
              credit.primary
            }}</RouterLink>
          </p>

          <p class="pb-2.5 pt-3.5 text-base text-tambouille-muted">
            Dégoté par
            <RouterLink
              :to="{ name: 'profile', params: { username: mix.user.username } }"
              class="font-bold text-tambouille-text hover:underline"
            >
              {{ mix.user.displayName }}
            </RouterLink>
            · {{ dateLabel }}
            <template v-if="mix.playlist">
              · dans la playlist
              <RouterLink
                :to="playlistRoute({ ...mix.playlist, user: mix.user })"
                class="font-bold text-tambouille-text hover:underline"
              >
                {{ mix.playlist.title }}
              </RouterLink>
            </template>
          </p>

          <p class="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 pb-5 text-sm">
            <!-- D'où vient le mix. Cliquable vers la page de l'émission quand
                 elle est connue — les mix importés avant que la colonne existe
                 n'en ont pas toujours une, et se contentent alors du nom. -->
            <template v-if="sourceLabel">
              <a
                v-if="mix.sourcePageUrl"
                :href="mix.sourcePageUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="font-bold hover:underline"
              >
                {{ sourceLabel }}
              </a>
              <b v-else>{{ sourceLabel }}</b>
              <span v-if="suiteApresLaSource" class="text-tambouille-faint">·</span>
            </template>
            <b v-if="duration">{{ duration }}</b>
            <span v-if="duration && suiteApresLaDuree" class="text-tambouille-faint">·</span>
            <RouterLink v-for="tag in mix.tags" :key="tag" :to="tagRoute(tag)" class="tb-tag">{{
              tag
            }}</RouterLink>
          </p>

          <!-- Pas de bouton « Écouter » ici : `WaveformPlayer`, juste en dessous,
               en porte déjà un qui fait exactement la même chose. Deux commandes
               identiques à trente pixels l'une de l'autre ne donnent pas le
               choix, elles font douter qu'elles fassent la même chose. -->
          <div class="flex flex-wrap items-center gap-3">
            <!-- Le cœur vit dans son propre composant depuis que les cartes le
                 portent aussi : deux copies auraient fini par diverger. -->
            <FavoriteButton :mix="mix" />
            <AddToPlaylistButton :mix-id="mix.id" />
            <ShareButton
              :url="mixShareUrl(mix)"
              :embed-url="mixEmbedUrl(mix)"
              :embed-height="HAUTEUR_EMBED_MIX"
            />
          </div>

          <div
            v-if="authStore.user?.id === mix.userId"
            class="mt-5 flex items-center gap-5 text-sm"
          >
            <RouterLink :to="mixEditRoute(mix)" class="text-tambouille-muted hover:underline">
              Modifier ce mix
            </RouterLink>
            <button
              :disabled="deleting"
              class="text-tambouille-accent hover:underline disabled:opacity-50"
              @click="removeMix"
            >
              Supprimer ce mix
            </button>
          </div>

          <div class="mt-auto border-b border-tambouille-rule pb-2">
            <WaveformPlayer :mix="mix" />
          </div>
          <p class="flex items-baseline pt-2 text-xs text-tambouille-muted">
            <!-- Aucune condition : ni sur `audioUrl` — les écoutes se comptent
                 aussi dans les widgets —, ni sur le zéro, qui se dit. -->
            <span>{{ mix.playsCount }} {{ mix.playsCount > 1 ? 'écoutes' : 'écoute' }}</span>
            <span v-if="duration" class="ml-auto">{{ duration }}</span>
          </p>
        </div>
      </div>

      <!-- Deux colonnes seulement quand il y a une tracklist à mettre en face du
           texte : sans elle, la colonne de gauche resterait une moitié de page
           vide sous un titre qui annonce son propre vide. -->
      <div
        class="mt-10 grid gap-12"
        :class="{ 'lg:grid-cols-[1.15fr_1fr]': mix.tracklist.length > 0 }"
      >
        <div v-if="mix.tracklist.length > 0" class="min-w-0">
          <p class="tb-eyebrow">Tracklist — {{ mix.tracklist.length }} morceaux</p>
          <ol>
            <li v-for="entry in mix.tracklist" :key="entry.id">
              <component
                :is="timed ? 'button' : 'div'"
                class="grid w-full items-baseline gap-x-4 border-b border-black/10 px-2 py-3 text-left transition"
                :class="[
                  timed && 'cursor-pointer grid-cols-[4.5rem_1fr]',
                  entry.id === currentTrackId
                    ? 'bg-tambouille-accent-wash'
                    : timed && 'hover:bg-tambouille-surface-hover',
                ]"
                @click="timed && playFromTrack(entry)"
              >
                <span
                  v-if="timed"
                  class="text-sm tabular-nums"
                  :class="
                    entry.id === currentTrackId
                      ? 'font-bold text-tambouille-accent'
                      : 'text-tambouille-muted'
                  "
                >
                  {{ formatTime(entry.timecodeSec) }}
                </span>
                <!-- Un des deux noms peut manquer — un jingle, une intro. Le
                     tiret cadratin ne sépare que ce qu'il y a des deux côtés,
                     au lieu de rester suspendu dans le vide. -->
                <span class="min-w-0 text-[15px] text-tambouille-text">
                  <template v-if="entry.artist && entry.title">
                    <span :class="{ 'font-bold': entry.id === currentTrackId }">{{
                      entry.artist
                    }}</span>
                    <span class="text-tambouille-muted"> — {{ entry.title }}</span>
                  </template>
                  <span
                    v-else
                    :class="
                      entry.artist || entry.title
                        ? { 'font-bold': entry.id === currentTrackId }
                        : 'text-tambouille-muted'
                    "
                    >{{ entry.title || entry.artist || 'Sans titre' }}</span
                  >
                </span>
              </component>
            </li>
          </ol>
        </div>

        <div class="min-w-0">
          <template v-if="mix.description">
            <p class="tb-eyebrow">Le mot de la cuisine</p>
            <p class="mb-9 mt-4 whitespace-pre-line text-base leading-relaxed">
              {{ mix.description }}
            </p>
          </template>

          <CommentsSection :mix="mix" @count-changed="onCommentsCountChanged" />

          <div v-if="uploaderProfile" class="pt-9">
            <UploaderCard :profile="uploaderProfile" />
          </div>

          <!-- Sous la carte du compte, et en colonne étroite : d'où les
               mini-cartes. « Aussi de … » prolonge ce que la carte au-dessus
               vient de dire — qui est derrière ce mix — là où « Dans la même
               veine », en bande tout en bas, propose d'aller ailleurs. Les deux
               sections ne se ressemblent donc pas. -->
          <section v-if="duMemeArtiste.length" class="pt-9">
            <p class="tb-eyebrow">Aussi de {{ credit?.primary }}</p>
            <div class="divide-y divide-tambouille-rule pt-2">
              <MixMiniCard v-for="autre in duMemeArtiste" :key="autre.id" :mix="autre" />
            </div>
          </section>
        </div>
      </div>

      <!-- Une bande qui défile, et non plus une grille : la section est en pied
           de page, après les commentaires et la carte du compte. Ce qu'elle
           propose se parcourt du coin de l'œil — l'empiler en pleine largeur
           lui donnait le poids d'une destination.

           `MixGrid` plutôt qu'un Swiper monté ici : c'est déjà la bande de
           « Repris là où tu t'es arrêté⋅e », mêmes cartes sans leurs trois
           commandes, mêmes paliers, mêmes flèches. Deux bandes de mix qui se
           ressemblent doivent être le même composant, sans quoi elles finissent
           par diverger sur un palier que personne ne pense à reporter. -->
      <section v-if="suggestions.length" class="mt-14">
        <p class="tb-eyebrow">Dans la même veine</p>
        <MixGrid :mixes="suggestions" class="mt-4" />
      </section>
    </template>
  </div>
</template>
