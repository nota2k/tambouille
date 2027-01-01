# Éditeur de fournées : plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**But :** composer, prévisualiser et publier une fournée depuis les réglages d'un administrateur, sans commit ni déploiement.

**Architecture :** les fournées vivent dans deux tables, reprises des fichiers par la migration. Un module Nest `fournees` sert la fournée du jour au public et l'édition aux administrateurs. Le frontend perd ses fichiers markdown et gagne une section des réglages et un éditeur, dont l'aperçu emploie le vrai bandeau.

**Technique :** NestJS 12, Prisma 7, PostgreSQL 16, zod, Vue 3, Pinia, Tailwind 4, Vitest. Aucune dépendance nouvelle.

**Conception :** `openspec/changes/editer-les-fournees/` : `proposal.md`, `design.md` et `specs/`. Maquette validée : `.superpowers/maquettes/editeur-fournees.html`, hors du dépôt.

## Global Constraints

- Branche `feat/editer-les-fournees`, tirée de `origin/main`. Une seule proposition de fusion, en squash.
- Commentaires, textes et commits en français. Noms de code en anglais pour le code neuf.
- Portées de commit permises : `fournées`, `auth`, `flux`, `frontend`, `backend`, `deploy`, `openspec`, `conventions`.
- Toute entrée de l'API passe par `zodDto`. Couverture de lignes : 90 % au moins sur chaque paquet.
- Le jour se compte à Paris. Dans l'API, un jour est un texte `AAAA-MM-JJ`.
- Couleur : `#RRGGBB`. Gabarits : `large` quatre mix, `tall` cinq mix. Moins de trois mix : pas de bandeau.
- Accueil : attente de 1500 ms au plus, décalage cumulé sous 0,1, plus grand élément visible retardé de 200 ms au plus.
- Aucune route ne modifie `User.isAdmin`.

## Review Focus

- **Pied de page pendant l'attente :** la page vide garde la hauteur de l'écran, sinon le pied remonte puis saute (tâche 5).
- **Double clic sur « Enregistrer » ou « Publier » :** une seule requête, une seule fournée créée (tâche 7).
- **Session expirée ou panne pendant l'enregistrement :** la saisie reste à l'écran, avec un message (tâche 7).
- **Mix supprimé entre l'ouverture et l'enregistrement :** refus clair sur les mix, pas d'erreur 500 (tâche 3).
- **Droit tout juste donné, session déjà ouverte :** l'éditeur s'ouvre sans se reconnecter (tâche 6).

## Préparation

- [ ] `git fetch origin` : si `main` a avancé, rebaser la branche. La migration doit rester la dernière par son nom.
- [ ] `npm ci` dans `backend/` et `frontend/` du worktree, puis `docker compose up -d` à la racine.
- [ ] Vérifier le point de départ : `npm test` dans les deux paquets, `npm run test:e2e` dans `backend/`. Attendu : tout passe.

---

