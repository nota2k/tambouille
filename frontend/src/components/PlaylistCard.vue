<script setup lang="ts">
import PlaylistCover from '@/components/PlaylistCover.vue'
import { playlistRoute } from '@/utils/routes'
import type { PlaylistSummary } from '@/types'

defineProps<{ playlist: PlaylistSummary; showAuthor?: boolean }>()
</script>

<template>
  <RouterLink :to="playlistRoute(playlist)" class="group block w-40 shrink-0 sm:w-48">
    <PlaylistCover :urls="playlist.coverUrls" />

    <p class="mt-2 truncate text-sm font-semibold">{{ playlist.title }}</p>
    <p class="truncate text-xs text-tambouille-muted">
      <template v-if="showAuthor">{{ playlist.user.displayName }} · </template
      >{{ playlist.mixesCount }} mix
    </p>
  </RouterLink>
</template>
