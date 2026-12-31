<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useSeo } from '@/composables/useSeo'
import { apiErrorMessage } from '@/utils/apiError'
import {
  createPlaylist,
  deletePlaylist,
  fetchPlaylistAt,
  linkPlaylistSource,
  unlinkPlaylistSource,
  updatePlaylist,
} from '@/utils/playlists'
import { mediaUrl } from '@/utils/media'
import { playlistRoute } from '@/utils/routes'
import type { Playlist, PlaylistOrder } from '@/types'

/** Créer une playlist, ou modifier la sienne : la route dit laquelle des deux. */
const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const isNew = computed(() => route.name === 'playlist-new')

useSeo(() => ({
  title: isNew.value ? 'Nouvelle playlist' : 'Modifier la playlist',
  description: 'Une playlist réunit des mix, les tiens ou ceux des autres.',
  noindex: true,
}))

const playlist = ref<Playlist | null>(null)
const loading = ref(true)
const notFound = ref(false)

const title = ref('')
const description = ref('')
const order = ref<PlaylistOrder>('manual')
const cover = ref<File | null>(null)
const coverPreview = ref<string | null>(null)
const saving = ref(false)
const error = ref('')
const removeError = ref('')

/** Passer par date ne se défait pas : revenir au manuel partira de l'ordre par date. */
const losesOrder = computed(
  () => playlist.value?.order === 'manual' && playlist.value.mixesCount > 1,
)

const sourceUrl = ref('')
const sourceBusy = ref(false)
const sourceError = ref('')

function readPlaylist() {
  return fetchPlaylistAt(String(route.params.username), String(route.params.slug))
}

async function load() {
  if (isNew.value) {
    loading.value = false
    return
  }
  try {
    const found = await readPlaylist()
    if (authStore.user?.id !== found.user.id) {
      router.replace(playlistRoute(found))
      return
    }
    playlist.value = found
    title.value = found.title
    description.value = found.description ?? ''
    order.value = found.order
  } catch {
    notFound.value = true
  } finally {
    loading.value = false
  }
}

function dropPreview() {
  if (coverPreview.value) URL.revokeObjectURL(coverPreview.value)
}

function onCoverChange(event: Event) {
  dropPreview()
  cover.value = (event.target as HTMLInputElement).files?.[0] ?? null
  coverPreview.value = cover.value ? URL.createObjectURL(cover.value) : null
}

async function submit() {
  const cleanTitle = title.value.trim()
  if (!cleanTitle || saving.value) return

  saving.value = true
  error.value = ''
  const input = {
    title: cleanTitle,
    description: description.value.trim(),
    order: order.value,
    cover: cover.value,
  }
  try {
    if (playlist.value) {
      await updatePlaylist(playlist.value.id, input)
      router.push(playlistRoute(playlist.value))
    } else {
      router.push(playlistRoute(await createPlaylist(input)))
    }
  } catch (err) {
    error.value = apiErrorMessage(err, 'La playlist n’a pas pu être enregistrée')
  } finally {
    saving.value = false
  }
}

/** Relie ou délie, puis relit la seule source : le reste du formulaire peut être en cours de saisie. */
async function changeSource(change: (id: string) => Promise<void>, fallback: string) {
  if (!playlist.value || sourceBusy.value) return
  sourceBusy.value = true
  sourceError.value = ''
  try {
    await change(playlist.value.id)
    const fresh = await readPlaylist()
    playlist.value.source = fresh.source
    // Relier une source range la playlist par date.
    if (fresh.order !== playlist.value.order) order.value = fresh.order
    playlist.value.order = fresh.order
    sourceUrl.value = ''
  } catch (err) {
    sourceError.value = apiErrorMessage(err, fallback)
  } finally {
    sourceBusy.value = false
  }
}

function link() {
  const url = sourceUrl.value.trim()
  if (!url) return
  // Elle sera affichée en lien : le serveur n'en accepte pas d'autre.
  if (!url.toLowerCase().startsWith('https://')) {
    sourceError.value = 'L’adresse doit commencer par https://'
    return
  }
  return changeSource((id) => linkPlaylistSource(id, url), 'Cette source n’a pas pu être reliée')
}

