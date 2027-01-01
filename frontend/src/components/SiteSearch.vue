<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { apiClient } from '@/api/client'
import { mediaSrcset, mediaUrl } from '@/utils/media'
import type { AuthorSummary } from '@/types'

/** La recherche du site, dans l'en-tête et, sur téléphone, dans le menu. */
const props = defineProps<{
  /** Répond à ⌘K et l'annonce dans le champ. Un seul champ de la page doit le porter. */
  shortcut?: boolean
}>()

/** La recherche est partie, ou un compte est choisi : de quoi refermer le menu. */
const emit = defineEmits<{ done: [] }>()

const router = useRouter()
const headerSearch = ref('')

// Un compte créé via Google reste sans username tant que l'inscription n'est
// pas terminée. Le backend exclut désormais ces comptes de /users/search, mais
// on ne s'appuie pas dessus ici : un seul résultat sans username suffirait à
// faire échouer le router (MissingRequiredParamError) et à casser la recherche
// pour tous les visiteurs. Le champ est donc modélisé nullable côté composant.
type SearchResult = Omit<AuthorSummary, 'username'> & { username: string | null }

const searchResults = ref<SearchResult[]>([])
const showDropdown = ref(false)
const activeIndex = ref(-1)
const searchContainer = ref<HTMLElement>()
const searchInput = ref<HTMLInputElement>()
/** Vrai tant que le curseur est dans le champ : l'indice du raccourci s'efface alors. */
const rechercheFocalisee = ref(false)

/**
 * « ⌘K » sur un Mac, « Ctrl K » ailleurs.
 *
 * Lu une fois, au chargement : le système d'exploitation ne change pas en cours
 * de visite. `userAgentData.platform` d'abord, `platform` en repli — ce dernier
 * est déprécié mais reste le seul disponible sur Safari et Firefox.
 */
const raccourciRecherche = (() => {
  const plateforme =
    (navigator as { userAgentData?: { platform?: string } }).userAgentData?.platform ??
    navigator.platform ??
    ''
  return /mac|iphone|ipad/i.test(plateforme) ? '⌘K' : 'Ctrl K'
})()

let searchTimeout: ReturnType<typeof setTimeout> | undefined

watch(headerSearch, (q) => {
  clearTimeout(searchTimeout)
  const trimmed = q.trim()
  if (trimmed.length < 2) {
    searchResults.value = []
    showDropdown.value = false
    return
  }
  searchTimeout = setTimeout(async () => {
    try {
      const { data } = await apiClient.get<{ items: SearchResult[] }>('/users/search', {
        params: { q: trimmed, limit: 5 },
      })
      searchResults.value = data.items.filter((user) => user.username)
      showDropdown.value = searchResults.value.length > 0
      activeIndex.value = -1
    } catch {
      searchResults.value = []
      showDropdown.value = false
    }
  }, 300)
})

function onSearch() {
  const q = headerSearch.value.trim()
  if (!q) return
  closeDropdown()
  router.push({ name: 'discover', query: { q } })
  headerSearch.value = ''
  emit('done')
}

function goToUser(username: string) {
  dismissSearch()
  router.push({ name: 'profile', params: { username } })
}

// Nommée plutôt qu'écrite en ligne dans le template. Deux instructions dans un
// `@click` doivent être séparées par un `;`, or la configuration Prettier du
// projet porte `semi: false` : au premier passage du formateur le `;` saute,
// les deux instructions se retrouvent sur deux lignes, et le compilateur de
// templates Vue ne sait plus les parser — le build casse. Un gestionnaire
// nommé est une expression unique, hors d'atteinte de ce mécanisme.
function dismissSearch() {
  closeDropdown()
  headerSearch.value = ''
  emit('done')
}

function closeDropdown() {
  showDropdown.value = false
  activeIndex.value = -1
}

function onKeydown(e: KeyboardEvent) {
  if (!showDropdown.value) return
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    activeIndex.value = Math.min(activeIndex.value + 1, searchResults.value.length - 1)
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    activeIndex.value = Math.max(activeIndex.value - 1, -1)
  } else if (e.key === 'Enter' && activeIndex.value >= 0) {
    e.preventDefault()
    // L'index peut pointer hors du tableau si une réponse de recherche arrive
    // entre la sélection au clavier et la validation.
    const selected = searchResults.value[activeIndex.value]
    if (selected?.username) goToUser(selected.username)
  } else if (e.key === 'Escape') {
    closeDropdown()
  }
}

function onClickOutside(e: Event) {
  if (searchContainer.value?.contains(e.target as Node) === false) {
    closeDropdown()
  }
}

function onSearchFocus() {
  rechercheFocalisee.value = true
  showDropdown.value = searchResults.value.length > 0
}

