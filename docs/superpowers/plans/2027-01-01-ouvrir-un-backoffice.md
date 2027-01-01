# Backoffice : plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**But :** gérer les comptes et les mix, et lire les statistiques de Tambouille, depuis `admin.tambouille.pantagruweb.club`.

**Architecture :** un module Nest `admin` ajoute des routes sous `/api/admin` et réutilise les services du site. Une seconde application Vue vit dans `frontend/src/admin/`, avec sa propre construction vers `frontend/dist-admin`. Le déploiement la pose dans le dossier du sous-domaine, sans jamais bloquer le site public.

**Technique :** NestJS 12, Prisma 7, PostgreSQL 16, zod, Vue 3, Pinia, Tailwind 4, Vite 8, Vitest. Aucune dépendance nouvelle, aucune migration.

**Conception :** `openspec/changes/ouvrir-un-backoffice/` : `proposal.md`, `design.md` et `specs/`. Maquette validée : `.superpowers/maquettes/backoffice.html`, hors du dépôt.

## Global Constraints

- **Ne pas commencer avant l'accord sur nota2k/tambouille#120**, qui propose l'inverse.
- Branche `feat/backoffice`, tirée de `origin/main`. Une seule proposition de fusion, en squash.
- Commentaires, textes et commits en français. Noms de code en anglais pour le code neuf.
- Portées de commit : `auth`, `users`, `mix`, `backend`, `frontend`, `deploy`, `openspec`.
- Toute entrée de l'API passe par `zodDto`, en `z.strictObject`. Couverture de lignes : 90 % au moins sur chaque paquet.
- Toute route de `/api/admin/*` porte `@UseGuards(JwtAuthGuard, AdminGuard)`.
- Aucune réponse ne contient `password`, `googleId`, `keycloakId`, `incongruesToken`. Requêtes Prisma des comptes : toujours un `select`, jamais la ligne entière.
- Aucune route ne modifie `isAdmin`, `email`, `username` ni le titulaire d'un mix.
- Les tests existants de `mixes`, `users` et `EditMixView` passent **sans être modifiés**.
- Le backoffice n'importe ni `@/router`, ni `@/utils/share`, ni `useSeo`.
- Base locale `tambouille` : ne jamais y toucher. Les essais emploient `tambouille_fournees`.

## Review Focus

- **Double clic sur « Enregistrer » ou « Supprimer » :** une seule requête part (tâches 8 et 9).
- **Session expirée en pleine saisie :** la connexion recouvre l'écran, et la saisie est là au retour (tâche 7).
- **Recherche tapée vite :** une réponse lente n'écrase pas une plus récente (tâche 8).
- **Dernier élément d'une page supprimé :** la liste montre la page précédente, pas une page vide (tâche 8).
- **Compte ou mix supprimé entre-temps :** l'écran dit qu'il n'existe plus, sans erreur brute (tâches 8 et 9).

## Préparation

- [ ] `git fetch origin`. Si `main` a avancé, rebaser la branche, pas encore poussée.
- [ ] `npm ci` dans `backend/` et `frontend/` du worktree, avec npm 12.
- [ ] Vérifier le départ : `npm test` dans les deux paquets, `npm run test:e2e` dans `backend/`, `bash deploy/plesk-deploy.test.sh` et `bash deploy/version.test.sh`. Attendu : tout passe.

---

### Task 1: L'accès de l'API

**Files:**
- Create: `backend/src/common/allowed-origins.ts`, `backend/src/auth/session-accounts.ts`
- Modify: `backend/src/main.ts`, `backend/src/auth/guards/admin.guard.ts`, `backend/src/auth/strategies/jwt.strategy.ts`, `backend/src/auth/auth.module.ts`, `backend/test/http-harness.ts`, `backend/.env.example`
- Test: `backend/src/common/allowed-origins.spec.ts`, `backend/src/auth/session.http.spec.ts`

**Interfaces:**
- Produces: `allowedOrigins(env: NodeJS.ProcessEnv): string[]` ; `ADMIN_REQUIRED = 'admin_required'`, exporté par `admin.guard.ts` ; `SessionAccounts.exists(userId: string): Promise<boolean>`.

- [ ] **Step 1: Écrire les tests qui échouent.**

```ts
expect(allowedOrigins({})).toEqual(['http://localhost:5173']);
expect(allowedOrigins({ FRONTEND_URL: 'https://a.test' })).toEqual(['https://a.test']);
expect(allowedOrigins({ FRONTEND_URL: 'https://a.test', ADMIN_URL: 'https://b.test/' })).toEqual(['https://a.test', 'https://b.test']);
```

  Dans `session.http.spec.ts`, monter un contrôleur d'essai à trois routes : `JwtAuthGuard`, `OptionalJwtAuthGuard`, et `JwtAuthGuard` suivi d'`AdminGuard`.
  - `compte supprimé` : `exists` rend `false`. La première route répond 401, la deuxième 200 comme à un visiteur, la troisième 401.
  - `compte ordinaire` : la troisième répond 403, et son corps contient `{ message: 'Réservé aux administrateurs', code: 'admin_required' }`.

