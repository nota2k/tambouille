<script setup lang="ts">
import { mediaUrl } from '@/utils/media'

/** La pochette d'une playlist, ou une mosaïque de celles de ses premiers mix. */
defineProps<{ urls: string[] }>()
</script>

<template>
  <div
    class="grid aspect-square w-full overflow-hidden bg-tambouille-surface-hover"
    :class="urls.length > 1 ? 'grid-cols-2 grid-rows-2 gap-0.5' : ''"
  >
    <img
      v-for="url in urls"
      :key="url"
      :src="mediaUrl(url)"
      loading="lazy"
      decoding="async"
      class="h-full w-full object-cover"
      alt=""
    />
    <div
      v-if="!urls.length"
      class="flex h-full w-full items-center justify-center text-tambouille-muted"
    >
      <svg viewBox="0 0 24 24" class="h-1/4 w-1/4 fill-current opacity-40" aria-hidden="true">
        <path
          d="M14 10H3v2h11v-2zm0-4H3v2h11V6zM3 16h7v-2H3v2zm13-6v4h-4v2h4v4h2v-4h4v-2h-4v-4h-2z"
        />
      </svg>
    </div>
  </div>
</template>