### Task 1: Les tables et la reprise

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/20270102000000_fournees/migration.sql`
- Test: `backend/test/fournees.e2e-spec.ts`

**Interfaces:**
- Produces: `User.isAdmin: boolean` ; modèles Prisma `Fournee` et `FourneeMix` ci-dessous.

- [x] **Step 1: Écrire l'e2e qui échoue.** Reprendre la mise en place de `test/menu.e2e-spec.ts` (base jetable `tambouille_fournees_e2e_<pid>`). Appliquer toutes les migrations **sauf** `20270102000000_fournees`, insérer le compte `Nota2K` (casse différente exprès) et les 12 mix de la reprise avec leurs slugs, sauf `souvenir-des-sequelles` (il en reste 11), puis appliquer la dernière.

```ts
const lignes = await db.query(
  `SELECT f.number, f.status, f.color, f."startsOn"::text, f."endsOn"::text, array_agg(m.slug ORDER BY fm.position) AS slugs
   FROM fournees f LEFT JOIN fournee_mixes fm ON fm."fourneeId" = f.id LEFT JOIN mixes m ON m.id = fm."mixId"
   GROUP BY f.id ORDER BY f.number`,
);
expect(lignes.rows.map(({ number, status }) => [number, status])).toEqual([
  [18, 'paused'], [19, 'paused'], [20, 'published'],
]);
expect(lignes.rows[2]).toMatchObject({
  color: '#ff37ff', startsOn: '2026-11-14', endsOn: '2026-12-12',
  slugs: ['go-go-america-want-9', 'want-12', 'extatic-london-dancefloor-want-13', 'welcome-to-our-new-galaxy-want-06'],
});
// Le mix absent de la base est omis, sans faire échouer la migration.
expect(lignes.rows[0].slugs).toEqual(['maladresse-ris-de-veau', 'pronto-pyrolyse', 'antimythes']);
expect(lignes.rows[1].slugs).toHaveLength(4);
```

  Second test, `supprimer un mix le retire de sa fournée` : `DELETE FROM mixes WHERE slug = 'want-12'` laisse trois lignes à la fournée 20.

- [x] **Step 2: Le voir échouer.** `npm run test:e2e -- fournees`. Attendu : migration introuvable.

- [x] **Step 3: Écrire le schéma.**

```prisma
model Fournee {
  id        String    @id @default(uuid())
  number    Int       @unique
  /// 'large' | 'tall'. Un texte et non un enum, comme `Mix.sourceType`.
  layout    String    @default("large")
  title     String    @default("")
  period    String    @default("")
  color     String    @default("#ff2d6f")
  inverted  Boolean   @default(false)
  curator   String    @default("")
  intro     String    @default("")
  startsOn  DateTime? @db.Date
  endsOn    DateTime? @db.Date
  /// 'draft' | 'published' | 'paused'
  status    String    @default("draft")
  createdAt DateTime  @default(now())
  updatedAt DateTime  @updatedAt
  mixes     FourneeMix[]

  @@map("fournees")
}

