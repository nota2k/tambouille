<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { siteUrl } from '../siteUrl'
import { useAdminSession } from '../useAdminSession'
import { confirmLeaving } from '../useUnsavedGuard'

/** `bare` : le bandeau de l'écran de connexion, réduit au nom. */
defineProps<{ bare?: boolean }>()

const auth = useAuthStore()
const route = useRoute()
const { signOut } = useAdminSession()

const name = computed(() => auth.user?.username ?? auth.user?.displayName)

async function quit() {
  if (await confirmLeaving()) signOut()
}

const sections = [
  { to: 'home', label: 'Accueil' },
  { to: 'users', label: 'Utilisateurs', detail: 'user' },
  { to: 'mixes', label: 'Mixs', detail: 'mix' },
]

/** Une fiche garde sa liste allumée, sans que le lien prétende être la page. */
function current({ to, detail }: (typeof sections)[number]) {
  if (route.name === to) return 'page'
  return detail !== undefined && route.name === detail ? 'true' : undefined
}

const LINK =
  'border-b-4 border-transparent pt-[18px] pb-3.5 whitespace-nowrap hover:text-[#ffb3ca] aria-[current]:border-tambouille-accent aria-[current]:font-bold max-[800px]:pt-2 max-[800px]:pb-2.5'
</script>

<template>
  <header class="flex min-h-[60px] flex-wrap items-center gap-x-7 gap-y-2 bg-black px-5 text-white">
    <component
      :is="bare ? 'span' : 'RouterLink'"
      :to="bare ? undefined : { name: 'home' }"
      class="font-wordmark flex items-baseline gap-2.5 text-[26px] leading-none max-[800px]:flex-1 max-[800px]:pt-3.5 max-[800px]:pb-1"
    >
      Tambouille
      <small class="font-sans text-sm text-tambouille-jaune">backoffice</small>
    </component>

    <template v-if="!bare">
      <nav
        aria-label="Principal"
        class="flex flex-1 gap-x-[22px] max-[800px]:order-3 max-[800px]:basis-full max-[800px]:overflow-x-auto"
      >
        <RouterLink
          v-for="section in sections"
          :key="section.to"
          :to="{ name: section.to }"
          :aria-current="current(section)"
          :class="LINK"
          >{{ section.label }}</RouterLink
        >
        <a :href="siteUrl('/settings#fournees')" target="_blank" rel="noopener" :class="LINK"
          >Fournées <span aria-hidden="true">↗</span><span class="sr-only">(nouvel onglet)</span></a
        >
      </nav>

      <div class="flex items-center gap-3.5 text-[15px]">
        {{ name }}
        <button type="button" class="py-2 underline" @click="quit">Quitter</button>
      </div>
    </template>
  </header>
</template>
