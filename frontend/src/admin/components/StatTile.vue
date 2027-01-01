<script setup lang="ts">
import { RouterLink, type RouteLocationRaw } from 'vue-router'

/**
 * Une case de l'accueil : un nombre, ce qu'il compte, et dessous les ajouts des
 * 30 derniers jours (`recent`) ou une précision en `slot`.
 */
defineProps<{ label: string; total: number; recent?: number; to?: RouteLocationRaw }>()
</script>

<template>
  <component
    :is="to ? RouterLink : 'div'"
    :to="to"
    data-tile
    class="block min-w-0 border-r border-b border-tambouille-border px-[18px] py-4"
    :class="{ 'hover:bg-tambouille-bg-vector': to }"
  >
    <span class="block">{{ label }}</span>
    <b class="font-display my-1 block text-[27px] leading-[1.1] min-[801px]:text-[34px]">{{
      total.toLocaleString('fr-FR')
    }}</b>
    <span class="block text-sm text-tambouille-muted">
      <template v-if="recent !== undefined">
        <span class="font-bold text-[#0b6b3a]">+{{ recent.toLocaleString('fr-FR') }}</span>
        en 30 jours
      </template>
      <slot v-else />
    </span>
  </component>
</template>
