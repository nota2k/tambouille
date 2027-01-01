<script setup lang="ts">
import { computed } from 'vue'
import { mediaSrcset, mediaUrl } from '@/utils/media'

/** La photo d'un compte, ou son initiale. Décorative : le nom est écrit à côté. */
const props = defineProps<{ name: string; url: string | null }>()

// Par caractère entier : un nom peut commencer par un emoji.
const initial = computed(() => [...props.name.trim()][0]?.toUpperCase() ?? '?')
</script>

<template>
  <img
    v-if="url"
    :src="mediaUrl(url)"
    :srcset="mediaSrcset(url)"
    sizes="44px"
    alt=""
    loading="lazy"
    decoding="async"
    class="size-11 shrink-0 rounded-full object-cover"
  />
  <span
    v-else
    aria-hidden="true"
    class="font-display grid size-11 shrink-0 place-items-center rounded-full bg-black text-lg font-bold text-white"
    >{{ initial }}</span
  >
</template>
