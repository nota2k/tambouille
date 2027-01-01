<script setup lang="ts">
import { toast } from '../useToast'
</script>

<template>
  <!-- La zone reste là, vide : un lecteur d'écran n'annonce que ce qui y change. -->
  <div role="status" class="fixed bottom-6 left-1/2 z-50 max-w-[90vw] -translate-x-1/2">
    <p v-if="toast" class="bg-black px-5 py-3 text-white">{{ toast }}</p>
  </div>
</template>
