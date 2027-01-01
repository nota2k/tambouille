<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { apiClient } from '@/api/client'
import { mixCredit } from '@/composables/useMixCredit'
import type { Mix, MixListResponse } from '@/types'
import { mediaUrl } from '@/utils/media'
import FormField from './FormField.vue'

/** Les mix d'une fournée, dans l'ordre du bandeau : chercher, ranger, retirer. */
const props = defineProps<{ expected: number; error?: string }>()
const mixes = defineModel<Mix[]>({ required: true })

/** Au-delà, l'API refuse. */
const MAX_MIXES = 10

const root = ref<HTMLElement | null>(null)
/** Lu à voix haute : un déplacement ne se voit sinon que dans la liste. */
const status = ref('')

const count = computed(() => `${mixes.value.length} mix sur ${props.expected}`)
const extra = computed(() => mixes.value.length - props.expected)

// --- La recherche -----------------------------------------------------------

const query = ref('')
const results = ref<Mix[]>([])
/** Vrai quand `results` répond à la recherche affichée : avant, « aucun mix » serait faux. */
const searched = ref(false)
const searchFailed = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

const offers = computed(() => {
  const chosen = new Set(mixes.value.map(({ id }) => id))
  return results.value.filter(({ id }) => !chosen.has(id))
})

async function search(q: string) {
  try {
    const { data } = await apiClient.get<MixListResponse>('/mixes', { params: { q, limit: 20 } })
    // Une réponse lente ne doit pas remplacer celle d'une recherche plus récente.
    if (q !== query.value.trim()) return
    results.value = data.items
    searched.value = true
  } catch {
    if (q === query.value.trim()) searchFailed.value = true
  }
}

watch(query, (value) => {
  clearTimeout(timer)
  searched.value = false
  searchFailed.value = false
  const q = value.trim()
  if (q.length < 2) results.value = []
  else timer = setTimeout(() => void search(q), 300)
})
onUnmounted(() => clearTimeout(timer))

// --- La sélection -----------------------------------------------------------

const focusSearch = () => root.value?.querySelector<HTMLElement>('input')?.focus()

async function add(mix: Mix) {
  mixes.value = [...mixes.value, mix]
  query.value = ''
  results.value = []
  await nextTick()
  status.value = `« ${mix.title} » ajouté, ${count.value}`
  focusSearch()
}

/** Le bouton voulu d'une ligne, ou un autre de la même s'il est devenu inactif. */
function focusRow(id: string, action: string) {
  const row = [...(root.value?.querySelectorAll<HTMLElement>('[data-mix]') ?? [])].find(
    (el) => el.dataset.mix === id,
  )
  const target =
    row?.querySelector<HTMLElement>(`[data-action="${action}"]:not(:disabled)`) ??
    row?.querySelector<HTMLElement>('button:not(:disabled)')
  target?.focus()
}

async function move(mix: Mix, to: number, action: string) {
  const next = mixes.value.filter(({ id }) => id !== mix.id)
  next.splice(to, 0, mix)
  mixes.value = next
  await nextTick()
  status.value = `« ${mix.title} » est en position ${to + 1} sur ${next.length}`
  focusRow(mix.id, action)
}

async function remove(index: number) {
  const removed = mixes.value[index]!
  const next = mixes.value.filter((_, i) => i !== index)
  mixes.value = next
  await nextTick()
  status.value = `« ${removed.title} » retiré, ${count.value}`
  // Celui qui a pris sa place, ou le dernier qui reste.
  const neighbour = next[index] ?? next.at(-1)
  if (neighbour) focusRow(neighbour.id, 'remove')
  else focusSearch()
}
</script>

<template>
  <div ref="root">
    <p class="mb-2 font-bold" :class="{ 'text-red-700': extra > 0 }">
      {{ count
      }}<template v-if="extra > 0"> : enlèves-en {{ extra === 1 ? 'un' : extra }}</template>
    </p>
    <p class="sr-only" aria-live="polite">{{ status }}</p>

    <ol v-if="mixes.length" class="mb-3 border border-tambouille-border">
      <li
        v-for="(mix, index) in mixes"
        :key="mix.id"
        :data-mix="mix.id"
        class="flex items-center gap-2 border-b border-tambouille-border py-1.5 pl-2 last:border-b-0"
      >
        <span class="w-5 shrink-0 text-sm tabular-nums text-tambouille-muted">{{ index + 1 }}</span>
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
          <span class="line-clamp-2 leading-tight font-bold break-words">{{ mix.title }}</span>
          <span class="block truncate text-xs text-tambouille-muted">{{
            mixCredit(mix).primary
          }}</span>
        </span>
        <span class="flex shrink-0">
          <button
            v-for="{ action, label, to, sign } in [
              { action: 'up', label: 'Monter', to: index - 1, sign: '↑' },
              { action: 'down', label: 'Descendre', to: index + 1, sign: '↓' },
            ]"
            :key="action"
            type="button"
            :data-action="action"
            :disabled="to < 0 || to >= mixes.length"
            :aria-label="`${label} « ${mix.title} »`"
            :title="label"
            class="h-11 w-9 text-lg hover:bg-tambouille-surface-hover disabled:opacity-25"
            @click="move(mix, to, action)"
          >
            {{ sign }}
          </button>
          <button
            type="button"
            data-action="remove"
            :aria-label="`Retirer « ${mix.title} »`"
            title="Retirer"
            class="h-11 w-9 text-lg hover:bg-tambouille-surface-hover disabled:opacity-25"
            @click="remove(index)"
          >
            ×
          </button>
        </span>
      </li>
    </ol>

    <FormField id="fournee-mixIds" v-slot="{ control }" label="Ajouter un mix" :error="error">
      <input
        v-bind="control"
        v-model="query"
        type="search"
        autocomplete="off"
        placeholder="Titre, artiste ou tag"
      />
    </FormField>

    <div aria-live="polite">
      <p v-if="searchFailed" class="mt-2 text-sm text-red-700">
        La recherche a échoué. Change un mot pour la relancer.
      </p>
      <p v-else-if="searched && !offers.length" class="mt-2 text-sm text-tambouille-muted">
        {{ results.length ? 'Les mix trouvés sont déjà dans la fournée.' : 'Aucun mix trouvé.' }}
      </p>
      <p
        v-else-if="offers.length && mixes.length >= MAX_MIXES"
        class="mt-2 text-sm text-tambouille-muted"
      >
        Dix mix au plus : retires-en un avant d'en ajouter.
      </p>
    </div>

    <ul
      v-if="offers.length"
      data-lenis-prevent
      class="mt-2 max-h-72 overflow-y-auto border border-black"
    >
      <li
        v-for="mix in offers"
        :key="mix.id"
        :data-offer="mix.id"
        class="border-b border-tambouille-border last:border-b-0"
      >
        <button
          type="button"
          :disabled="mixes.length >= MAX_MIXES"
          :aria-label="`Ajouter « ${mix.title} »`"
          class="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-tambouille-surface-hover disabled:opacity-40"
          @click="add(mix)"
        >
          <span class="min-w-0">
            <span class="block leading-tight font-bold break-words">{{ mix.title }}</span>
            <span class="block truncate text-xs text-tambouille-muted">{{
              mixCredit(mix).primary
            }}</span>
          </span>
          <span class="shrink-0 text-sm underline">Ajouter</span>
        </button>
      </li>
    </ul>
  </div>
</template>
