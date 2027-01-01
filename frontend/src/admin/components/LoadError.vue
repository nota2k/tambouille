<script setup lang="ts">
const emit = defineEmits<{ retry: [] }>()
</script>

<template>
  <div class="py-10 text-center">
    <p role="alert">L'API ne répond pas à cette demande. Vérifie ta connexion, puis réessaie.</p>
    <button type="button" class="tb-admin-btn mt-5" @click="emit('retry')">Réessayer</button>
  </div>
</template>
