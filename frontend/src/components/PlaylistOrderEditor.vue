<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import { mixCredit } from '@/composables/useMixCredit'
import { apiErrorMessage } from '@/utils/apiError'
import { mediaUrl } from '@/utils/media'
import { fetchAllPlaylistMixes, moveMixInPlaylist } from '@/utils/playlists'
import type { Mix } from '@/types'

/**
 * Changer l'ordre d'une playlist, sur la liste entière et non une page : sans
 * cela un mix ne passerait pas d'une page à l'autre.
 *
 * Chaque ligne se glisse à la souris. Les boutons font la même chose au clavier,
 * et au doigt, où le glisser du navigateur n'existe pas.
 */
const props = defineProps<{ playlistId: string }>()
defineEmits<{ done: [] }>()

const mixes = ref<Mix[]>([])
const loading = ref(true)
const saving = ref(false)
const error = ref('')
/** Lu à voix haute après chaque déplacement : le changement est sinon visuel seulement. */
const status = ref('')
const list = ref<HTMLElement | null>(null)

const dragged = ref<string | null>(null)
/** L'ordre d'avant le glisser, à rétablir si la ligne est lâchée ailleurs. */
let beforeDrag: Mix[] = []

async function load() {
  loading.value = true
  try {
    mixes.value = await fetchAllPlaylistMixes(props.playlistId)
  } catch (err) {
    error.value = apiErrorMessage(err, 'La liste n’a pas pu être chargée')
  } finally {
    loading.value = false
  }
}

/** Enregistre la place qu'occupe maintenant ce mix ; relit la liste si le serveur refuse. */
async function save(mix: Mix) {
  const index = mixes.value.indexOf(mix)
  saving.value = true
  error.value = ''
  try {
    await moveMixInPlaylist(props.playlistId, mix.id, mixes.value[index + 1]?.id ?? null)
    status.value = `« ${mix.title} » est en position ${index + 1} sur ${mixes.value.length}`
  } catch (err) {
    await load()
    error.value = apiErrorMessage(err, 'Le mix n’a pas pu être déplacé')
  } finally {
    saving.value = false
  }
}

function place(mix: Mix, to: number) {
  mixes.value.splice(mixes.value.indexOf(mix), 1)
  mixes.value.splice(to, 0, mix)
}

async function move(mix: Mix, to: number, button: string) {
  place(mix, to)
  await save(mix)
  // La ligne a changé de place, donc le bouton a perdu le focus. Arrivé au bout,
  // il est inactif : c'est celui de l'autre sens qui le reprend.
  await nextTick()
  const row = list.value?.querySelector(`[data-mix="${mix.id}"]`)
  const target = row?.querySelector<HTMLButtonElement>(`[data-move="${button}"]:not(:disabled)`)
  ;(target ?? row?.querySelector<HTMLButtonElement>('button:not(:disabled)'))?.focus()
}

function onDragStart(event: DragEvent, mix: Mix) {
  dragged.value = mix.id
  beforeDrag = [...mixes.value]
  // Firefox n'entame pas le glisser sans donnée.
  event.dataTransfer?.setData('text/plain', mix.title)
}

function onDragOver(index: number) {
  const mix = mixes.value.find(({ id }) => id === dragged.value)
  if (mix && mixes.value[index] !== mix) place(mix, index)
}

function onDrop() {
  const mix = mixes.value.find(({ id }) => id === dragged.value)
  dragged.value = null
  if (mix && beforeDrag.indexOf(mix) !== mixes.value.indexOf(mix)) void save(mix)
}

/** Vient après `drop`, qui a alors déjà tranché ; seul, il annule. */
function onDragEnd() {
  if (dragged.value) mixes.value = beforeDrag
  dragged.value = null
}

onMounted(load)
</script>

<template>
  <section aria-label="Changer l'ordre">
    <div class="flex flex-wrap items-center justify-between gap-3 pb-3">
      <p class="text-sm text-tambouille-muted">
        Sers-toi des flèches, ou glisse un mix à la souris. Chaque changement est enregistré.
      </p>
      <button type="button" class="tb-btn" @click="$emit('done')">Terminé</button>
    </div>

    <p class="sr-only" role="status">{{ status }}</p>
    <p v-if="error" class="pb-3 text-sm text-red-700" role="alert">{{ error }}</p>
    <p v-if="loading" class="py-8 text-center text-tambouille-muted">Chargement...</p>

    <ol
      v-else
      ref="list"
      class="border-t border-tambouille-border"
      @dragover.prevent
      @drop="onDrop"
    >
      <li
        v-for="(mix, index) in mixes"
        :key="mix.id"
        :data-mix="mix.id"
        :draggable="!saving"
        class="flex cursor-grab items-center gap-3 border-b border-tambouille-border py-2"
        :class="{ 'opacity-40': dragged === mix.id }"
        @dragstart="onDragStart($event, mix)"
        @dragover="onDragOver(index)"
        @dragend="onDragEnd"
      >
        <span class="w-7 shrink-0 text-right text-sm tabular-nums text-tambouille-muted">{{
          index + 1
        }}</span>
        <img
          v-if="mix.coverUrl"
          :src="mediaUrl(mix.coverUrl)"
          loading="lazy"
          decoding="async"
          draggable="false"
          class="h-11 w-11 shrink-0 object-cover max-sm:hidden"
          alt=""
        />
        <span v-else class="h-11 w-11 shrink-0 bg-tambouille-surface-hover max-sm:hidden"></span>
        <span class="min-w-0 flex-1">
          <span class="block truncate font-bold">{{ mix.title }}</span>
          <span class="block truncate text-xs text-tambouille-muted">{{
            mixCredit(mix).primary
          }}</span>
        </span>
        <span class="flex shrink-0">
          <button
            v-for="{ name, label, to, path } in [
              { name: 'top', label: 'en tête', to: 0, path: 'M6 5h12v2H6zM12 9l6 6H6z' },
              { name: 'up', label: 'plus haut', to: index - 1, path: 'M12 8l6 6H6z' },
              { name: 'down', label: 'plus bas', to: index + 1, path: 'M12 16l-6-6h12z' },
              {
                name: 'bottom',
                label: 'à la fin',
                to: mixes.length - 1,
                path: 'M6 17h12v2H6zM12 15L6 9h12z',
              },
            ]"
            :key="name"
            type="button"
            :data-move="name"
            :disabled="saving || to < 0 || to >= mixes.length || to === index"
            :aria-label="`Placer « ${mix.title} » ${label}`"
            :title="`Placer ${label}`"
            class="flex h-11 w-9 items-center justify-center hover:bg-tambouille-surface-hover disabled:opacity-25"
            @click="move(mix, to, name)"
          >
            <svg viewBox="0 0 24 24" class="h-5 w-5 fill-current" aria-hidden="true">
              <path :d="path" />
            </svg>
          </button>
        </span>
      </li>
    </ol>
  </section>
</template>
