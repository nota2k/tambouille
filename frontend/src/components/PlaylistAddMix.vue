<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { apiClient } from '@/api/client'
import { mixCredit } from '@/composables/useMixCredit'
import { apiErrorMessage } from '@/utils/apiError'
import { mediaUrl } from '@/utils/media'
import { addMixToPlaylist } from '@/utils/playlists'
import type { Mix, MixListResponse } from '@/types'

/** Ajouter un mix depuis la page de la playlist : l'un de ceux du site, ou un nouveau. */
const props = defineProps<{ playlistId: string }>()
const emit = defineEmits<{ added: []; close: [] }>()

const query = ref('')
const results = ref<Mix[]>([])
/** Vrai quand `results` répond à la recherche affichée : avant, « aucun mix » serait faux. */
const searched = ref(false)
const error = ref('')
/** Lu à voix haute : l'ajout ne se voit sinon que sur le bouton. */
const status = ref('')
const adding = ref<string | null>(null)
const added = ref(new Set<string>())
const field = ref<HTMLInputElement | null>(null)

let timer: ReturnType<typeof setTimeout> | undefined

async function search(q: string) {
  try {
    const { data } = await apiClient.get<MixListResponse>('/mixes', { params: { q, limit: 10 } })
    // Une réponse lente ne doit pas remplacer celle d'une recherche plus récente.
    if (q !== query.value.trim()) return
    results.value = data.items
    searched.value = true
  } catch (err) {
    if (q === query.value.trim()) error.value = apiErrorMessage(err, 'La recherche a échoué')
  }
}

watch(query, (value) => {
  clearTimeout(timer)
  searched.value = false
  error.value = ''
  const q = value.trim()
  if (q.length < 2) results.value = []
  else timer = setTimeout(() => void search(q), 300)
})

async function add(mix: Mix) {
  if (adding.value || added.value.has(mix.id)) return
  adding.value = mix.id
  error.value = ''
  try {
    await addMixToPlaylist(props.playlistId, mix.id)
    added.value.add(mix.id)
    status.value = `« ${mix.title} » est dans la playlist`
    emit('added')
  } catch (err) {
    error.value = apiErrorMessage(err, 'Le mix n’a pas pu être ajouté')
  } finally {
    adding.value = null
  }
}

onMounted(() => field.value?.focus())
onUnmounted(() => clearTimeout(timer))
</script>

<template>
  <section
    aria-label="Ajouter un mix"
    class="border border-tambouille-border p-4"
    @keydown.esc="$emit('close')"
  >
    <label for="playlist-add-mix" class="mb-1.5 block text-tambouille-muted">
      Chercher un mix sur Tambouille
    </label>
    <input
      id="playlist-add-mix"
      ref="field"
      v-model="query"
      type="search"
      autocomplete="off"
      placeholder="Titre, artiste, tag…"
      class="w-full tb-field"
    />

    <p class="sr-only" role="status">{{ status }}</p>
    <p v-if="error" class="mt-3 text-sm text-red-700" role="alert">{{ error }}</p>
    <p v-else-if="searched && !results.length" class="mt-3 text-sm text-tambouille-muted">
      Aucun mix trouvé.
    </p>

    <ul v-if="results.length" class="mt-3 border-t border-tambouille-border">
      <li
        v-for="mix in results"
        :key="mix.id"
        class="flex items-center gap-3 border-b border-tambouille-border py-2"
      >
        <img
          v-if="mix.coverUrl"
          :src="mediaUrl(mix.coverUrl)"
          loading="lazy"
          decoding="async"
          class="h-11 w-11 shrink-0 object-cover"
          alt=""
        />
        <span v-else class="h-11 w-11 shrink-0 bg-tambouille-surface-hover"></span>
        <span class="min-w-0 flex-1">
          <span class="block truncate font-bold">{{ mix.title }}</span>
          <span class="block truncate text-xs text-tambouille-muted">{{
            mixCredit(mix).primary
          }}</span>
        </span>
        <!-- `aria-disabled` et non `disabled`, qui ferait perdre le focus au clavier. -->
        <button
          type="button"
          class="tb-btn-outline tb-btn-sm min-w-0! shrink-0"
          :class="{ 'pointer-events-none opacity-40': added.has(mix.id) }"
          :aria-disabled="added.has(mix.id) || adding === mix.id"
          :aria-label="
            added.has(mix.id) ? `« ${mix.title} » est ajouté` : `Ajouter « ${mix.title} »`
          "
          @click="add(mix)"
        >
          {{ added.has(mix.id) ? 'Ajouté' : 'Ajouter' }}
        </button>
      </li>
    </ul>

    <p class="mt-4 text-sm">
      Il n'est pas encore sur le site ?
      <RouterLink
        :to="{ name: 'upload', query: { playlist: playlistId } }"
        class="font-bold underline"
        >Déposer un nouveau mix</RouterLink
      >
    </p>
  </section>
</template>
