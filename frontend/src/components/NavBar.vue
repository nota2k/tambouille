<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { mediaSrcset, mediaUrl } from '@/utils/media'
import SiteSearch from '@/components/SiteSearch.vue'

const authStore = useAuthStore()
const router = useRouter()
const menuOpen = ref(false)
const mobileMenuOpen = ref(false)

function logout() {
  authStore.logout()
  menuOpen.value = false
  router.push({ name: 'discover' })
}

function closeMobileMenu() {
  mobileMenuOpen.value = false
}

function logoutFromMobileMenu() {
  logout()
  closeMobileMenu()
}

// L'overlay couvre toute la page : on fige le scroll du document derrière lui,
// sinon le fond continue de défiler sous le menu.
watch(mobileMenuOpen, (open) => {
  document.body.style.overflow = open ? 'hidden' : ''
})

// Une navigation déclenchée depuis l'overlay doit le refermer, y compris quand
// elle ne part pas d'un clic sur un de ses liens (redirection après logout).
watch(() => router.currentRoute.value.fullPath, closeMobileMenu)

function onEscape(e: KeyboardEvent) {
  if (e.key === 'Escape') closeMobileMenu()
}

onMounted(() => {
  document.addEventListener('keydown', onEscape)
})

onUnmounted(() => {
  document.removeEventListener('keydown', onEscape)
  document.body.style.overflow = ''
})
</script>

