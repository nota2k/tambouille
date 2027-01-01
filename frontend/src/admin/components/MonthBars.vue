<script setup lang="ts">
import { computed } from 'vue'

/** Un nombre par mois, en barres. Les mois arrivent en `AAAA-MM`, du plus ancien au plus récent. */
const props = defineProps<{ title: string; months: { month: string; count: number }[] }>()

// Le mois est déjà celui de Paris : on le nomme en temps universel, de bout en bout,
// pour que le fuseau du navigateur ne le fasse pas glisser.
function monthName(month: string, options: Intl.DateTimeFormatOptions) {
  const [year, number] = month.split('-').map(Number) as [number, number]
  return new Date(Date.UTC(year, number - 1, 1)).toLocaleDateString('fr-FR', {
    ...options,
    timeZone: 'UTC',
  })
}

const bars = computed(() => {
  const max = Math.max(1, ...props.months.map(({ count }) => count))
  return props.months.map(({ month, count }) => ({
    month,
    count: count.toLocaleString('fr-FR'),
    // Le reste de la hauteur va au nombre ; une petite valeur garde un trait visible.
    height: count ? Math.max(2, (count / max) * 86) : 0,
    short: monthName(month, { month: 'short' }),
    long: monthName(month, { month: 'long', year: 'numeric' }),
  }))
})
</script>

<template>
  <section class="min-w-0">
    <h2 class="mb-3.5 text-lg">{{ title }}</h2>
    <div aria-hidden="true">
      <div
        class="flex h-[190px] items-end gap-1.5 border-b border-black text-[13px] max-[800px]:gap-[3px] max-[800px]:text-[11px]"
      >
        <div
          v-for="bar in bars"
          :key="bar.month"
          data-bar
          class="flex h-full min-w-0 flex-1 flex-col items-center justify-end"
        >
          <span>{{ bar.count }}</span>
          <i
            class="mt-[3px] block w-full bg-tambouille-accent"
            :style="{ height: `${bar.height}%` }"
          />
        </div>
      </div>
      <!-- Sur téléphone, un nom de mois sur deux : les douze ne tiennent pas. -->
      <div class="flex gap-1.5 pt-1 text-xs text-tambouille-muted max-[800px]:gap-[3px]">
        <span
          v-for="bar in bars"
          :key="bar.month"
          class="min-w-0 flex-1 text-center whitespace-nowrap max-[800px]:even:invisible"
          >{{ bar.short }}</span
        >
      </div>
    </div>
    <ul class="sr-only">
      <li v-for="bar in bars" :key="bar.month">{{ bar.long }} : {{ bar.count }}</li>
    </ul>
  </section>
</template>
