<script setup lang="ts">
import { computed } from 'vue'

/**
 * Un champ, son libellé, son aide et son erreur, liés pour un lecteur d'écran.
 * Le contrôle est dans la fente, qui lui passe `control` à poser par `v-bind`.
 */
const props = defineProps<{ id: string; label: string; hint?: string; error?: string }>()

const control = computed(() => ({
  id: props.id,
  'aria-invalid': props.error ? ('true' as const) : undefined,
  'aria-describedby':
    [props.hint && `${props.id}-hint`, props.error && `${props.id}-error`]
      .filter(Boolean)
      .join(' ') || undefined,
  class: ['tb-field min-h-11', props.error && 'border-red-700 ring-1 ring-red-700'],
}))
</script>

<template>
  <div class="min-w-0">
    <label :for="id" class="mb-1 block text-sm text-tambouille-muted">{{ label }}</label>
    <slot :control="control" />
    <p v-if="hint" :id="`${id}-hint`" class="mt-1 text-sm text-tambouille-muted">{{ hint }}</p>
    <p
      v-if="error"
      :id="`${id}-error`"
      class="mt-1 text-sm font-bold text-red-700 first-letter:uppercase"
    >
      {{ error }}
    </p>
  </div>
</template>