model FourneeMix {
  fourneeId String
  mixId     String
  position  Int
  fournee   Fournee @relation(fields: [fourneeId], references: [id], onDelete: Cascade)
  mix       Mix     @relation(fields: [mixId], references: [id], onDelete: Cascade)

  @@id([fourneeId, mixId])
  @@unique([fourneeId, position])
  @@index([mixId])
  @@map("fournee_mixes")
}
```

  Ajouter `isAdmin Boolean @default(false)` à `User` et `fourneeMixes FourneeMix[]` à `Mix`.

- [x] **Step 4: Écrire la migration.** Générer la structure avec `npx prisma migrate dev --create-only --name fournees`, renommer le dossier, puis ajouter la reprise : trois `INSERT INTO "fournees"` d'identifiants `fournee-18`, `fournee-19` et `fournee-20`, et leurs mix par :

```sql
INSERT INTO "fournee_mixes" ("fourneeId", "mixId", "position")
SELECT r."fourneeId", m."id", r."position"
FROM (VALUES ('fournee-18', 'maladresse-ris-de-veau', 0) /* … une ligne par mix */) AS r("fourneeId", "slug", "position")
JOIN "users" u ON lower(u."username") = 'nota2k'
JOIN "mixes" m ON m."userId" = u."id" AND m."slug" = r."slug"
ON CONFLICT DO NOTHING;
```

  Textes, couleurs, dates et ordre recopiés à l'identique de ces sources. Statut : 18 et 19 `paused`, 20 `published`.

| N° | Source |
|---|---|
| 18 | `frontend/src/content/fournees/_archived/2026-hiver.md`, sans le mix de `Lenta-po` |
| 19 | `git show ff80e70:frontend/src/content/fournees/2026-violence.md` |
| 20 | `frontend/src/content/fournees/2026-want.md` |

- [x] **Step 5: Le voir passer.** `npm run test:e2e -- fournees`, puis `npx prisma migrate dev` : aucune dérive signalée.
- [x] **Step 6: Commit** `feat(fournées): ranger les fournées en base et reprendre les 18, 19 et 20`

---

### Task 2: Le droit d'administrer

**Files:**
- Create: `backend/src/auth/guards/admin.guard.ts`, `backend/src/scripts/set-admin.ts`
- Modify: `backend/src/auth/auth.service.ts` (`toPublicUser`), `backend/package.json`
- Test: `backend/src/auth/guards/admin.guard.spec.ts`, `backend/src/scripts/set-admin.spec.ts`, `backend/src/auth/auth.service.spec.ts`

**Interfaces:**
- Produces: `class AdminGuard implements CanActivate`, toujours après `JwtAuthGuard` ; `isAdmin: boolean` dans la réponse de `GET /auth/me` et des connexions ; `export async function main(): Promise<void>` du script.

- [x] **Step 1: Écrire les tests.**
  - Garde, montée par `monterControleurs` sur un contrôleur d'essai, `prisma.user.findUnique` simulé : sans session 401 ; `isAdmin: false` 403 ; compte supprimé (`null`) 403 ; `isAdmin: true` 200 ; puis le même jeton répond 403 dès que la base rend `false`.
  - Session : `toPublicUser` rend `isAdmin`, vrai et faux.
  - Profil : `PATCH /users/me` avec `{ isAdmin: true }` répond 400, et `prisma.user.update` n'est pas appelé.
  - Script, avec `lancerScript` :

```ts
expect((await lancerScript(main, ['nota2k'])).sortie).toContain('nota2k peut administrer Tambouille');
expect((await lancerScript(main, ['nota2k', '--revoke'])).sortie).toContain('nota2k ne peut plus administrer Tambouille');
expect(await lancerScript(main, ['inconnu'])).toMatchObject({ code: 1 });
expect(await lancerScript(main, [])).toMatchObject({ code: 2, erreurs: 'Usage : set-admin <compte> [--revoke]' });
```

- [x] **Step 2: Les voir échouer.** `npm test -- admin set-admin auth.service`
- [x] **Step 3: Implémenter.** La garde lit `prisma.user.findUnique({ where: { id }, select: { isAdmin: true } })` à chaque appel et lève `ForbiddenException`. Le script trouve le compte par `findAccount`. Ajouter au `package.json` : `"admin:set": "npm run build && node dist/src/scripts/set-admin.js"`.
- [x] **Step 4: Les voir passer.** Même commande.
- [x] **Step 5: Commit** `feat(auth): réserver des routes aux comptes administrateurs`

---

### Task 3: L'API des fournées

**Files:**
- Create: `backend/src/common/paris-day.ts` (y déplacer `parisDay` de `menu.service.ts`), `backend/src/fournees/fournee-rules.ts`, `fournees.service.ts`, `fournees.controller.ts`, `admin-fournees.controller.ts`, `fournees.module.ts`, `dto/save-fournee.dto.ts`
- Modify: `backend/src/app.module.ts`, `backend/src/mixes/menu.service.ts`
- Test: `backend/src/fournees/fournee-rules.spec.ts`, `fournees.http.spec.ts`, `backend/test/fournees.e2e-spec.ts`

**Interfaces:**
- Consumes: `AdminGuard` ; `buildMixInclude`, `toMixResponse` de `mixes.service.ts`.
- Produces:

```ts
export const MIXES_BY_LAYOUT = { large: 4, tall: 5 } as const;
/** Une ligne « champ : phrase » par règle non tenue, vide si tout est en ordre. */
export function publicationIssues(f: FourneeContent): string[];

interface FourneeContent {
  number: number; layout: 'large' | 'tall'; title: string; period: string; color: string;
  inverted: boolean; curator: string; intro: string;
  startsOn: string | null; endsOn: string | null; mixIds: string[];
}
// Réponse d'administration : FourneeContent sans mixIds, plus
//   { id: string; status: 'draft' | 'published' | 'paused'; mixes: MixResponse[] }
// Réponse publique de GET /fournees/current :
//   { fournee: null | { number, layout, title, period, color, inverted, curator, intro, mixes } }