<template>
  <header class="sticky top-0 z-[1001] bg-tambouille-accent">
    <div
      class="mx-auto flex h-16 max-w-[1280px] min-[1600px]:max-w-[1900px] items-center gap-6 px-4 lg:gap-9"
    >
      <RouterLink to="/" class="shrink-0 text-5xl max-[359px]:text-4xl tracking-tight">
        <span class="font-wordmark text-tambouille-ink-on-accent flex items-center gap-4"
          >Tambouille
          <svg
            class="logo-waves"
            width="46"
            height="40"
            viewBox="0 0 46 19"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              class="wave wave-1"
              d="M0.951891 8.81886L10.6947 1.81886L21.3805 8.81886L33.3233 1.81886L44.9519 8.81886"
              stroke="#fff"
              stroke-width="3"
            />
            <path
              class="wave wave-2"
              d="M0.951891 16.8189L10.6947 8.81886L21.3805 16.8189L33.3233 8.81886L44.9519 16.8189"
              stroke="#fff"
              stroke-width="3"
            />
          </svg>
        </span>
      </RouterLink>

      <SiteSearch class="hidden flex-1 sm:flex" shortcut />

      <nav class="ml-auto flex items-center gap-4">
        <!-- Sous `lg`, les entrées écrasent la recherche, puis débordent : elles
             passent dans l'overlay du bouton hamburger, qui porte la même
             borne. -->
        <div class="hidden items-center gap-6 lg:flex">
          <RouterLink
            to="/"
            class="text-lg text-tambouille-ink-on-accent hover:underline"
            active-class="!text-tambouille-ink-on-accent"
          >
            Découvrir
          </RouterLink>

          <template v-if="authStore.isAuthenticated">
            <RouterLink
              to="/collection"
              class="text-lg text-tambouille-ink-on-accent hover:underline"
              active-class="!text-tambouille-ink-on-accent"
            >
              Collection
            </RouterLink>

            <RouterLink
              to="/upload"
              class="rounded-none border border-white px-4 py-2 text-lg font-bold text-tambouille-ink-on-accent hover:bg-white hover:text-tambouille-accent"
            >
              Uploader
            </RouterLink>

            <div class="relative">
              <!-- L'avatar porte un `alt` vide, à raison : il double le nom
                   du compte. Reste que le bouton n'a alors plus rien à
                   annoncer, d'où l'étiquette. -->
              <button
                class="flex h-[34px] w-[34px] items-center justify-center overflow-hidden rounded-full bg-white border-white border-2"
                aria-label="Mon compte"
                :aria-expanded="menuOpen"
                @click="menuOpen = !menuOpen"
              >
                <img
                  v-if="authStore.user?.avatarUrl"
                  :src="mediaUrl(authStore.user.avatarUrl)"
                  :srcset="mediaSrcset(authStore.user.avatarUrl)"
                  sizes="34px"
                  decoding="async"
                  class="h-full w-full rounded-none object-cover"
                  alt=""
                />
                <span v-else class="text-xs font-bold text-tambouille-text">
                  {{ authStore.user?.displayName?.[0]?.toUpperCase() }}
                </span>
              </button>

              <div
                v-if="menuOpen"
                class="absolute right-0 w-48 rounded-none border border-tambouille-rule bg-tambouille-surface py-1 z-1000"
                @mouseleave="menuOpen = false"
              >
                <RouterLink
                  v-if="authStore.user?.username"
                  :to="{ name: 'profile', params: { username: authStore.user.username } }"
                  class="block px-4 py-2 text-lg hover:bg-tambouille-surface-hover"
                  @click="menuOpen = false"
                >
                  Mon profil
                </RouterLink>
                <RouterLink
                  :to="{ name: 'settings' }"
                  class="flex items-center gap-2 px-4 py-2 text-sm hover:bg-tambouille-surface-hover"
                  @click="menuOpen = false"
                >
                  <svg viewBox="0 0 24 24" class="h-4 w-4 fill-none stroke-current stroke-2">
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
                    />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                  Réglages
                </RouterLink>
                <button
                  class="block w-full px-4 py-2 text-left text-sm hover:bg-tambouille-surface-hover"
                  @click="logout"
                >
                  Se déconnecter
                </button>
              </div>
            </div>
          </template>

          <template v-else>
            <RouterLink to="/login" class="text-lg text-tambouille-ink-on-accent hover:underline">
              Connexion
            </RouterLink>
            <RouterLink
              to="/register"
              class="rounded-none border border-white px-4 py-2 text-lg font-bold text-tambouille-ink-on-accent hover:bg-white hover:text-tambouille-accent"
            >
              S'inscrire
            </RouterLink>
          </template>
        </div>

        <button
          type="button"
          class="flex h-10 w-10 items-center justify-center rounded-none text-tambouille-ink-on-accent hover:bg-white/15 lg:hidden"
          aria-label="Ouvrir le menu"
          aria-controls="mobile-menu"
          :aria-expanded="mobileMenuOpen"
          @click="mobileMenuOpen = true"
        >
          <svg
            viewBox="0 0 24 24"
            class="h-6 w-6 fill-none stroke-current stroke-2"
            aria-hidden="true"
          >
            <path stroke-linecap="round" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
      </nav>
    </div>

    <!-- Téléporté dans le body : le header est en sticky avec son propre
         contexte d'empilement, un enfant ne pourrait pas le recouvrir. -->
    <Teleport to="body">
      <Transition name="mobile-menu">
        <div
          v-if="mobileMenuOpen"
          id="mobile-menu"
          class="fixed inset-0 z-[1100] flex flex-col bg-tambouille-accent text-tambouille-ink-on-accent"
        >
          <div class="flex h-16 shrink-0 items-center justify-between px-4">
            <RouterLink
              to="/"
              class="flex items-center gap-4 text-2xl font-bold tracking-tight"
              style="font-family: 'Gulax', sans-serif"
              @click="closeMobileMenu"
            >
              Tambouille
              <svg
                class="logo-waves"
                width="46"
                height="40"
                viewBox="0 0 46 19"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  class="wave wave-1"
                  d="M0.951891 8.81886L10.6947 1.81886L21.3805 8.81886L33.3233 1.81886L44.9519 8.81886"
                  stroke="#fff"
                  stroke-width="3"
                />
                <path
                  class="wave wave-2"
                  d="M0.951891 16.8189L10.6947 8.81886L21.3805 16.8189L33.3233 8.81886L44.9519 16.8189"
                  stroke="#fff"
                  stroke-width="3"
                />
              </svg>
            </RouterLink>

            <button
              type="button"
              class="flex h-10 w-10 items-center justify-center rounded-none hover:bg-white/15"
              aria-label="Fermer le menu"
              @click="closeMobileMenu"
            >
              <svg
                viewBox="0 0 24 24"
                class="h-6 w-6 fill-none stroke-current stroke-2"
                aria-hidden="true"
              >
                <path stroke-linecap="round" d="M6 6l12 12M6 18L18 6" />
              </svg>
            </button>
          </div>

          <!-- Au-delà de `sm`, la recherche de l'en-tête a la place de s'afficher. -->
          <SiteSearch class="flex shrink-0 px-4 pt-2 sm:hidden" @done="closeMobileMenu" />

          <nav class="flex flex-1 flex-col gap-1 overflow-y-auto px-4 pb-8 pt-4">
            <RouterLink
              to="/"
              class="rounded-none px-4 py-3 text-base font-medium hover:bg-white/15"
              @click="closeMobileMenu"
            >
              Découvrir
            </RouterLink>

            <template v-if="authStore.isAuthenticated">
              <RouterLink
                to="/collection"
                class="rounded-none px-4 py-3 text-base font-medium hover:bg-white/15"
                @click="closeMobileMenu"
              >
                Collection
              </RouterLink>

              <RouterLink
                to="/upload"
                class="rounded-none px-4 py-3 text-base font-medium hover:bg-white/15"
                @click="closeMobileMenu"
              >
                Uploader
              </RouterLink>

              <RouterLink
                v-if="authStore.user?.username"
                :to="{ name: 'profile', params: { username: authStore.user.username } }"
                class="rounded-none px-4 py-3 text-base font-medium hover:bg-white/15"
                @click="closeMobileMenu"
              >
                Mon profil
              </RouterLink>

              <RouterLink
                :to="{ name: 'settings' }"
                class="rounded-none px-4 py-3 text-base font-medium hover:bg-white/15"
                @click="closeMobileMenu"
              >
                Réglages
              </RouterLink>

              <button
                type="button"
                class="rounded-none px-4 py-3 text-left text-base font-medium hover:bg-white/15"
                @click="logoutFromMobileMenu"
              >
                Se déconnecter
              </button>
            </template>

            <template v-else>
              <RouterLink
                to="/login"
                class="rounded-none px-4 py-3 text-base font-medium hover:bg-white/15"
                @click="closeMobileMenu"
              >
                Connexion
              </RouterLink>
              <RouterLink
                to="/register"
                class="rounded-none px-4 py-3 text-base font-medium hover:bg-white/15"
                @click="closeMobileMenu"
              >
                S'inscrire
              </RouterLink>
            </template>
          </nav>
        </div>
      </Transition>
    </Teleport>
  </header>
</template>

<style scoped>
.mobile-menu-enter-active,
.mobile-menu-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

.mobile-menu-enter-from,
.mobile-menu-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}

.logo-waves .wave {
  transition: transform 0.4s ease;
}

.logo-waves:hover .wave-1 {
  animation: wave-float-1 0.6s ease-in-out infinite alternate;
}

.logo-waves:hover .wave-2 {
  animation: wave-float-2 0.6s ease-in-out infinite alternate;
  animation-delay: 0.15s;
}

@keyframes wave-float-1 {
  0% {
    transform: translateY(0);
  }
  100% {
    transform: translateY(-2px);
  }
}

@keyframes wave-float-2 {
  0% {
    transform: translateY(0);
  }
  100% {
    transform: translateY(2px);
  }
}
</style>