- [ ] **Step 2: Les voir échouer.** `npm test -- allowed-origins session.http`.

- [ ] **Step 3: Écrire le code.**
  - `allowedOrigins` retire la barre finale d'`ADMIN_URL` et ignore une valeur vide. `main.ts` passe son résultat à `enableCors({ origin })`. `FRONTEND_URL` garde ses autres usages.
  - `SessionAccounts` lit `prisma.user.findUnique({ where: { id }, select: { id: true } })`. `JwtStrategy.validate(payload)` devient asynchrone et rend `null` si le compte n'existe plus : passport répond alors 401, et `OptionalJwtAuthGuard` laisse passer un visiteur.
  - Le banc `http-harness.ts` fournit `{ provide: SessionAccounts, useValue: { exists: () => Promise.resolve(true) } }` **avant** `...providers`, pour qu'un test puisse le remplacer.
  - `AdminGuard` lève `new ForbiddenException({ statusCode: 403, message: 'Réservé aux administrateurs', code: ADMIN_REQUIRED })`.
  - `.env.example` : `ADMIN_URL`, en commentaire, décrite comme facultative.

- [ ] **Step 4: Tout repasser.** `npm test && npm run build && npm run lint:check && npm run format:check`. Attendu : tout passe.

- [ ] **Step 5: Commit.** `feat(auth): accepter le backoffice et fermer la session d'un compte supprimé`

---

### Task 2: Les mix, côté API

**Files:**
- Create: `backend/src/mixes/save-with-cover.ts`, `backend/src/admin/admin.module.ts`, `backend/src/admin/admin-mixes.controller.ts`, `backend/src/admin/admin-mixes.service.ts`, `backend/src/admin/dto/admin-lists.dto.ts`, `backend/src/admin/deletion-log.ts`
- Modify: `backend/src/mixes/mixes.service.ts`, `backend/src/mixes/mix-source.service.ts`, `backend/src/mixes/mixes.controller.ts`, `backend/src/mixes/mixes.module.ts`, `backend/src/app.module.ts`
- Test: `backend/src/mixes/mixes.service.spec.ts` (ajouts seulement), `backend/src/admin/admin-mixes.http.spec.ts`

**Interfaces:**
- Consumes: `AdminGuard` et `ADMIN_REQUIRED` (tâche 1).
- Produces:

```ts
// MixesService
updateAsAdmin(id: string, adminId: string, dto: UpdateMixDto, coverUrl?: string): Promise<MixResponse>
removeAsAdmin(id: string): Promise<{ id: string; userId: string }>
assertExists(id: string): Promise<void> // 404 sinon
// MixSourceService
refetchAsAdmin(mixId: string): Promise<MixImport & { autreFichier: boolean }>
// save-with-cover.ts
saveWithCover<T extends object>(
  deps: { coverImport: CoverImportService; storedFiles: StoredFilesService },
  dto: UpdateMixDto, file: UploadedFile | undefined,
  write: (coverUrl?: string) => Promise<T>,
): Promise<T & { pochetteNonImportee: boolean }>
// admin-mixes.service.ts
interface AdminMixRow { id; title; slug; artist; coverUrl; sourceType; playsCount; createdAt; user: { id; username; displayName } }
interface Page<T> { items: T[]; total: number; page: number; limit: number; totalPages: number }
ADMIN_MIX_SELECT // le `select` Prisma d'AdminMixRow, repris par la tâche 4
// deletion-log.ts
logDeletion(logger: Logger, entry: { adminId: string; kind: 'mix' | 'compte'; id: string; owner: string }): void
```

| Route | Réponse |
|---|---|
| `GET /admin/mixes?q&userId&cover=none&sort=recent\|title\|plays&page` | `Page<AdminMixRow>`, 25 par page |
| `GET /admin/mixes/:id` | le mix comme le site le rend, plus `fournees: number[]` |
| `PATCH /admin/mixes/:id` (multipart, `cover`) | comme `GET`, plus `pochetteNonImportee` |
| `POST /admin/mixes/:id/source` | 200, comme `POST /mixes/:id/source` |
| `DELETE /admin/mixes/:id` | 204 |

- [ ] **Step 1: Écrire les tests de service qui échouent.**
  - `updateAsAdmin modifie le mix d'un autre` : `mix.update` reçoit les données, sans `userId` ni `slug`.
  - `removeAsAdmin garde la trace au nom du titulaire` : le mix est à `owner`, et `deletedSource.upsert` reçoit `create: { userId: 'owner', sourcePageUrl }`.
  - `removeAsAdmin efface l'audio et la pochette`, après `mix.delete`.
  - `update` et `remove` refusent toujours un autre compte par un 403.

