<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useSeo } from '@/composables/useSeo'
import { apiErrorMessage } from '@/utils/apiError'
import {
  createChannel,
  deleteChannel,
  fetchChannel,
  linkChannelSource,
  unlinkChannelSource,
  updateChannel,
} from '@/utils/channels'
import { mediaUrl } from '@/utils/media'
import { channelRoute } from '@/utils/routes'
import type { Channel } from '@/types'

/** Créer une chaîne, ou modifier la sienne : la route dit laquelle des deux. */
const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const isNew = computed(() => route.name === 'channel-new')

useSeo(() => ({
  title: isNew.value ? 'Nouvelle chaîne' : 'Modifier la chaîne',
  description: 'Une chaîne réunit les épisodes d’une émission.',
  noindex: true,
}))

const channel = ref<Channel | null>(null)
const loading = ref(true)
const notFound = ref(false)

const title = ref('')
const description = ref('')
const cover = ref<File | null>(null)
const coverPreview = ref<string | null>(null)
const saving = ref(false)
const error = ref('')
const removeError = ref('')

const sourceUrl = ref('')
const sourceBusy = ref(false)
const sourceError = ref('')

function readChannel() {
  return fetchChannel(String(route.params.username), String(route.params.slug))
}

async function load() {
  if (isNew.value) {
    loading.value = false
    return
  }
  try {
    const found = await readChannel()
    if (authStore.user?.id !== found.user.id) {
      router.replace(channelRoute(found))
      return
    }
    channel.value = found
    title.value = found.title
    description.value = found.description ?? ''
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
    cover: cover.value,
  }
  try {
    if (channel.value) {
      await updateChannel(channel.value.id, input)
      router.push(channelRoute(channel.value))
    } else {
      router.push(channelRoute(await createChannel(input)))
    }
  } catch (err) {
    error.value = apiErrorMessage(err, 'La chaîne n’a pas pu être enregistrée')
  } finally {
    saving.value = false
  }
}

