<template>
  <div class="py-16 text-center">
    <h1 class="text-[34px] leading-[1.1]">Page introuvable</h1>
    <p class="mt-4 text-tambouille-muted">
      Cette page n'existe pas, ou son adresse a été mal recopiée.
    </p>
    <p class="mt-6"><RouterLink :to="{ name: 'home' }" class="underline">Accueil</RouterLink></p>
  </div>
</template>
