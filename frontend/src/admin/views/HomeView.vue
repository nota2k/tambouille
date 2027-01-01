<script setup lang="ts">
import { computed } from 'vue'
import { coverSrc, mediaSrcset } from '@/utils/media'
import LoadError from '../components/LoadError.vue'
import MonthBars from '../components/MonthBars.vue'
import StatTile from '../components/StatTile.vue'
import UserAvatar from '../components/UserAvatar.vue'
import { counted, shortDate } from '../format'
import type { AdminStats } from '../types'
import { useAdminResource } from '../useAdminResource'

const { data: stats, failure, reload } = useAdminResource<AdminStats>('/admin/stats')

/** Les cases sans liste à ouvrir : un total, et ses ajouts récents. */
const ADDED = [
  { key: 'playlists', label: 'Playlists' },
  { key: 'comments', label: 'Commentaires' },
  { key: 'favorites', label: 'Favoris' },
] as const

const months = computed(() => ({
  mixes: stats.value?.months.map(({ month, mixes }) => ({ month, count: mixes })) ?? [],
  users: stats.value?.months.map(({ month, users }) => ({ month, count: users })) ?? [],
}))

const ROW = 'flex items-center gap-3 border-b border-tambouille-border px-1 py-2'
</script>

<template>
  <div class="mb-[22px] flex flex-wrap items-center justify-between gap-4">
    <h1 class="text-[34px] leading-[1.1]">Statistiques</h1>
    <p v-if="stats" class="text-tambouille-muted">Au {{ shortDate(stats.asOf) }}</p>
  </div>

  <LoadError v-if="failure" @retry="reload" />
  <p v-else-if="!stats" class="py-11 text-center text-tambouille-muted">Chargement…</p>
  <template v-else>
    <div class="mb-[34px] grid grid-cols-4 border border-black max-[800px]:grid-cols-2">
      <StatTile label="Comptes" v-bind="stats.totals.users" :to="{ name: 'users' }" />
      <StatTile label="Mixs" v-bind="stats.totals.mixes" :to="{ name: 'mixes' }" />
      <StatTile label="Écoutes" :total="stats.totals.plays">
        hors mixs lus depuis une autre plateforme
      </StatTile>
      <StatTile label="Auditeurs récents" :total="stats.totals.recentListeners">
        comptes ayant écouté un mix en 30 jours
      </StatTile>
      <StatTile
        v-for="{ key, label } in ADDED"
        :key="key"
        :label="label"
        v-bind="stats.totals[key]"
      />
      <StatTile
        label="Mixs sans pochette"
        :total="stats.totals.mixesWithoutCover"
        :to="{ name: 'mixes', query: { cover: 'none' } }"
      >
        à compléter
      </StatTile>
    </div>

    <div class="mb-9 grid grid-cols-2 gap-9 max-[800px]:grid-cols-1">
      <MonthBars title="Nouveaux mixs par mois" :months="months.mixes" />
      <MonthBars title="Nouveaux comptes par mois" :months="months.users" />
    </div>

    <div class="mb-9 grid grid-cols-2 gap-9 max-[800px]:grid-cols-1">
      <section class="min-w-0">
        <h2 class="mb-3.5 text-lg">Les mixs les plus écoutés</h2>
        <ol v-if="stats.topMixes.length" class="border-t border-black">
          <li v-for="(mix, i) in stats.topMixes" :key="mix.id">
            <RouterLink
              :to="{ name: 'mix', params: { id: mix.id } }"
              :class="ROW"
              class="hover:bg-tambouille-bg-vector"
            >
              <span aria-hidden="true" class="w-[22px] text-right text-tambouille-muted">{{
                i + 1
              }}</span>
              <img
                :src="coverSrc(mix.coverUrl)"
                :srcset="mediaSrcset(mix.coverUrl)"
                sizes="44px"
                alt=""
                loading="lazy"
                decoding="async"
                class="size-11 shrink-0 object-cover"
              />
              <span class="min-w-0 flex-1">
                <b class="block truncate">{{ mix.title }}</b>
                <span class="block truncate text-sm text-tambouille-muted">{{
                  mix.artist || mix.user.username || mix.user.displayName
                }}</span>
              </span>
              <span class="whitespace-nowrap">{{ counted(mix.playsCount, 'écoute') }}</span>
            </RouterLink>
          </li>
        </ol>
        <p v-else class="text-tambouille-muted">Aucune écoute pour l'instant.</p>
      </section>
      <section class="min-w-0">
        <h2 class="mb-3.5 text-lg">Les comptes les plus actifs</h2>
        <ol v-if="stats.topUsers.length" class="border-t border-black">
          <li v-for="(user, i) in stats.topUsers" :key="user.id">
            <RouterLink
              :to="{ name: 'user', params: { id: user.id } }"
              :class="ROW"
              class="hover:bg-tambouille-bg-vector"
            >
              <span aria-hidden="true" class="w-[22px] text-right text-tambouille-muted">{{
                i + 1
              }}</span>
              <UserAvatar :name="user.displayName" :url="user.avatarUrl" />
              <span class="min-w-0 flex-1">
                <b class="block truncate">{{ user.displayName }}</b>
                <span class="block truncate text-sm text-tambouille-muted">{{
                  counted(user.plays, 'écoute')
                }}</span>
              </span>
              <span class="whitespace-nowrap">{{ counted(user.mixesCount, 'mix') }}</span>
            </RouterLink>
          </li>
        </ol>
        <p v-else class="text-tambouille-muted">Aucun mix pour l'instant.</p>
      </section>
    </div>

    <p class="text-sm text-tambouille-muted">
      Ces chiffres ne comptent que ce qui existe encore : supprimer un mix ou un compte le retire
      aussi des mois passés.
    </p>
  </template>
</template>
