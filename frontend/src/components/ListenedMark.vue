<script setup lang="ts">
/** Ce que porte la carte d'un mix écouté depuis moins de 24 heures. La coche et le mot : la couleur seule ne suffirait pas à tous. */
</script>

<template>
  <span data-test="ecoute" class="inline-flex items-baseline gap-1 whitespace-nowrap font-bold">
    <svg
      viewBox="0 0 24 24"
      class="h-3.5 w-3.5 shrink-0 self-center fill-current"
      aria-hidden="true"
    >
      <path
        d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1.6 14.6-4.3-4.3 1.5-1.5 2.8 2.8 6-6 1.5 1.5z"
      />
    </svg>
    Écouté
  </span>
</template>