- [ ] **Step 2: Écrire les tests de routes qui échouent**, sur le modèle de `fournees.http.spec.ts`.
  - Chaque route : 401 sans session, 403 pour un compte ordinaire, et aucune écriture dans les deux cas.
  - `GET` : `q` cherche dans `title` et `artist`, sans la casse. `cover=none` filtre `coverUrl: null`. Une valeur inconnue de `sort` donne 400.
  - Le tri finit toujours par `id`, pour une pagination stable.
  - `GET /:id` : `fournees` rend les numéros triés, brouillons compris ; 404 pour un mix absent.
  - `PATCH` sur un mix absent : 404 **avant** tout téléchargement de pochette.
  - `DELETE` : le journal reçoit `suppression admin=u1 nature=mix id=m1 titulaire=pierrot`. Le titulaire est son nom d'utilisateur, ou son identifiant s'il n'en a pas. Aucune ligne si la suppression échoue.

- [ ] **Step 3: Les voir échouer.** `npm test -- mixes.service admin-mixes`.

- [ ] **Step 4: Écrire le code.**
  - Dans `MixesService`, `update` et `remove` gardent leur signature et leur contrôle, puis appellent une partie privée commune qui reçoit le mix déjà lu. Cette partie prend `mix.userId` pour la trace.
  - `saveWithCover` reçoit l'enchaînement actuel du contrôleur : résoudre la pochette, `eraseOnFailure`, calculer `pochetteNonImportee`. Les deux contrôleurs l'appellent après leur propre contrôle. Le constructeur de `MixesController` ne change pas.
  - `AdminMixesController` reprend le même `FileInterceptor` que `PATCH /mixes/:id`.
  - `MixesModule` exporte aussi `MixSourceService`. `AdminModule` importe `MixesModule` et entre dans `AppModule`.

- [ ] **Step 5: Tout repasser.** `npm test && npm run build && npm run lint:check`. Attendu : tout passe, et `git diff origin/main -- backend/src/mixes/*.spec.ts` ne montre que des ajouts.

- [ ] **Step 6: Commit.** `feat(mix): laisser un administrateur corriger et supprimer un mix`

---

### Task 3: Les comptes, côté API

**Files:**
- Create: `backend/src/admin/admin-users.controller.ts`, `backend/src/admin/admin-users.service.ts`, `backend/src/admin/dto/update-admin-user.dto.ts`
- Modify: `backend/src/admin/admin.module.ts`, `backend/src/admin/dto/admin-lists.dto.ts`, `backend/src/users/users.module.ts` (exporter `UsersService`)
- Test: `backend/src/admin/admin-users.http.spec.ts`

**Interfaces:**
- Consumes: `Page<T>`, `logDeletion` (tâche 2) ; `UsersService.deleteAccount(userId)` ; `StoredFilesService.eraseReplaced`.
- Produces:

```ts
interface AdminUserRow { id; username: string | null; displayName; email; avatarUrl; isAdmin; createdAt; mixesCount: number }
interface AdminUser extends AdminUserRow {
  bio: string | null; coverUrl: string | null;
  signIn: ('password' | 'google' | 'member-card')[];
  playlistsCount: number; commentsCount: number;
  /** Ce qui partirait avec le compte. */
  deletion: { mixes: number; playlists: number; comments: number; fournees: number[] };
}
```

| Route | Réponse |
|---|---|
| `GET /admin/users?q&sort=recent\|name\|mixes&page` | `Page<AdminUserRow>`, 25 par page |
| `GET /admin/users/:id` | `AdminUser` |
| `PATCH /admin/users/:id` | corps `{ displayName?, bio?, removeAvatar?: true, removeCover?: true }`, rend `AdminUser` |
| `DELETE /admin/users/:id` | 204 |