class FourneesService {
  current(currentUserId?: string, now?: Date): Promise<{ fournee: PublicFournee | null }>;
  list(): Promise<{ items: AdminFournee[] }>;
  findOne(id: string): Promise<AdminFournee>;
  create(dto: CreateFourneeDto): Promise<AdminFournee>;
  update(id: string, dto: UpdateFourneeDto): Promise<AdminFournee>;
  publish(id: string): Promise<AdminFournee>;
  pause(id: string): Promise<AdminFournee>;
  remove(id: string): Promise<void>;
}
```

- [x] **Step 1: Tester les règles** (`fournee-rules.spec.ts`). Une fournée `large` complète rend `[]`. Chaque défaut rend exactement :

| Défaut | Ligne |
|---|---|
| trois mix en `large` | `mixIds : il faut quatre mix pour ce gabarit` |
| quatre mix en `tall` | `mixIds : il faut cinq mix pour ce gabarit` |
| `title`, `period`, `curator` ou `intro` fait d'espaces | `<champ> : à remplir` |
| `startsOn` ou `endsOn` nul | `<champ> : à remplir` |
| fin avant le début | `endsOn : la fin tombe avant le début` |

- [x] **Step 2: Tester les routes** (`fournees.http.spec.ts`, vrai service, Prisma simulé).
  - Chaque route `/admin/fournees` : 401 sans session, 403 sans le droit.
  - `POST` : `{ number: 21 }` suffit ; `{}`, `color: 'rouge'`, `startsOn: '2027-02-31'`, un `mixIds` en double ou un champ inconnu répondent 400.
  - `PATCH` d'un brouillon incomplet : 200. Le même sur une fournée `published` ou `paused` : 400 avec les lignes de `publicationIssues`.
  - `PATCH` du numéro d'une fournée qui n'est plus un brouillon : 400, `number : figé depuis la première publication`.
  - Erreur Prisma `P2002` : 409, `number : ce numéro est déjà pris`.
  - Un `mixIds` absent de la base : 400, `mixIds : un des mix n'existe plus`.
  - `POST …/publish` d'une fournée incomplète : 400. `POST …/pause` n'applique aucune règle ; sur un brouillon, 409.
  - `DELETE` : 204 pour un brouillon, 409 sinon. Identifiant inconnu : 404 partout.
- [x] **Step 3: Compléter l'e2e**, sur la vraie base :
  - une fournée du 4 au 31 janvier est absente à `2027-01-03T22:59:00Z`, présente à `2027-01-03T23:00:00Z` et à `2027-01-31T22:59:00Z`, absente à `2027-01-31T23:00:00Z` ;
  - deux fournées couvrent le jour : celle au `startsOn` le plus récent sort ; à égalité, le plus grand numéro ;
  - brouillon et fournée en veille ne sortent jamais ;
  - la gagnante réduite à deux mix rend `{ fournee: null }`, sans céder la place ;
  - réordonner les mix par `update` rend le nouvel ordre ; un refus laisse l'ancien intact.
- [x] **Step 4: Les voir échouer.** `npm test -- fournee` et `npm run test:e2e -- fournees`
- [x] **Step 5: Implémenter.** DTO par `z.strictObject` : `number` de 1 à 9999, `title` 80 caractères, `period` 60, `curator` 50, `intro` 600, `mixIds` dix au plus et sans double. `UpdateFourneeDto` rend tout facultatif : un champ omis ne change pas. `update` remplace les mix par `deleteMany` puis `createMany`, dans une transaction. `list` trie par `number` décroissant. `GET /fournees/current` emploie `OptionalJwtAuthGuard`.
- [x] **Step 6: Les voir passer**, avec `npm test -- menu` pour le déplacement de `parisDay`.
- [x] **Step 7: Commit** `feat(fournées): composer et publier une fournée par l'API`

---

### Task 4: Le flux RSS lit la base

**Files:**
- Modify: `backend/src/feeds/feeds.service.ts` (`fournee`, retirer `findFournee` et `cleDeRef`), `backend/.env.example` (retirer `FOURNEES_DIR`)
- Delete: `backend/src/feeds/fournees.reader.ts`, `fournees.reader.spec.ts`
- Test: `backend/src/feeds/feeds.controller.spec.ts` (bloc « flux de fournée »)

**Interfaces:**
- Consumes: modèle `Fournee` (tâche 1). La signature `fournee(numero: number, context: FeedContext): Promise<FeedChannel>` ne change pas.

