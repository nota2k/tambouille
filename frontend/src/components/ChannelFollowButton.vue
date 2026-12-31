<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { toggleChannelFollow } from '@/utils/channels'
import type { Channel } from '@/types'

/** Suivre une chaîne. Rien sur les siennes : on ne suit pas sa propre chaîne. */
const props = defineProps<{
  channel: Channel
  /** Dans une liste, où la largeur minimale des boutons mangerait le nom de la chaîne. */
  compact?: boolean
}>()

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
    await toggleChannelFollow(props.channel)
  } catch {
    // Le bouton est déjà revenu à son état d'avant : c'est ce qui dit l'échec.
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <button
    v-if="authStore.user?.id !== channel.user.id"
    type="button"
    :disabled="busy"
    :aria-pressed="channel.isFollowing"
    :class="[channel.isFollowing ? 'tb-btn-outline' : 'tb-btn', { 'min-w-0! px-3!': compact }]"
    @click="toggle"
  >
    {{ channel.isFollowing ? 'Suivie' : 'Suivre' }}
  </button>
</template>
