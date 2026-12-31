<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import ChannelFollowButton from '@/components/ChannelFollowButton.vue'
import FeedLink from '@/components/FeedLink.vue'
import MixListItem from '@/components/MixListItem.vue'
import PaginationBar from '@/components/PaginationBar.vue'
import ShareButton from '@/components/ShareButton.vue'
import { useSeo } from '@/composables/useSeo'
import { poserLaPage } from '@/composables/useSmoothScroll'
import { fetchChannel, fetchChannelMixes } from '@/utils/channels'
import { feedUrl, mediaUrl } from '@/utils/media'
import { PAR_PAGE } from '@/utils/pagination'
import { channelEditRoute } from '@/utils/routes'
import { channelShareUrl } from '@/utils/share'
import type { Channel, Mix } from '@/types'

const route = useRoute()
const authStore = useAuthStore()

const channel = ref<Channel | null>(null)
const mixes = ref<Mix[]>([])
const page = ref(1)
const totalPages = ref(1)
const loading = ref(true)
const loadingMixes = ref(false)
const notFound = ref(false)

const isOwner = computed(() => !!channel.value && authStore.user?.id === channel.value.user.id)

async function loadMixes(id: string) {
  loadingMixes.value = true
  try {
    const data = await fetchChannelMixes(id, { page: page.value, limit: PAR_PAGE })
    mixes.value = data.items
    totalPages.value = data.totalPages
  } finally {
    loadingMixes.value = false
  }
}

async function load() {
  loading.value = true
  notFound.value = false
  page.value = 1
  try {
    const found = await fetchChannel(String(route.params.username), String(route.params.slug))
    await loadMixes(found.id)
    channel.value = found
  } catch {
    channel.value = null
    notFound.value = true
  } finally {
    loading.value = false
  }
}

function goTo(target: number) {
  if (!channel.value) return
  page.value = target
  poserLaPage(0)
  void loadMixes(channel.value.id)
}

useSeo(() => {
  const current = channel.value
  if (!current) return {}
  const image = mediaUrl(current.coverUrl)
  return {
    title: current.title,
    description:
      current.description ||
      `La chaîne ${current.title}, par ${current.user.displayName} sur Tambouille.`,
    image,
    canonical: channelShareUrl(current),
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'PodcastSeries',
      name: current.title,
      url: channelShareUrl(current),
      webFeed: feedUrl(`/channels/${current.id}/rss`),
      author: { '@type': 'Person', name: current.user.displayName },
      ...(current.description ? { description: current.description } : {}),
      ...(image ? { image } : {}),
    },
  }
})

onMounted(load)
watch(() => [route.params.username, route.params.slug], load)
</script>

<template>
  <div class="mx-auto max-w-4xl px-4 py-8">
    <div v-if="loading" class="py-16 text-center text-tambouille-muted">Chargement...</div>

    <div v-else-if="notFound" class="py-16 text-center text-tambouille-muted">
      Cette chaîne n'existe pas.
    </div>

    <template v-else-if="channel">
      <div class="flex flex-col gap-6 sm:flex-row">
        <img
          v-if="channel.coverUrl"
          :src="mediaUrl(channel.coverUrl)"
          decoding="async"
          class="mx-auto aspect-square w-48 shrink-0 self-start object-cover sm:mx-0"
          alt=""
        />
        <div
          v-else
          class="mx-auto flex aspect-square w-48 shrink-0 items-center justify-center self-start bg-tambouille-surface-hover text-tambouille-faint sm:mx-0"
        >
          <svg viewBox="0 0 24 24" class="h-12 w-12 fill-current" aria-hidden="true">
            <path d="M12 3v10.55A4 4 0 1014 17V7h4V3h-6z" />
          </svg>
        </div>

        <div class="min-w-0 flex-1">
          <p class="text-xs uppercase tracking-wide text-tambouille-muted">Chaîne</p>
          <h1 class="break-words text-[clamp(1.75rem,4vw,2.75rem)] leading-[1.05]">
            {{ channel.title }}
          </h1>
          <p class="text-tambouille-muted">
            <RouterLink
              :to="{ name: 'profile', params: { username: channel.user.username } }"
              class="hover:underline"
              >{{ channel.user.displayName }}</RouterLink
            >
            · {{ channel.mixesCount }} mix · {{ channel.followersCount }}
            {{ channel.followersCount > 1 ? 'abonnés' : 'abonné' }}
          </p>

          <!-- Dite à tous, compte ou non : ces épisodes viennent d'ailleurs. -->
          <p v-if="channel.source" class="mt-2 text-sm">
            Relaie
            <a
              :href="channel.source.url"
              target="_blank"
              rel="noopener noreferrer"
              class="font-bold hover:underline"
              >{{ channel.source.label }}</a
            >
          </p>

          <div class="mt-4 flex flex-wrap items-center gap-3">
            <ChannelFollowButton :channel="channel" />
            <RouterLink v-if="isOwner" :to="channelEditRoute(channel)" class="tb-btn-outline">
              Modifier cette chaîne
            </RouterLink>
            <ShareButton :url="channelShareUrl(channel)" />
            <FeedLink :href="feedUrl(`/channels/${channel.id}/rss`)" :title="channel.title" />
          </div>

          <p
            v-if="channel.description"
            class="mt-4 whitespace-pre-line text-sm text-tambouille-text/90"
          >
            {{ channel.description }}
          </p>
        </div>
      </div>

      <div class="mt-10">
        <p
          v-if="!mixes.length"
          class="border border-tambouille-border p-8 text-center text-sm text-tambouille-muted"
        >
          Aucun épisode pour l'instant.
          <template v-if="isOwner">
            Choisis cette chaîne en déposant ou en modifiant un mix, ou relie une source depuis «
            Modifier cette chaîne ».
          </template>
        </p>

        <template v-else>
          <MixListItem v-for="mix in mixes" :key="mix.id" :mix="mix" show-published />
        </template>

        <PaginationBar
          :page="page"
          :total-pages="totalPages"
          :disabled="loadingMixes"
          @update:page="goTo"
        />
      </div>
    </template>
  </div>
</template>
