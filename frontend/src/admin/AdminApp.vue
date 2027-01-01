<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import AdminHeader from './components/AdminHeader.vue'
import AdminLogin from './components/AdminLogin.vue'
import AdminToast from './components/AdminToast.vue'
import { useAdminSession } from './useAdminSession'

const { ready, open, visitor, start } = useAdminSession()
const loginShown = computed(() => ready.value && !open.value)

const main = ref<HTMLElement | null>(null)
let focused: Element | null = null

// Avant le rendu, qui cache la page et fait perdre le focus à son champ : on le
// retient, pour le rendre à la reconnexion.
watch(loginShown, async (shown) => {
  if (shown) {
    focused = document.activeElement
    return
  }
  await nextTick()
  const back = focused instanceof HTMLElement && focused !== document.body && focused.isConnected
  ;(back ? (focused as HTMLElement) : main.value)?.focus()
  focused = null
})

void start()
</script>

<template>
  <!-- `[--tb-admin:1]` ne change rien à l'écran : c'est le repère que cherche
       `scripts/check-builds.mjs` pour prouver que les styles d'ici ne vont pas au site
       public. Pour le code, c'est un greffon de `vite.config.ts` qui s'en assure. -->
  <div class="[--tb-admin:1]">
    <p v-if="!ready" class="p-5 text-tambouille-muted">Chargement…</p>

    <!-- Cachée et non démontée quand la session se ferme : une saisie en cours est
         là au retour. La clé la remonte pour une autre personne. -->
    <div v-if="visitor" v-show="open" :key="visitor">
      <AdminHeader />
      <main ref="main" tabindex="-1" class="mx-auto max-w-[1240px] px-5 pt-7 pb-20 outline-none">
        <!-- La clé donne à chaque fiche sa page : passer de l'une à l'autre ne doit
             pas garder la saisie. Les filtres d'une liste, eux, ne la remontent pas. -->
        <RouterView v-slot="{ Component, route }">
          <component :is="Component" :key="route.path" />
        </RouterView>
      </main>
    </div>

    <AdminLogin v-if="loginShown" />
    <AdminToast />
  </div>
</template>