function unlink() {
  return changeSource(unlinkPlaylistSource, 'La source n’a pas pu être déliée')
}

async function remove() {
  if (!playlist.value) return
  if (!confirm('Supprimer cette playlist ? Ses mix restent en ligne.')) return

  saving.value = true
  removeError.value = ''
  try {
    await deletePlaylist(playlist.value.id)
    router.push({ name: 'profile', params: { username: playlist.value.user.username } })
  } catch (err) {
    removeError.value = apiErrorMessage(err, 'La playlist n’a pas pu être supprimée')
  } finally {
    saving.value = false
  }
}

/** « 31 décembre 2026 à 19:04 » : une relecture a lieu au plus une fois par heure, le jour seul ne dirait rien. */
function formatMoment(iso: string) {
  return new Date(iso).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })
}

onMounted(load)
onBeforeUnmount(dropPreview)
</script>

<template>
  <div class="mx-auto max-w-2xl px-4 py-8">
    <div v-if="loading" class="py-16 text-center text-tambouille-muted">Chargement...</div>

    <div v-else-if="notFound" class="py-16 text-center text-tambouille-muted">
      Cette playlist n'existe pas.
    </div>

    <template v-else>
      <h1 class="mb-6 text-2xl font-bold">
        {{ isNew ? 'Nouvelle playlist' : 'Modifier la playlist' }}
      </h1>

      <form id="playlist-form" class="space-y-5" @submit.prevent="submit">
        <div>
          <label for="playlist-title" class="mb-1 block text-sm text-tambouille-muted">Titre</label>
          <input
            id="playlist-title"
            v-model="title"
            type="text"
            required
            maxlength="120"
            class="w-full tb-field"
          />
          <p class="mt-1.5 break-all text-xs text-tambouille-muted">
            <template v-if="playlist">
              Son adresse, /playlists/{{ playlist.user.username }}/{{ playlist.slug }}, ne change
              pas.
            </template>
            <template v-else>Son adresse en est tirée, et ne changera plus.</template>
          </p>
        </div>

        <div>
          <label for="playlist-description" class="mb-1 block text-sm text-tambouille-muted"
            >Description</label
          >
          <textarea
            id="playlist-description"
            v-model="description"
            rows="4"
            maxlength="2000"
            class="w-full tb-field"
          />
        </div>

        <div>
          <label for="playlist-cover" class="mb-1 block text-sm text-tambouille-muted"
            >Pochette</label
          >
          <input
            id="playlist-cover"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            class="w-full text-sm text-tambouille-muted file:mr-4 file:rounded-none file:border-0 file:bg-tambouille-surface-hover file:px-4 file:py-2 file:font-semibold hover:file:bg-tambouille-border"
            @change="onCoverChange"
          />
          <p class="mt-1.5 text-xs text-tambouille-muted">
            Sans pochette, la playlist montre celles de ses premiers mix.
          </p>
          <img
            v-if="coverPreview || playlist?.coverUrl"
            :src="coverPreview ?? mediaUrl(playlist?.coverUrl)"
            decoding="async"
            class="mt-3 h-32 w-32 object-cover"
            alt=""
          />
        </div>

        <fieldset>
          <legend class="mb-1 text-sm text-tambouille-muted">Ordre des mix</legend>
          <label class="flex items-baseline gap-2 py-1">
            <input v-model="order" type="radio" value="manual" :disabled="!!playlist?.source" />
            <span>Le mien : je place chaque mix, les nouveaux arrivent à la fin</span>
          </label>
          <label class="flex items-baseline gap-2 py-1">
            <input v-model="order" type="radio" value="date" />
            <span>Par date de parution, du plus récent au plus ancien : pour une émission</span>
          </label>
          <p v-if="playlist?.source" class="mt-1.5 text-xs text-tambouille-muted">
            Reliée à une source, la playlist reste rangée par date.
          </p>
          <p v-else-if="losesOrder && order === 'date'" class="mt-1.5 text-sm" role="status">
            En enregistrant, tu perdras l'ordre que tu as choisi.
          </p>
        </fieldset>

        <p v-if="error" class="text-sm text-red-700" role="alert">{{ error }}</p>

        <!-- Avant la source : la relier ou la délier agit tout de suite, sans « Enregistrer ». -->
        <div class="flex flex-wrap items-center gap-3">
          <button type="submit" :disabled="saving" class="tb-btn">
            {{ isNew ? 'Créer la playlist' : 'Enregistrer' }}
          </button>
          <RouterLink
            :to="
              playlist
                ? playlistRoute(playlist)
                : { name: 'profile', params: { username: authStore.user?.username } }
            "
            class="tb-btn-outline"
          >
            Annuler
          </RouterLink>
        </div>
      </form>

      <section v-if="playlist" class="mt-8 border-t border-tambouille-border pt-6">
        <h2 class="text-lg font-bold">Remplir automatiquement</h2>

        <template v-if="playlist.source">
          <p class="mt-2 text-sm">
            Reliée à
            <a
              :href="playlist.source.url"
              target="_blank"
              rel="noopener noreferrer"
              class="font-bold hover:underline"
              >{{ playlist.source.label }}</a><template v-if="playlist.source.fetchedAt"
              >, relue le {{ formatMoment(playlist.source.fetchedAt) }}</template
            >.
          </p>
          <p v-if="playlist.source.lastError" class="mt-2 text-sm text-red-700">
            Dernière relecture en échec : {{ playlist.source.lastError }}
          </p>
          <button type="button" :disabled="sourceBusy" class="mt-3 tb-btn-outline" @click="unlink">
            {{ sourceBusy ? 'Un instant…' : 'Délier' }}
          </button>
          <p class="mt-1.5 text-xs text-tambouille-muted">
            Les épisodes déjà arrivés restent dans la playlist.
          </p>
        </template>

        <form v-else class="mt-2" @submit.prevent="link">
          <label for="playlist-source" class="mb-1 block text-sm text-tambouille-muted"
            >Adresse de l'émission : compte Mixcloud, page LYL Radio, membre du forum, flux
            RSS…</label
          >
          <div class="flex items-stretch">
            <input
              id="playlist-source"
              v-model="sourceUrl"
              type="url"
              placeholder="https://"
              class="tb-field min-w-0 flex-1 border-r-0"
            />
            <button
              type="submit"
              :disabled="sourceBusy || !sourceUrl.trim()"
              class="tb-btn shrink-0"
            >
              {{ sourceBusy ? 'Lecture…' : 'Relier' }}
            </button>
          </div>
          <p class="mt-1.5 text-xs text-tambouille-muted">
            Seuls les prochains épisodes arriveront, et leur audio reste chez la source. Son nom et
            cette adresse seront visibles par tout le monde : n'y mets pas de flux privé.
          </p>
          <p v-if="losesOrder" class="mt-1.5 text-sm">
            Relier une source range la playlist par date : tu perdras l'ordre que tu as choisi.
          </p>
        </form>
        <p v-if="sourceError" class="mt-2 text-sm text-red-700" role="alert">{{ sourceError }}</p>
      </section>
      <p v-else class="mt-5 text-sm text-tambouille-muted">
        Une fois la playlist créée, tu pourras la relier à une source pour qu'elle se remplisse
        seule.
      </p>

      <div v-if="playlist" class="mt-8 border-t border-tambouille-border pt-6">
        <button
          type="button"
          :disabled="saving"
          class="py-2 text-sm text-red-700 hover:underline disabled:opacity-50"
          @click="remove"
        >
          Supprimer la playlist
        </button>
        <p class="text-xs text-tambouille-muted">Ses mix restent en ligne.</p>
        <p v-if="removeError" class="mt-2 text-sm text-red-700" role="alert">{{ removeError }}</p>
      </div>
    </template>
  </div>
</template>