- [x] **Step 1: Réécrire le bloc** avec `prisma.fournee.findFirst` simulé : ordre des mix gardé, titre avec `n°1`, intro dans la description ; une fournée terminée et une en veille répondent 200 ; un numéro inconnu répond 404 ; la requête porte `where: { number: 1, status: { not: 'draft' } }`. Retirer les cas propres aux fichiers : compte en double, casse, fichier illisible.
- [x] **Step 2: Le voir échouer.** `npm test -- feeds`
- [x] **Step 3: Implémenter** en une requête, mix par `position` croissante avec `FEED_MIX_SELECT`, puis supprimer l'analyseur.
- [x] **Step 4: Le voir passer.** `npm test -- feeds && npm run build`
- [x] **Step 5: Commit** `feat(flux): lire les fournées en base`

---

### Task 5: L'accueil lit l'API, sans sauter

**Files:**
- Create: `frontend/src/utils/fournee.ts`
- Modify: `frontend/src/composables/useFournee.ts`, `frontend/src/views/DiscoverView.vue`, `frontend/src/types/index.ts`, `frontend/src/components/FourneeBanner.vue`, `FourneeLarge.vue`, `FourneeTall.vue`, `frontend/.prettierignore`
- Delete: `frontend/src/content/fournees/`, `frontend/src/content/fournees.ts`, `frontend/src/content/__tests__/fournees.spec.ts`, `fournees-files.spec.ts`
- Test: `frontend/src/composables/__tests__/useFournee.spec.ts`, `frontend/src/views/__tests__/DiscoverView.spec.ts`, `frontend/src/components/__tests__/fournee.spec.ts`

**Interfaces:**
- Produces:

```ts
// utils/fournee.ts
export type FourneeLayout = 'large' | 'tall'
export const MIXES_BY_LAYOUT: Record<FourneeLayout, number> // { large: 4, tall: 5 }
// useFournee.ts
export const FOURNEE_TIMEOUT_MS = 1500
export function useFournee(): { fournee: Ref<Fournee | null>; ready: Ref<boolean> }
// FourneeBanner, FourneeLarge, FourneeTall : props { fournee: Fournee; preview?: boolean }
```

- [x] **Step 1: Écrire les tests.**
  - `useFournee` : `ready` faux puis vrai à la réponse ; vrai avec `fournee` nulle sur `{ fournee: null }` et sur une panne ; vrai à 1500 ms sans réponse, et une réponse arrivée ensuite laisse `fournee` nulle.
  - Accueil, `GET /fournees/current` retenu par `deferred()` : ni `h1`, ni squelette, et `[data-test="attente"]` porte la classe `min-h-screen`. À la réponse, bandeau et `h1` arrivent ensemble.
  - Accueil ouvert sur `/?q=dub` : les résultats s'affichent pendant que la fournée attend, sans bandeau.
  - `GET /mixes/menu` est appelé sans attendre la fournée.
  - Bandeau `tall` de trois mix : aucun emplacement vide. Avec `preview`, deux emplacements vides.
- [x] **Step 2: Les voir échouer.** `npm test -- useFournee DiscoverView fournee`
- [x] **Step 3: Implémenter.** La requête part dans `useFournee`, sans attendre le montage ; le délai est annulé au démontage. `DiscoverView` affiche la page si `isSearching || ready`, sinon `<div data-test="attente" class="min-h-screen" />`. Les emplacements vides n'existent plus qu'avec `preview`. Réécrire les commentaires qui décrivent les fichiers.
- [x] **Step 4: Les voir passer**, puis `npm test && npm run type-check`. `grep -rn "content/fournees" src` ne rend rien.
- [x] **Step 5: Commit** `feat(frontend): demander la fournée du jour à l'API`

---

### Task 6: La section « Fournées » des réglages

**Files:**
- Create: `frontend/src/components/SettingsFournees.vue`, `frontend/src/views/FourneeEditView.vue` (ébauche, remplacée en tâche 7)
- Modify: `frontend/src/router/routes.ts`, `frontend/src/router/index.ts`, `frontend/src/views/SettingsView.vue`, `frontend/src/types/index.ts`, `frontend/src/utils/fournee.ts`, `frontend/src/__tests__/harness.ts`
- Test: `frontend/src/router/__tests__/guards.spec.ts`, `frontend/src/views/__tests__/SettingsView.spec.ts`, `frontend/src/utils/__tests__/fournee.spec.ts`

**Interfaces:**
- Consumes: `GET /admin/fournees` (tâche 3).
- Produces:

