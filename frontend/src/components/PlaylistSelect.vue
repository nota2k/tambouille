<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { apiErrorMessage } from '@/utils/apiError'
import { createPlaylist, fetchMyPlaylists } from '@/utils/playlists'
import type { PlaylistRef } from '@/types'

/**
 * Le choix d'une playlist où ranger le mix, ou sa création sur place : quitter la page
 * pour en créer une ferait perdre le formulaire en cours.
 */
const model = defineModel<string>({ required: true })

/** La valeur de l'option qui ouvre la création. Jamais celle d'une playlist. */
const NEW = 'new'

const playlists = ref<PlaylistRef[]>([])
const loaded = ref(false)

const creating = ref(false)
const title = ref('')
const busy = ref(false)
const error = ref('')
const titleField = ref<HTMLInputElement | null>(null)

const choice = computed({
  get: () => (creating.value ? NEW : model.value),
  set: (value) => {
    if (value === NEW) void open()
    else {
      close()
      model.value = value
    }
  },
})

async function open() {
  creating.value = true
  await nextTick()
  // Envoyer le mix avec un titre laissé là ne le rangerait nulle part, sans le
  // dire : le navigateur retient le formulaire tant que ce n'est pas tranché.
  titleField.value?.setCustomValidity('Crée cette playlist, ou choisis-en une autre dans le menu.')
  titleField.value?.focus()
}

function close() {
  creating.value = false
  title.value = ''
  error.value = ''
}

async function create() {
  const cleanTitle = title.value.trim()
  if (!cleanTitle || busy.value) return

  busy.value = true
  error.value = ''
  try {
    const playlist = await createPlaylist({ title: cleanTitle })
    playlists.value.push(playlist)
    model.value = playlist.id
    close()
  } catch (err) {
    error.value = apiErrorMessage(err, 'La playlist n’a pas pu être créée')
  } finally {
    busy.value = false
  }
}

onMounted(async () => {
  try {
    playlists.value = await fetchMyPlaylists()
    // Reçue par l'adresse de la page, elle peut ne plus exister ou être à un autre compte.
    if (!playlists.value.some(({ id }) => id === model.value)) model.value = ''
    loaded.value = true
  } catch {
    // Ranger un mix est facultatif : sans la liste, le champ reste absent.
  }
})
</script>

<template>
  <div v-if="loaded">
    <label for="mix-playlist" class="mb-1.5 block text-tambouille-muted">Playlist</label>
    <select id="mix-playlist" v-model="choice" :disabled="busy" class="w-full tb-field">
      <option value="">Aucune</option>
      <option v-for="playlist in playlists" :key="playlist.id" :value="playlist.id">
        {{ playlist.title }}
      </option>
      <option :value="NEW">+ Nouvelle playlist…</option>
    </select>

    <!-- Pas un `<form>` : ce champ vit déjà dans celui du mix. -->
    <template v-if="creating">
      <div class="mt-2 flex items-stretch">
        <input
          ref="titleField"
          v-model="title"
          type="text"
          maxlength="120"
          placeholder="Titre de la playlist"
          aria-label="Titre de la nouvelle playlist"
          class="tb-field min-w-0 flex-1 border-r-0"
          @keydown.enter.prevent="create"
        />
        <button
          type="button"
          :disabled="busy || !title.trim()"
          class="tb-btn shrink-0"
          @click="create"
        >
          {{ busy ? '…' : 'Créer' }}
        </button>
      </div>
      <p class="mt-1.5 text-xs text-tambouille-muted">
        Description, pochette, ordre et source s'ajoutent ensuite depuis sa page.
      </p>
      <p v-if="error" class="mt-1.5 text-sm text-red-700" role="alert">{{ error }}</p>
    </template>
  </div>
</template>
