<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { togglePlaylistFollow } from '@/utils/playlists'
import type { Playlist } from '@/types'

/** Suivre une playlist. Rien sur les siennes : on ne suit pas sa propre playlist. */
const props = defineProps<{ playlist: Playlist }>()

const authStore = useAuthStore()
const router = useRouter()
const busy = ref(false)

async function toggle() {
  if (!authStore.isAuthenticated) {
    router.push({ name: 'login' })
    return
  }
  busy.value = true
  try {
    await togglePlaylistFollow(props.playlist)
  } catch {
    // Le bouton est déjà revenu à son état d'avant : c'est ce qui dit l'échec.
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <button
    v-if="authStore.user?.id !== playlist.user.id"
    type="button"
    :disabled="busy"
    :aria-pressed="playlist.isFollowing"
    :class="playlist.isFollowing ? 'tb-btn-outline' : 'tb-btn'"
    @click="toggle"
  >
    {{ playlist.isFollowing ? 'Suivie' : 'Suivre' }}
  </button>
</template>
