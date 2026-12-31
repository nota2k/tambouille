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
      <div v-else class="h-16 w-16 shrink-0 bg-tambouille-surface-hover" />
      <div class="min-w-0">
        <h3 class="truncate font-bold">{{ channel.title }}</h3>
        <p class="text-sm text-tambouille-muted">
          <template v-if="showAuthor">{{ channel.user.displayName }} · </template
          >{{ channel.mixesCount }} mix<template v-if="channel.source">
            · relaie {{ channel.source.label }}</template
          >
        </p>
      </div>
    </RouterLink>
    <ChannelFollowButton :channel="channel" />
  </div>
</template>
