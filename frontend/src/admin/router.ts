import { createRouter, type RouterHistory, type RouteRecordRaw } from 'vue-router'
import { useAdminSession } from './useAdminSession'
import HomeView from './views/HomeView.vue'
import MixesView from './views/MixesView.vue'
import MixView from './views/MixView.vue'
import NotFoundView from './views/NotFoundView.vue'
import UsersView from './views/UsersView.vue'
import UserView from './views/UserView.vue'

declare module 'vue-router' {
  interface RouteMeta {
    /** Le titre de l'onglet, avant le nom du backoffice. */
    title?: string
  }
}

// Pas de route de connexion : elle recouvre la page demandée, sans changer l'adresse.
const routes: RouteRecordRaw[] = [
  { path: '/', name: 'home', component: HomeView, meta: { title: 'Accueil' } },
  {
    path: '/utilisateurs',
    name: 'users',
    component: UsersView,
    meta: { title: 'Utilisateurs' },
  },
  {
    path: '/utilisateurs/:id',
    name: 'user',
    component: UserView,
    meta: { title: 'Utilisateur' },
  },
  { path: '/mix', name: 'mixes', component: MixesView, meta: { title: 'Mixs' } },
  { path: '/mix/:id', name: 'mix', component: MixView, meta: { title: 'Mix' } },
  {
    path: '/:unknown(.*)*',
    name: 'not-found',
    component: NotFoundView,
    meta: { title: 'Page introuvable' },
  },
]

export function createAdminRouter(history: RouterHistory) {
  const router = createRouter({
    history,
    routes,
    // Un filtre ou une page de liste change l'adresse, pas l'endroit où l'on lit.
    scrollBehavior: (to, from, saved) => saved ?? (to.path !== from.path && { top: 0 }),
  })

  // Le bouton « Précédent » reste à portée pendant que la connexion recouvre la
  // page : le suivre démonterait la saisie qu'elle garde.
  router.beforeEach(() => {
    const { open, visitor } = useAdminSession()
    return open.value || visitor.value === null
  })

  router.afterEach((to, _from, failure) => {
    if (failure) return
    document.title = `${to.meta.title} — Tambouille backoffice`
  })

  return router
}