- [ ] **Step 1: Écrire les tests qui échouent.**
  - Gardes : comme à la tâche 2, sur les quatre routes.
  - `q` cherche dans `username`, `displayName` et `email`. Un compte sans `username` paraît.
  - `aucun secret ne sort` : la doublure Prisma rend une ligne complète avec `password`, `googleId`, `keycloakId` et `incongruesToken`. Le texte JSON des trois réponses ne contient aucune de ces valeurs.
  - `signIn` : déduit de ces colonnes, dans l'ordre du type.
  - `deletion.comments` : `comment.count` reçoit `OR: [{ userId: id }, { mix: { userId: id } }, { parent: { userId: id } }]`.
  - `deletion.fournees` : numéros distincts et triés.
  - `PATCH` : réussit sans `username`. `{ isAdmin: true }`, `{ email: 'x@y.fr' }`, `{ displayName: '   ' }`, 51 caractères de nom et 281 de bio donnent 400, sans écriture.
  - `removeAvatar` : `avatarUrl` passe à `null`, puis l'ancien fichier est effacé. Même chose pour `removeCover`.
  - `DELETE` d'un administrateur, soi-même compris : 403, message `Un compte administrateur ne se supprime pas d'ici`, **sans** `code`, et `deleteAccount` n'est pas appelé.
  - `DELETE` d'un compte ordinaire : 204, `deleteAccount` appelé une fois, ligne `suppression admin=u1 nature=compte id=u2 titulaire=pierrot`, sans adresse mail.
  - Compte absent : 404 sur les trois routes par identifiant.

- [ ] **Step 2: Les voir échouer.** `npm test -- admin-users`.

- [ ] **Step 3: Écrire le code.** `AdminUsersService` a ses propres lectures et sa propre mise à jour : `UsersService.updateProfile` refuse un compte sans nom. Le nom affiché est rogné avant d'être mesuré.

- [ ] **Step 4: Tout repasser.** `npm test && npm run build && npm run lint:check`.

- [ ] **Step 5: Commit.** `feat(users): laisser un administrateur gérer les comptes`

---

### Task 4: Les statistiques, côté API

**Files:**
- Create: `backend/src/admin/stats.controller.ts`, `backend/src/admin/stats.service.ts`, `backend/src/admin/paris-months.ts`
- Modify: `backend/src/admin/admin.module.ts`
- Test: `backend/src/admin/paris-months.spec.ts`, `backend/src/admin/stats.http.spec.ts`, `backend/test/admin.e2e-spec.ts`

**Interfaces:**
- Consumes: `AdminMixRow` et `ADMIN_MIX_SELECT` (tâche 2).
- Produces: `parisMonths(now: Date, count: number): string[]` ; `StatsService.read(now?: Date): Promise<AdminStats>` ; `GET /admin/stats`.

```ts
interface AdminStats {
  asOf: string;
  totals: {
    users: Count; mixes: Count; playlists: Count; comments: Count; favorites: Count; // Count = { total: number; recent: number }
    plays: number; recentListeners: number; mixesWithoutCover: number;
  };
  months: { month: string; mixes: number; users: number }[]; // 12, du plus ancien au mois en cours, 'AAAA-MM'
  topMixes: AdminMixRow[]; // 10 au plus, playsCount > 0
  topUsers: { id: string; username: string | null; displayName: string; avatarUrl: string | null; mixesCount: number; plays: number }[];
}
```

- [ ] **Step 1: Écrire les tests qui échouent.**

```ts
expect(parisMonths(new Date('2027-01-31T23:30:00Z'), 2)).toEqual(['2027-01', '2027-02']);
expect(parisMonths(new Date('2027-01-01T12:00:00Z'), 12)[0]).toBe('2026-02');
```

  `stats.http.spec.ts` : 401, 403, et une réponse complète sur une base vide, avec des zéros et des listes vides.

  `admin.e2e-spec.ts`, avec sa propre base comme `fournees.e2e-spec.ts` et `now = 2027-02-15T12:00:00Z` :
  - un mix du `2027-01-31 23:30` UTC compte en `2027-02` ;
  - un mois sans ajout vaut 0 ;
  - `recent` compte un ajout d'il y a 29 jours, pas celui d'il y a 31 ;
  - `recentListeners` compte une personne une seule fois pour deux mix ;
  - `topMixes` exclut un mix sans écoute, `topUsers` exclut un compte sans mix ;
  - supprimer un compte ayant un mix venu d'une page source ne laisse ni mix, ni commentaire, ni place en fournée ;
  - `removeAsAdmin` écrit dans `deleted_sources` au nom du titulaire.

- [ ] **Step 2: Les voir échouer.** `npm test -- paris-months stats` puis `npm run test:e2e -- admin`.

- [ ] **Step 3: Écrire le code.** Les mois se groupent en SQL, car les colonnes sont en temps universel sans fuseau :

```sql
to_char("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Paris', 'YYYY-MM')
```

  Le reste passe par `count`, `aggregate` et `groupBy`, en parallèle. À égalité, les classements se départagent par `id`.

- [ ] **Step 4: Tout repasser.** `npm run test:cov && npm run test:e2e && npm run build && npm run lint:check && npm run format:check`.

- [ ] **Step 5: Commit.** `feat(backend): donner les statistiques aux administrateurs`

---

### Task 5: La seconde construction

**Files:**
- Create: `frontend/admin/index.html`, `frontend/admin/main.ts` (une ligne : `import '../src/admin/main'`), `frontend/admin/public/.htaccess`, `frontend/admin/public/robots.txt`, `frontend/vite.admin.config.ts`, `frontend/scripts/check-builds.mjs`, `frontend/src/admin/main.ts`, `frontend/src/admin/AdminApp.vue`, `frontend/src/admin/admin.css`, `frontend/src/assets/site.css`
- Modify: `frontend/src/main.ts`, `frontend/package.json`, `frontend/.env.production`, `frontend/.env.example`, `frontend/vite.config.ts` (variable de test), `frontend/tsconfig.app.json`, `frontend/tsconfig.node.json`, `frontend/.gitignore`, `frontend/.prettierignore`, `frontend/.oxlintrc.json`, `frontend/eslint.config.ts`, `.claude/launch.json`

**Interfaces:**
- Produces: `npm run build` écrit `dist` et `dist-admin`, puis les contrôle ; `npm run dev:admin` sur le port 5174 ; variable `VITE_SITE_URL`, sans barre finale ; classe repère `[--tb-admin:1]` sur la racine d'`AdminApp`.

- [ ] **Step 1: Écrire le contrôle.** Noter d'abord la taille de la feuille de style actuelle, par `npm run build`, pour l'étape 5. `check-builds.mjs` lit les deux dossiers et sort en erreur, en nommant le fichier, si :
  - un `.js`, `.css` ou `.html` de `dist` contient `tb-admin` ;
  - aucun `.css` ou aucun `.js` de `dist-admin` ne contient `tb-admin` : le contrôle précédent ne prouverait alors rien ;
  - `dist-admin` contient `googletagmanager` ou `ROBOT_APERCU` ;
  - il manque à `dist-admin` : `index.html`, `.htaccess`, `robots.txt`, `favicon.ico` ou `fonts/rambla-400-latin.woff2` ;
  - `dist-admin/.htaccess` ne contient pas `X-Robots-Tag`, `X-Frame-Options` et `Referrer-Policy`.

- [ ] **Step 2: Le voir échouer.** `node scripts/check-builds.mjs`. Attendu : `dist-admin` absent.

- [ ] **Step 3: Écrire la construction.**
  - `vite.admin.config.ts` : `root: 'admin'`, `envDir` sur `frontend/`, `publicDir` sur `admin/public`, `outDir: '../dist-admin'` avec `emptyOutDir`, même alias `@`, port 5174, même relais `/api`, `server.fs.allow: ['..']`.
  - Un petit greffon local livre `public/fonts/*` et `public/favicon.ico` : `emitFile` à la construction, un relais en développement. Le reste de `public/` ne doit pas suivre.
  - `package.json` : `"build-admin": "vite build --config vite.admin.config.ts"`, `"dev:admin"`, et `"build": "run-p type-check build-only build-admin && node scripts/check-builds.mjs"`.
  - Styles : `main.css` reste commun et inchangé. `site.css` contient `@import './main.css';` et `@source not '../admin';`, et remplace `main.css` dans `src/main.ts`. `admin.css` contient `@import '../assets/main.css';`, `@source '.';` et `@source '../components';`.
  - `.htaccess` du backoffice : le repli vers `index.html` et les règles de cache du site, sans la partie des robots d'aperçu, plus `X-Robots-Tag: noindex`, `X-Frame-Options: DENY` et `Referrer-Policy: same-origin`.
  - `robots.txt` : `User-agent: *` et `Disallow: /`.
  - `VITE_SITE_URL` : `https://tambouille.pantagruweb.club` en production, `http://localhost:5173` en exemple, `https://site.test` dans les tests.
  - `dist-admin` rejoint les dossiers ignorés par git, prettier, oxlint et eslint.
  - `AdminApp` n'affiche ici que le nom « Tambouille backoffice ».

- [ ] **Step 4: Vérifier.** `npm run build && npm run lint:check && npm run format:check && npm test`. Attendu : tout passe. Retirer un instant `@source not` de `site.css` et reconstruire : le contrôle doit échouer. Le remettre.

- [ ] **Step 5: Comparer le site public.** La feuille de style de `dist` a la même taille qu'avant la tâche, à 1 % près, et la page d'accueil s'affiche sans différence.

- [ ] **Step 6: Commit.** `feat(frontend): construire le backoffice à part du site`

---

### Task 6: Le formulaire de mix partagé

**Files:**
- Create: `frontend/src/components/MixForm.vue`
- Modify: `frontend/src/views/EditMixView.vue`
- Test: `frontend/src/components/__tests__/MixForm.spec.ts` ; `frontend/src/views/__tests__/EditMixView.spec.ts` inchangé

**Interfaces:**
- Produces:

```ts
defineProps<{ mix: Mix; endpoint: string; formId?: string }>() // endpoint : `/mixes/<id>` ou `/admin/mixes/<id>`
defineEmits<{ saved: []; 'update:dirty': [boolean]; 'update:saving': [boolean] }>()
defineSlots<{ actions(props: { saving: boolean; dirty: boolean }): unknown }>()
```

- [ ] **Step 1: Écrire les tests qui échouent.**
  - `endpoint="/admin/mixes/m1"` : l'enregistrement part vers `PATCH /admin/mixes/m1`, et la relecture vers `POST /admin/mixes/m1/source`.
  - `dirty` : faux au départ, vrai après une frappe, faux si l'on retape la valeur d'origine, vrai dès qu'une pochette est choisie.
  - Deux envois du formulaire de suite : une seule requête.
  - `pochetteNonImportee` : le message s'affiche, `saved` n'est pas émis, et `dirty` redevient faux.

- [ ] **Step 2: Les voir échouer.** `npm test -- MixForm`.

- [ ] **Step 3: Déplacer.** Champs, tracklist, pochette, relecture de la source et envoi passent dans `MixForm`. `EditMixView` garde le chargement, le contrôle du titulaire, `useSeo`, la route de retour et ses deux boutons, dans la fente `actions`.

- [ ] **Step 4: Tout repasser.** `npm test && npm run type-check`. Attendu : `EditMixView.spec.ts` passe sans modification.

- [ ] **Step 5: Commit.** `refactor(frontend): partager le formulaire de mix`

---

### Task 7: La connexion et le cadre du backoffice

**Files:**
- Create: `frontend/src/admin/router.ts`, `frontend/src/admin/useAdminSession.ts`, `frontend/src/admin/components/AdminLogin.vue`, `frontend/src/admin/components/AdminHeader.vue`, `frontend/src/admin/components/AdminToast.vue`, `frontend/src/admin/useToast.ts`, `frontend/src/admin/views/HomeView.vue`, `frontend/src/admin/views/NotFoundView.vue`
- Modify: `frontend/src/admin/AdminApp.vue`, `frontend/src/admin/main.ts`
- Test: `frontend/src/admin/__tests__/session.spec.ts`, `frontend/src/admin/__tests__/harness.ts`

**Interfaces:**
- Consumes: `useAuthStore()` ; `code: 'admin_required'` (tâche 1).
- Produces: `useAdminSession(): { open: Ref<boolean>; notice: Ref<string>; signIn(id: string, password: string): Promise<void>; signOut(): void }` ; `showToast(text: string)` ; `siteUrl(path: string): string` ; noms de routes `home`, `users`, `user`, `mixes`, `mix` aux chemins `/`, `/utilisateurs`, `/utilisateurs/:id`, `/mix`, `/mix/:id` ; `mountAdmin(path: string)` pour les tests, sur le modèle du banc du site.

- [ ] **Step 1: Écrire les tests qui échouent.**
  - Sans session : l'écran de connexion, et aucune requête vers `/admin/*`.
  - Mauvais mot de passe : le message de l'API, et l'écran reste là.
  - Compte ordinaire : « Ce compte n'a pas accès au backoffice. », et `accessToken` vaut `null`.
  - Administrateur sur `/mix?q=want` : la page demandée s'ouvre, l'adresse n'a pas changé.
  - Session gardée mais droit retiré : au démarrage, `/auth/me` rend `isAdmin: false`, et la connexion s'affiche avec le même message.
  - 401 pendant la visite : la connexion recouvre l'écran avec « Ta session a expiré. ». Une saisie en cours est intacte après reconnexion.
  - 403 avec `admin_required` : la connexion s'affiche. 403 sans ce code : la session reste ouverte.
  - « Quitter » : la connexion s'affiche, et la page précédente est démontée.

- [ ] **Step 2: Les voir échouer.** `npm test -- src/admin`.

- [ ] **Step 3: Écrire le code.** Il n'y a pas de route de connexion. `AdminApp` monte `RouterView` à la première session ouverte, puis le cache par `v-show` tant que la session est fermée : c'est ce qui garde la saisie. « Quitter » le démonte. Un intercepteur d'`apiClient`, installé par `main.ts`, traite le 403 ; le 401 ferme déjà la session dans le client commun.
  - L'écran de connexion a un lien « Mot de passe oublié » vers le site, et n'offre ni Google ni la carte de membre.
  - L'en-tête suit la maquette. « Fournées ↗ » mène à `siteUrl('/settings#fournees')`, dans un nouvel onglet.
  - Chaque route écrit `document.title`.

- [ ] **Step 4: Tout repasser.** `npm test && npm run build && npm run lint:check`.

- [ ] **Step 5: Commit.** `feat(frontend): ouvrir le backoffice aux administrateurs`

---

### Task 8: Les comptes

**Files:**
- Create: `frontend/src/admin/types.ts`, `frontend/src/admin/useAdminList.ts`, `frontend/src/admin/useUnsavedGuard.ts`, `frontend/src/admin/components/ConfirmDialog.vue`, `frontend/src/admin/views/UsersView.vue`, `frontend/src/admin/views/UserView.vue`
- Modify: `frontend/src/admin/router.ts`
- Test: `frontend/src/admin/__tests__/useAdminList.spec.ts`, `frontend/src/admin/__tests__/users.spec.ts`

**Interfaces:**
- Consumes: routes et types de la tâche 3, recopiés dans `types.ts` avec ceux des tâches 2 et 4 ; `PaginationBar`.
- Produces:

```ts
useAdminList<T>(endpoint: string, keys: readonly string[]): {
  items: Ref<T[]>; total: Ref<number>; totalPages: Ref<number>; loading: Ref<boolean>; failed: Ref<boolean>;
  filters: Ref<Record<string, string>>; page: WritableComputedRef<number>; reload(): Promise<void>
}
useUnsavedGuard(dirty: Ref<boolean>): { asking: Ref<boolean>; leave(): void; stay(): void }
// ConfirmDialog : props { open, title, confirmLabel, mustType?: string, busy?: boolean, error?: string }, émet `confirm` et `cancel`
```

- [ ] **Step 1: Écrire les tests de `useAdminList` qui échouent.**
  - Les filtres et la page se lisent et s'écrivent dans l'adresse. Changer un filtre revient à la page 1.
  - Une frappe attend 300 ms avant de partir. Une réponse lente, arrivée après une plus récente, est ignorée.
  - Une page au-delà de la dernière recharge la dernière.
  - Panne : `failed` est vrai, et `reload()` repart.

- [ ] **Step 2: Écrire les tests d'écran qui échouent.**
  - Liste : pastille « admin », mention « inscription inachevée », « Aucun compte ne correspond. ».
  - Fiche : « Enregistrer » est inactif sans changement. `PATCH` n'envoie que les champs modifiés, `removeAvatar: true` compris. Deux clics font une seule requête.
  - Fiche d'un administrateur : aucun bouton de suppression, et « Un compte administrateur ne se supprime pas d'ici. ».
  - Suppression : la fenêtre annonce les nombres de `deletion` et les numéros de fournées. Le bouton s'active quand le nom d'utilisateur retapé est exact, ou l'adresse mail sans nom. Après le 204 : retour à la liste, et « Compte supprimé. ».
  - 403 à la suppression : le message de l'API dans la fenêtre, et la session reste ouverte.
  - Compte disparu : « Ce compte n'existe plus. », avec un lien vers la liste.
  - Quitter avec une saisie en cours demande confirmation. « Rester » garde l'adresse et la saisie.

- [ ] **Step 3: Les voir échouer, puis écrire le code.** `ConfirmDialog` emploie l'élément `<dialog>` natif : focus gardé dedans, Échap annule, et Entrée ne valide que si le mot est exact. Sous 800 px, les tableaux deviennent des lignes empilées, comme sur la maquette.

- [ ] **Step 4: Tout repasser.** `npm test && npm run build && npm run lint:check`.

- [ ] **Step 5: Commit.** `feat(users): gérer les comptes depuis le backoffice`

---

### Task 9: Les mix

**Files:**
- Create: `frontend/src/admin/views/MixesView.vue`, `frontend/src/admin/views/MixView.vue`
- Modify: `frontend/src/admin/router.ts`
- Test: `frontend/src/admin/__tests__/mixes.spec.ts`

**Interfaces:**
- Consumes: `MixForm` (tâche 6) ; `useAdminList`, `useUnsavedGuard`, `ConfirmDialog` (tâche 8) ; routes de la tâche 2 ; `coverSrc` ; `siteUrl` (tâche 7).

- [ ] **Step 1: Écrire les tests qui échouent.**
  - Liste : filtres « Titulaire » et « Pochette » dans l'adresse, `?cover=none` compris. Un mix lu ailleurs montre un tiret, avec « Lu depuis une autre plateforme » pour les lecteurs d'écran. Sans pochette, l'image de remplacement.
  - Fiche : enregistrer envoie `PATCH /admin/mixes/:id`, recharge la fiche et annonce « Mix enregistré. ».
  - « Voir sur le site ↗ » mène à `https://site.test/mixes/pierrot/mon-mix`.
  - Suppression : la fenêtre donne le titre et le titulaire, et nomme les fournées qui citent le mix. Deux clics font une seule requête. Ensuite, retour à la liste et « Mix supprimé. ».
  - Mix disparu, saisie en cours : mêmes règles qu'à la tâche 8.

- [ ] **Step 2: Les voir échouer, puis écrire le code.** Le filtre « Titulaire » est un menu alimenté par `GET /admin/users?sort=name`, lu page après page. Il montre les comptes qui ont au moins un mix.

- [ ] **Step 3: Tout repasser.** `npm test && npm run build && npm run lint:check`.

- [ ] **Step 4: Commit.** `feat(mix): gérer les mix depuis le backoffice`

---

### Task 10: L'accueil et ses statistiques

**Files:**
- Create: `frontend/src/admin/components/StatTile.vue`, `frontend/src/admin/components/MonthBars.vue`
- Modify: `frontend/src/admin/views/HomeView.vue`
- Test: `frontend/src/admin/__tests__/home.spec.ts`

**Interfaces:**
- Consumes: `AdminStats` (tâche 4).

- [ ] **Step 1: Écrire les tests qui échouent.**
  - Huit cases, dans l'ordre de la maquette. « Comptes », « Mixs » et « Mixs sans pochette » mènent à leur liste, la dernière avec `cover=none`.
  - « Écoutes » porte « hors mixs lus depuis une autre plateforme ».
  - `MonthBars` : douze barres, la valeur écrite au-dessus de chacune, zéro compris. Une liste cachée à l'œil donne mois et valeurs aux lecteurs d'écran. Douze zéros ne cassent rien.
  - Les classements ouvrent la fiche. Vides, ils disent « Aucune écoute pour l'instant. » et « Aucun mix pour l'instant. ».
  - La phrase « Ces chiffres ne comptent que ce qui existe encore » est présente.
  - Panne : un message, et un bouton « Réessayer » qui relance l'appel.

- [ ] **Step 2: Les voir échouer, puis écrire le code.** Barres en HTML et CSS. Nombres et dates au format français.

- [ ] **Step 3: Tout repasser.** `npm run test:cov && npm run build && npm run lint:check && npm run format:check`.

- [ ] **Step 4: Commit.** `feat(frontend): montrer les statistiques à l'accueil du backoffice`

---

### Task 11: La livraison

**Files:**
- Modify: `deploy/version.sh`, `deploy/plesk-deploy.sh`, `.github/workflows/ci.yml`
- Test: `deploy/version.test.sh`, `deploy/plesk-deploy.test.sh`

**Interfaces:**
- Consumes: `frontend/dist-admin` (tâche 5).
- Produces: destination `$HOME_TAMBOUILLE/admin.tambouille.pantagruweb.club`.

- [ ] **Step 1: Écrire les cas qui échouent.**
  - `version.test.sh` : `contenu` ajoute `frontend/dist-admin` si le dossier existe, et rien sinon.
  - `plesk-deploy.test.sh` :
    - nominal : `index.html`, `.htaccess`, `assets/` et `fonts/` arrivent dans le dossier du sous-domaine, l'ancien `assets/` a disparu, et un fichier étranger au backoffice, `garde.txt`, est toujours là ;
    - dossier absent : sortie 0, `AVERTISSEMENT` dans la sortie, site public et API à jour, redémarrage demandé ;
    - dossier en lecture seule : mêmes attentes. Ce cas est sauté si le test tourne en `root` ;
    - archive sans `dist-admin` : sortie 0, aucun avertissement, dossier du sous-domaine intact.

- [ ] **Step 2: Les voir échouer.** `bash deploy/version.test.sh ; bash deploy/plesk-deploy.test.sh`.

- [ ] **Step 3: Écrire le code.**
  - Le backoffice se copie après le site public et avant le redémarrage, comme le front : dossiers nommés un par un, puis fichiers de premier niveau.
  - `set -e` ne joue pas dans une fonction appelée avec `||`. Enchaîner donc ses commandes par `&&`, pour que tout échec mène à l'avertissement.
  - `ci.yml`, tâche `construire` : rien à changer. Elle lance `npm run build`, puis archive ce que `contenu` annonce.
  - `ci.yml`, tâche `deploy`, « Déballer et nommer la version » : écrire aussi `frontend/dist-admin/version.txt` si le dossier existe.
  - `ci.yml`, tâche `deploy`, dernière étape : si `$RUNNER_TEMP/version/frontend/dist-admin` existe, lire `https://admin.tambouille.pantagruweb.club/version.txt?$SHA`. En cas d'échec, écrire `::warning::Le backoffice ne répond pas avec la bonne version` et sortir en succès.

- [ ] **Step 4: Repasser les deux tests.** Attendu : `tous les cas passent`, deux fois.

- [ ] **Step 5: Commit.** `feat(deploy): livrer le backoffice sans bloquer le site`

---

### Task 12: La documentation et le contrôle d'ensemble

**Files:**
- Modify: `README.md`, `backend/README.md`, `frontend/README.md`, `docs/glossary.md`, `docs/architecture/arc42/05-building-block-view.md`, `openspec/changes/ouvrir-un-backoffice/tasks.md`

- [ ] **Step 1: Écrire la documentation.**
  - README : le second site, `npm run dev:admin`, `ADMIN_URL`, et les réglages du serveur à faire une fois (DNS, certificat, droits du dossier).
  - README du backend : ce que le droit d'administrer permet désormais, et où lire les suppressions au journal.
  - Glossaire : l'administrateur gère les fournées, les comptes et les mix.
  - Vue des blocs : le module `admin` et `frontend/src/admin`.

- [ ] **Step 2: Repasser tout.** Dans les deux paquets : `test:cov`, `build`, `lint:check`, `format:check`. Puis `npm run test:e2e`, les deux tests de `deploy/`, et `npx openspec validate ouvrir-un-backoffice --strict`.

- [ ] **Step 3: Essayer pour de vrai**, avec la base `tambouille_fournees`, un compte administrateur et un compte ordinaire d'essai.
  - Chaque écran, à 1280 px et 375 px, sans défilement horizontal, et entièrement au clavier.
  - Corriger un mix d'un autre compte, le supprimer, puis supprimer le compte. Le site public doit suivre.
  - Écran d'édition du titulaire, sur le site public : inchangé.
  - Chaque écran comparé à la maquette validée.
  - Les écrans dans Safari ou Firefox, ou le dire dans la proposition de fusion si ce n'est pas fait.

- [ ] **Step 4: Commit.** `docs(openspec): décrire le backoffice`

---

## Avant la fusion et la mise en ligne

Ces étapes ne sont pas à la portée d'un agent : elles demandent la main sur GitHub, Cloudflare ou Plesk.

- [ ] **[avant de coder]** L'accord avec nota2k/tambouille#120.
- [ ] **[avant le déploiement]** L'entrée DNS, puis le certificat.
- [ ] **[avant le déploiement]** Les droits du dossier du sous-domaine, et `ADMIN_URL=https://admin.tambouille.pantagruweb.club` dans le `.env` du serveur.
- [ ] **[avant le déploiement]** Une sauvegarde régulière de la base.
- [ ] **[demande un déploiement]** Se connecter, puis modifier et supprimer un mix et un compte d'essai.
- [ ] **[demande un déploiement]** Archiver `editer-les-fournees`, puis ce changement.