```ts
// types : AuthUser.isAdmin: boolean
export type FourneeStatus = 'draft' | 'published' | 'paused'
export interface AdminFournee extends Fournee {
  id: string; status: FourneeStatus; startsOn: string | null; endsOn: string | null
}
// utils/fournee.ts
export function parisToday(now?: Date): string // AAAA-MM-JJ
export function statusLabel(f: Pick<AdminFournee, 'status' | 'startsOn' | 'endsOn'>, today: string): string
// harness.ts : anAccount() porte isAdmin: false ; aFournee(over?: Partial<AdminFournee>): AdminFournee
```

  Routes : `fournee-new` (`/settings/fournees/nouvelle`) puis `fournee-edit` (`/settings/fournees/:id`), `meta: { requiresAuth: true, requiresAdmin: true }`. `/settings/fournees` redirige vers `/settings#fournees`, l'ancre de la section.

- [x] **Step 1: Écrire les tests.**
  - Gardes : sans session, `login` ; compte ordinaire, `not-found` ; administrateur, la page. Compte mémorisé sans droit alors que `GET /auth/me` rend `isAdmin: true` : la page s'ouvre.
  - Réglages d'un compte ordinaire : pas de section « Fournées », et aucun appel à `/admin/fournees`. Administrateur : la section est là, juste après le profil. Droit perdu en cours de visite (`auth.user.isAdmin` devient faux) : elle disparaît.
  - `statusLabel` : `Brouillon`, `En veille`, `Publiée · programmée`, `Publiée · en ligne` (le dernier jour compris), `Publiée · terminée`.
  - Liste : numéro, titre (`Sans titre` s'il est vide), dates (`Sans dates`), état, lien vers l'édition, bouton « Nouvelle fournée ». Liste vide : « Aucune fournée pour l'instant. » Réponse 403 : la section disparaît. Panne : message et bouton « Réessayer ».
- [x] **Step 2: Les voir échouer.** `npm test -- guards SettingsView utils/__tests__/fournee`
- [x] **Step 3: Implémenter.** La garde relit le compte par `fetchCurrentUser()` avant de refuser. Présentation : la liste de la maquette, avec les classes `tb-*` existantes. La section est un composant chargé à la demande, pour un administrateur seulement. `robots.txt` écarte déjà tout `/settings`.
- [x] **Step 4: Les voir passer.** Même commande.
- [x] **Step 5: Commit** `feat(fournées): lister les fournées dans les réglages des administrateurs`

---

### Task 7: L'éditeur

**Files:**
- Create: `frontend/src/components/FourneeMixPicker.vue`, `frontend/src/components/FourneePreview.vue`
- Modify: `frontend/src/views/FourneeEditView.vue` (l'ébauche de la tâche 6), `frontend/src/utils/fournee.ts`, `frontend/src/utils/apiError.ts`
- Test: `frontend/src/views/__tests__/FourneeEditView.spec.ts`, `frontend/src/utils/__tests__/fournee.spec.ts`, `frontend/src/utils/__tests__/apiError.spec.ts`

**Interfaces:**
- Consumes: routes d'administration (tâche 3), `FourneeBanner` avec `preview` (tâche 5), `AdminFournee`, `statusLabel`, `parisToday` (tâche 6).
- Produces:

```ts
export type FourneeDraft = Omit<AdminFournee, 'id' | 'status'>
export type FourneeField = 'number' | 'title' | 'period' | 'color' | 'curator' | 'intro' | 'startsOn' | 'endsOn' | 'mixIds'
export function publicationErrors(d: FourneeDraft): Partial<Record<FourneeField, string>>
export function overlapping(d: FourneeDraft, selfId: string | null, all: AdminFournee[]): AdminFournee[] // publiées seulement
// apiError.ts : lit les lignes « champ : phrase »
export function apiFieldErrors(error: unknown): Record<string, string>
// FourneeMixPicker : v-model Mix[], props { expected: number; error?: string }
// FourneePreview : props { draft: FourneeDraft }
```

- [x] **Step 1: Tester les fonctions.** `publicationErrors` : mêmes règles et mêmes phrases que le tableau de la tâche 3, et `color : exemple : #2D5FA8` pour une couleur invalide. `overlapping` : bornes comprises, sans elle-même ni les brouillons. `apiFieldErrors` : un tableau, un texte seul, une panne sans corps.
- [x] **Step 2: Tester l'écran.**
  - Nouvelle : numéro proposé, le plus grand plus un ; « Choisie par » vaut le nom affiché du compte ; rien n'est créé avant « Enregistrer », qui envoie `POST` puis ouvre `/settings/fournees/<id>`.
  - Changer titre, couleur ou ordre change l'aperçu sans aucun appel d'écriture.
  - Mix : la recherche appelle `GET /mixes` avec `q` ; un mix déjà choisi n'est plus proposé ; monter, descendre, retirer ; « 3 mix sur 5 » ; passer de `tall` à `large` garde cinq mix et affiche « 5 mix sur 4 ».
  - « Publier » un brouillon incomplet : erreurs sous les champs, aucun appel. Complet : `PATCH` puis `POST …/publish`, dans cet ordre. Avec un début à venir, le bouton dit « Programmer ».
  - Publiée : numéro désactivé, « Mettre en veille », pas de « Supprimer ». En veille : « Republier ».
  - Dates communes avec la n°20 : l'avertissement nomme les deux fournées et celle qui s'affichera. Il n'empêche rien.
  - Double clic sur « Enregistrer » d'une nouvelle fournée : un seul `POST`.
  - Réponse 409 : message sous le numéro. Réponse 401 ou panne : message, et la saisie reste intacte.
  - Fournée en ligne à trois mix sur quatre : l'écran signale le mix manquant.
  - Quitter après une saisie appelle `confirm` ; refuser garde la page ; après enregistrement, pas de question. « Supprimer » demande aussi confirmation.
- [x] **Step 3: Les voir échouer.** `npm test -- FourneeEditView fournee apiError`
- [x] **Step 4: Implémenter** selon la maquette : formulaire à gauche, aperçu collant à droite, « Voir en grand », actions en haut, retour par « ← Réglages » vers `/settings#fournees`. Appeler `forgetFournee()` après chaque écriture réussie, pour que l'accueil suive aussitôt. L'aperçu rend le bandeau dans un bloc `inert` de 1280 px réduit par `transform: scale()` à la largeur de la colonne ; sous `lg`, il suit le formulaire à sa largeur naturelle. Textes d'attente : « Titre de la fournée », « Période », « Le texte d'intention. » Sortie gardée par `onBeforeRouteLeave` et `beforeunload`.
- [x] **Step 5: Les voir passer**, puis `npm run type-check`.
- [x] **Step 6: Essayer dans le navigateur**, à 1400, 1024 et 375 px, avec l'API locale : créer, programmer, mettre en veille, republier, supprimer un brouillon. Attendu : aucun débordement horizontal, aperçu identique au bandeau de l'accueil.
- [x] **Step 7: Commit** `feat(fournées): composer une fournée avec son aperçu`

---

### Task 8: La livraison

**Files:**
- Modify: `deploy/version.sh`, `deploy/version.test.sh`, `deploy/plesk-deploy.sh`, `deploy/plesk-deploy.test.sh`, `.github/workflows/ci.yml`, `.github/release-please-config.json`

**Interfaces:**
- Produces: `version.sh contenu <dossier>`, qui écrit un chemin d'archive par ligne. Il ajoute `frontend/src/content/fournees` seulement si `<dossier>` le contient.

- [x] **Step 1: Écrire les cas qui échouent.**
  - `version.test.sh` : `contenu` d'une version avec le dossier le cite, sans le dossier ne le cite pas ; `assembler` d'une ancienne version garde **ses** fournées alors que `main` n'en a plus ; une poussée sans étiquette fait échouer `a-deployer`. Retirer les cas « fournée » et « première fournée ».
  - `plesk-deploy.test.sh` : une archive sans dossier de fournées se déploie.
- [x] **Step 2: Les voir échouer.** `bash deploy/version.test.sh; bash deploy/plesk-deploy.test.sh`
- [x] **Step 3: Implémenter.**
  - `version.sh` : retirer `FOURNEES`, la sortie `fournees`, la lecture de `version.txt` et `VERIFIE` ; `assembler` se réduit au `git worktree add`.
  - `plesk-deploy.sh` : ne plus exiger ni copier les fournées.
  - `ci.yml` : retirer la sortie `fournees`, sa condition dans `deploy` et `vitest run src/content` ; l'archive prend la liste de `version.sh contenu`, lu depuis la copie de `main` ; mettre à jour les commentaires. Garder `version.txt`, que la dernière étape relit.
  - `release-please-config.json` : retirer `exclude-paths`.
- [x] **Step 4: Les voir passer.** Mêmes commandes.
- [x] **Step 5: Commit** `feat(deploy): ne plus livrer les fournées à part`

---

### Task 9: Décisions et documentation

**Files:**
- Create: `docs/adr/local/ADR-0003-livraison-par-version-seule.md`
- Modify: `docs/glossary.md`, `README.md`, `backend/README.md`, `docs/architecture/arc42/04-solution-strategy.md`, `05-building-block-view.md`, `07-deployment-view.md`, `10-quality-requirements.md`, `openspec/config.yaml`

- [x] **Step 1: Écrire l'ADR-0003** au format de l'ADR-0002, qu'elle remplace (`supersedes: [local/ADR-0002]`), avec `status: proposed`. Décision : la production est une version, et rien d'autre ; une fournée se publie en base. Mêmes `traits`. L'acceptation revient aux mainteneurs.
- [x] **Step 2: Laisser l'ADR-0001 telle quelle.** Une décision acceptée ne se réécrit pas. L'ADR-0003 relève la phrase périmée, sur la relecture des fournées par `vitest`, et dit que zod les valide.
- [x] **Step 3: Mettre la documentation à jour.** Glossaire : `fournée`, « une sélection éditoriale numérotée, à dates choisies » ; ajouter `administrator | administrateur`. README du backend : retirer `FOURNEES_DIR` des réglages à faire, ajouter la commande ci-dessous, avec `--revoke` pour retirer le droit. Préciser que `FOURNEES_DIR` reste dans le `.env` du serveur tant qu'un retour à la v0.6.0 ou avant est possible : l'ancien flux RSS la lit.

```
sudo -u tambouille /opt/plesk/node/22/bin/node dist/src/scripts/set-admin.js <compte>
```

- [ ] **Step 4: Vérifier.** À la racine : `npm ci`, `npm run conventions`, `npm run lint:docs`, `npx --no-install openspec validate editer-les-fournees --strict`. Il faut `mise` et `vale`, absents du poste au 1er janvier 2027 : sans eux, le dire dans la proposition de fusion. `grep -rn "FOURNEES_DIR\|content/fournees"` ne doit plus rendre que `deploy/`, `docs/superpowers/` et `openspec/`.
- [x] **Step 5: Commit** `docs(conventions): décrire les fournées en base`

---

### Task 10: Contrôle d'ensemble

- [x] **Step 1: Tout vérifier.** Dans chaque paquet : `npm run format:check`, `npm run lint:check`, `npm run test:cov`, `npm run build`. Dans `backend/` : `npm run test:e2e`. À la racine : les deux tests de `deploy/`. Attendu : tout passe, 90 % de lignes au moins.
- [x] **Step 2: Mesurer l'accueil** sur les builds servis par `vite preview`, pour `origin/main` et la branche, avec et sans fournée. Relever `layout-shift` et `largest-contentful-paint` par `PerformanceObserver`, à 1400 et 375 px, médiane de cinq chargements à froid. Attendu : décalage sous 0,1 et retard de 200 ms au plus. Au-delà, s'arrêter et le dire avant de continuer.
- [x] **Step 3: Essayer le retour arrière** sans toucher au serveur : `version.sh assembler v0.6.0 <dossier>`, puis son `plesk-deploy.sh` sur l'archive de `contenu`, dans le banc de `plesk-deploy.test.sh`. Attendu : code de sortie 0.
- [x] **Step 4: Cocher `tasks.md`**, puis proposer la fusion.

## Après la fusion, avec un déploiement

- [ ] Confirmer qu'une sauvegarde de la base existe, **avant** de publier la version.
- [ ] Publier la version, donner le droit au compte choisi, puis vérifier les flux 18, 19 et 20.
- [ ] Publier une première fournée depuis un téléphone.