/**
 * ⌘K — ou Ctrl+K — pose le curseur dans la recherche du site.
 *
 * ── Pourquoi pas ⌘F ─────────────────────────────────────────────────────────
 *
 * C'est le raccourci natif « rechercher dans la page ». Le détourner l'aurait
 * retiré à qui s'en sert pour parcourir une longue tracklist, ce qui est
 * précisément ce qu'on vient faire ici. ⌘K est la convention des outils qui ont
 * une recherche à eux ; il entre en concurrence avec le raccourci Chrome de la
 * barre d'adresse, que `preventDefault` neutralise.
 *
 * ── `e.key` ici, et non `e.code` ────────────────────────────────────────────
 *
 * L'inverse du cas d'Alt : ⌘ et Ctrl ne changent pas le caractère produit, donc
 * `e.key` vaut bien « k ». Et il reste juste sur les dispositions qui déplacent
 * les lettres — en Dvorak, `e.code` désignerait une touche portant autre chose.
 *
 * ── Deux réserves ───────────────────────────────────────────────────────────
 *
 * Rien n'est intercepté quand le champ n'est pas là : sous 640 px le formulaire
 * de l'en-tête est masqué, et détourner le raccourci pour ne rien focaliser
 * laisserait l'utilisateur sans recherche NI recherche du navigateur.
 *
 * Rien n'est intercepté non plus quand on est déjà dans une zone de saisie —
 * la description d'un mix, un commentaire. Là, ⌘F veut dire « chercher dans ce
 * que je suis en train d'écrire », et le rediriger vers l'en-tête serait à
 * contretemps. Le champ de recherche lui-même fait exception : y refaire ⌘F
 * resélectionne son contenu, ce qui est ce qu'on attend.
 */
function onRechercheRapide(e: KeyboardEvent) {
  if (e.key.toLowerCase() !== 'k' || !(e.metaKey || e.ctrlKey) || e.altKey) return

  const champ = searchInput.value
  // `offsetParent` est nul quand un ancêtre est en `display: none` : c'est la
  // façon la plus simple de savoir que le formulaire est replié.
  if (!champ || champ.offsetParent === null) return

  const actif = document.activeElement
  const dansUneSaisie =
    actif instanceof HTMLElement &&
    actif !== champ &&
    (actif.tagName === 'INPUT' || actif.tagName === 'TEXTAREA' || actif.isContentEditable)
  if (dansUneSaisie) return

  e.preventDefault()
  champ.focus()
  champ.select()
}

onMounted(() => {
  document.addEventListener('click', onClickOutside)
  if (props.shortcut) document.addEventListener('keydown', onRechercheRapide)
})

onUnmounted(() => {
  clearTimeout(searchTimeout)
  document.removeEventListener('click', onClickOutside)
  document.removeEventListener('keydown', onRechercheRapide)
})
</script>

<template>
  <form @submit.prevent="onSearch">
    <div ref="searchContainer" class="relative w-full max-w-[520px]">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-tambouille-faint"
      >
        <circle cx="11" cy="11" r="8" />
        <path d="m21 21-4.3-4.3" />
      </svg>
      <input
        ref="searchInput"
        v-model="headerSearch"
        type="search"
        aria-label="Chercher"
        placeholder="Chercher un mix, un morceau, un⋅e cuisinier⋅ère, un tag…"
        class="w-full rounded-none bg-white py-[9px] pl-10 pr-16 text-base text-tambouille-text placeholder-tambouille-faint outline-none sm:text-sm"
        @keydown="onKeydown"
        @focus="onSearchFocus"
        @blur="rechercheFocalisee = false"
      />

      <!--
        L'indice du raccourci, dans le champ, à droite.

        Il s'efface dès qu'on entre dans le champ : le raccourci n'a plus
        rien à annoncer une fois qu'on y est, et il croiserait le texte
        saisi. `pointer-events-none` pour que le clic dessus atteigne le
        champ — c'est un panneau, pas un bouton.

        `aria-hidden` : un lecteur d'écran n'a que faire de « ⌘K », qui ne
        décrit ni le champ ni son état. Le raccourci lui-même reste
        utilisable, il n'est simplement pas annoncé ici.
      -->
      <kbd
        v-if="shortcut && !rechercheFocalisee && !headerSearch"
        aria-hidden="true"
        class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 border border-tambouille-border px-1.5 py-0.5 font-sans text-[11px] leading-none text-tambouille-faint"
      >
        {{ raccourciRecherche }}
      </kbd>

      <div
        v-if="showDropdown"
        class="absolute left-0 right-0 top-full z-10 overflow-hidden rounded-none border border-tambouille-rule bg-tambouille-surface text-tambouille-text"
      >
        <div class="tb-eyebrow-plain px-3 py-2">Comptes</div>
        <template v-for="(user, i) in searchResults" :key="user.id">
          <!-- Pas de username = pas de profil public : on n'émet aucun lien
               plutôt qu'un lien avec un param nul, qui ferait planter le
               router et disparaître tout le menu déroulant. -->
          <RouterLink
            v-if="user.username"
            :to="{ name: 'profile', params: { username: user.username } }"
            class="flex items-center gap-3 px-3 py-2 transition"
            :class="
              i === activeIndex
                ? 'bg-tambouille-surface-hover'
                : 'hover:bg-tambouille-surface-hover'
            "
            @click="dismissSearch"
          >
            <img
              v-if="user.avatarUrl"
              :src="mediaUrl(user.avatarUrl)"
              :srcset="mediaSrcset(user.avatarUrl)"
              sizes="36px"
              loading="lazy"
              decoding="async"
              class="h-9 w-9 rounded-none object-cover"
              alt=""
            />
            <div
              v-else
              class="flex h-9 w-9 items-center justify-center rounded-none bg-tambouille-accent text-xs font-semibold text-tambouille-ink-on-accent"
            >
              {{ user.displayName?.[0]?.toUpperCase() }}
            </div>
            <div class="min-w-0">
              <div class="truncate text-sm font-medium">{{ user.displayName }}</div>
              <div class="truncate text-xs text-tambouille-muted">@{{ user.username }}</div>
            </div>
          </RouterLink>
        </template>
      </div>
    </div>
  </form>
</template>
