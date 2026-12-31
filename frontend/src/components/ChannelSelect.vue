<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { fetchMyChannels } from '@/utils/channels'
import type { ChannelRef } from '@/types'

/**
 * Le choix de la chaîne d'un mix. Le champ n'apparaît pas pour un compte sans
 * chaîne : il n'aurait rien à proposer.
 */
const model = defineModel<string>({ required: true })

const channels = ref<ChannelRef[]>([])

onMounted(async () => {
  try {
    channels.value = await fetchMyChannels()
  } catch {
    // Ranger un mix est facultatif : sans la liste, le formulaire reste utilisable.
  }
})
</script>

<template>
  <div v-if="channels.length">
    <label for="mix-channel" class="mb-1.5 block text-sm text-tambouille-muted">Chaîne</label>
    <select id="mix-channel" v-model="model" class="w-full tb-field">
      <option value="">Aucune</option>
      <option v-for="channel in channels" :key="channel.id" :value="channel.id">
        {{ channel.title }}
      </option>
    </select>
  </div>
</template>