/** Relie ou délie, puis relit la seule source : le reste du formulaire peut être en cours de saisie. */
async function changeSource(change: (id: string) => Promise<void>, fallback: string) {
  if (!channel.value || sourceBusy.value) return
  sourceBusy.value = true
  sourceError.value = ''
  try {
    await change(channel.value.id)
    channel.value.source = (await readChannel()).source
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
  return changeSource((id) => linkChannelSource(id, url), 'Cette source n’a pas pu être reliée')
}

function unlink() {
  return changeSource(unlinkChannelSource, 'La source n’a pas pu être déliée')
}

async function remove() {
  if (!channel.value) return
  if (!confirm('Supprimer cette chaîne ? Ses mix restent en ligne, hors de toute chaîne.')) return

  saving.value = true
  removeError.value = ''
  try {
    await deleteChannel(channel.value.id)
    router.push({ name: 'profile', params: { username: channel.value.user.username } })
  } catch (err) {
    removeError.value = apiErrorMessage(err, 'La chaîne n’a pas pu être supprimée')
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
      Cette chaîne n'existe pas.
    </div>

    <template v-else>
      <h1 class="mb-6 text-2xl font-bold">
        {{ isNew ? 'Nouvelle chaîne' : 'Modifier la chaîne' }}
      </h1>

      <form id="channel-form" class="space-y-5" @submit.prevent="submit">
        <div>
          <label for="channel-title" class="mb-1 block text-sm text-tambouille-muted">Titre</label>
          <input
            id="channel-title"
            v-model="title"
            type="text"
            required
            maxlength="120"
            class="w-full tb-field"
          />
          <p class="mt-1.5 break-all text-xs text-tambouille-muted">
            <template v-if="channel">
              Son adresse, /chaines/{{ channel.user.username }}/{{ channel.slug }}, ne change pas.
            </template>
            <template v-else>Son adresse en est tirée, et ne changera plus.</template>
          </p>
        </div>

        <div>
          <label for="channel-description" class="mb-1 block text-sm text-tambouille-muted"
            >Description</label
          >
          <textarea
            id="channel-description"
            v-model="description"
            rows="4"
            maxlength="2000"
            class="w-full tb-field"
          />
        </div>

        <div>
          <label for="channel-cover" class="mb-1 block text-sm text-tambouille-muted"
            >Pochette</label
          >
          <input
            id="channel-cover"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            class="w-full text-sm text-tambouille-muted file:mr-4 file:rounded-none file:border-0 file:bg-tambouille-surface-hover file:px-4 file:py-2 file:font-semibold hover:file:bg-tambouille-border"
            @change="onCoverChange"
          />
          <p class="mt-1.5 text-xs text-tambouille-muted">
            Sans pochette, la chaîne montre celle de son dernier mix.
          </p>
          <img
            v-if="coverPreview || channel?.coverUrl"
            :src="coverPreview ?? mediaUrl(channel?.coverUrl)"
            decoding="async"
            class="mt-3 h-32 w-32 object-cover"
            alt=""
          />
        </div>

        <p v-if="error" class="text-sm text-red-700" role="alert">{{ error }}</p>

        <!-- Avant la source : la relier ou la délier agit tout de suite, sans « Enregistrer ». -->
        <div class="flex flex-wrap items-center gap-3">
          <button type="submit" :disabled="saving" class="tb-btn">
            {{ isNew ? 'Créer la chaîne' : 'Enregistrer' }}
          </button>
          <RouterLink
            :to="
              channel
                ? channelRoute(channel)
                : { name: 'profile', params: { username: authStore.user?.username } }
            "
            class="tb-btn-outline"
          >
            Annuler
          </RouterLink>
        </div>
      </form>

      <section v-if="channel" class="mt-8 border-t border-tambouille-border pt-6">
        <h2 class="text-lg font-bold">Remplir automatiquement</h2>

        <template v-if="channel.source">
          <p class="mt-2 text-sm">
            Reliée à
            <a
              :href="channel.source.url"
              target="_blank"
              rel="noopener noreferrer"
              class="font-bold hover:underline"
              >{{ channel.source.label }}</a
            ><template v-if="channel.source.fetchedAt"
              >, relue le {{ formatMoment(channel.source.fetchedAt) }}</template
            >.
          </p>
          <p v-if="channel.source.lastError" class="mt-2 text-sm text-red-700">
            Dernière relecture en échec : {{ channel.source.lastError }}
          </p>
          <button type="button" :disabled="sourceBusy" class="mt-3 tb-btn-outline" @click="unlink">
            {{ sourceBusy ? 'Un instant…' : 'Délier' }}
          </button>
          <p class="mt-1.5 text-xs text-tambouille-muted">
            Les épisodes déjà arrivés restent dans la chaîne.
          </p>
        </template>

        <form v-else class="mt-2" @submit.prevent="link">
          <label for="channel-source" class="mb-1 block text-sm text-tambouille-muted"
            >Adresse de l'émission : compte Mixcloud, page LYL Radio, flux RSS…</label
          >
          <div class="flex items-stretch">
            <input
              id="channel-source"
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
        </form>
        <p v-if="sourceError" class="mt-2 text-sm text-red-700" role="alert">{{ sourceError }}</p>
      </section>
      <p v-else class="mt-5 text-sm text-tambouille-muted">
        Une fois la chaîne créée, tu pourras la relier à une source pour qu'elle se remplisse seule.
      </p>

      <div v-if="channel" class="mt-8 border-t border-tambouille-border pt-6">
        <button
          type="button"
          :disabled="saving"
          class="py-2 text-sm text-red-700 hover:underline disabled:opacity-50"
          @click="remove"
        >
          Supprimer la chaîne
        </button>
        <p class="text-xs text-tambouille-muted">Ses mix restent en ligne, hors de toute chaîne.</p>
        <p v-if="removeError" class="mt-2 text-sm text-red-700" role="alert">{{ removeError }}</p>
      </div>
    </template>
  </div>
</template>
