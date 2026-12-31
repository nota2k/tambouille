<script setup lang="ts">
import ChannelFollowButton from '@/components/ChannelFollowButton.vue'
import { mediaUrl } from '@/utils/media'
import { channelRoute } from '@/utils/routes'
import type { Channel } from '@/types'

defineProps<{ channel: Channel; showAuthor?: boolean }>()
</script>

<template>
  <div class="flex items-center gap-4 border-b border-tambouille-border py-3">
    <RouterLink :to="channelRoute(channel)" class="flex min-w-0 flex-1 items-center gap-4">
      <img
        v-if="channel.coverUrl"
        :src="mediaUrl(channel.coverUrl)"
        loading="lazy"
        decoding="async"
        class="h-16 w-16 shrink-0 object-cover"
        alt=""
      />
      <div
        v-else
        class="flex h-16 w-16 shrink-0 items-center justify-center bg-tambouille-surface-hover text-tambouille-faint"
      >
        <svg viewBox="0 0 24 24" class="h-6 w-6 fill-current" aria-hidden="true">
          <path d="M12 3v10.55A4 4 0 1014 17V7h4V3h-6z" />
        </svg>
      </div>
      <div class="min-w-0">
        <h3 class="line-clamp-2 break-words font-bold">{{ channel.title }}</h3>
        <p class="text-sm text-tambouille-muted">
          <template v-if="showAuthor">{{ channel.user.displayName }} · </template
          >{{ channel.mixesCount }} mix<template v-if="channel.source">
            · relaie {{ channel.source.label }}</template
          >
        </p>
      </div>
    </RouterLink>
    <ChannelFollowButton :channel="channel" compact />
  </div>
</template>
