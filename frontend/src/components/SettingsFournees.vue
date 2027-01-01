<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { apiClient } from '@/api/client'
import type { AdminFournee } from '@/types'
import { apiErrorStatus } from '@/utils/apiError'
import { formatDay, parisToday, statusLabel } from '@/utils/fournee'

/** La liste des fournées, dans les réglages d'un administrateur. */
const emit = defineEmits<{ denied: [] }>()

/** `null` tant que l'API n'a pas répondu. */
const items = ref<AdminFournee[] | null>(null)
const failed = ref(false)
const today = parisToday()

async function load() {
  failed.value = false
  try {
    const { data } = await apiClient.get<{ items: AdminFournee[] }>('/admin/fournees')
    items.value = data.items
  } catch (error) {
    // Le droit a été retiré depuis la dernière lecture du compte.
    if (apiErrorStatus(error) === 403) emit('denied')
    else failed.value = true
  }
}

onMounted(load)

function dates({ startsOn, endsOn }: AdminFournee): string {
  if (!startsOn && !endsOn) return 'Sans dates'
  return `${startsOn ? formatDay(startsOn) : '…'} → ${endsOn ? formatDay(endsOn) : '…'}`
}

const tagStyles = {
  draft: 'bg-[#ffd76e] text-black',
  published: 'bg-black text-white',
  paused: '',
}
</script>

<template>
  <div>
    <RouterLink :to="{ name: 'fournee-new' }" class="mb-4 tb-btn">Nouvelle fournée</RouterLink>

    <div v-if="failed">
      <p class="mb-3 text-sm text-red-500">Les fournées n'ont pas pu être chargées.</p>
      <button type="button" class="tb-btn-outline" @click="load">Réessayer</button>
    </div>
    <p v-else-if="!items" class="text-sm text-tambouille-muted">Chargement…</p>
    <p v-else-if="!items.length" class="text-sm text-tambouille-muted">
      Aucune fournée pour l'instant.
    </p>
    <ul v-else class="border border-tambouille-border bg-tambouille-surface">
      <li
        v-for="fournee in items"
        :key="fournee.id"
        class="border-b border-tambouille-border last:border-b-0"
      >
        <RouterLink
          :to="{ name: 'fournee-edit', params: { id: fournee.id } }"
          class="flex gap-3 p-4 hover:bg-tambouille-surface-hover"
        >
          <span
            class="w-3.5 shrink-0"
            :style="{ background: fournee.color }"
            aria-hidden="true"
          ></span>
          <span class="w-12 shrink-0">N°{{ fournee.number }}</span>
          <span
            class="flex min-w-0 flex-1 flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between"
          >
            <span class="min-w-0 break-words">
              <span class="block font-display text-lg font-bold">
                {{ fournee.title.trim() || 'Sans titre' }}
              </span>
              <span class="block text-sm text-tambouille-muted">
                {{ fournee.mixes.length }} mix<template v-if="fournee.curator">
                  · choisis par {{ fournee.curator }}</template
                >
              </span>
              <span class="block text-sm text-tambouille-muted">{{ dates(fournee) }}</span>
            </span>
            <span
              class="shrink-0 border-2 border-black px-2 py-0.5 text-sm font-bold"
              :class="tagStyles[fournee.status]"
            >
              {{ statusLabel(fournee, today) }}
            </span>
          </span>
        </RouterLink>
      </li>
    </ul>
  </div>
</template>
