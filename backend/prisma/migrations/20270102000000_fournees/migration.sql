-- Les fournées passent des fichiers markdown à la base. Deux tables et une
-- colonne nouvelles : la version précédente les ignore.
-- AlterTable
ALTER TABLE "users" ADD COLUMN     "isAdmin" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "fournees" (
    "id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "layout" TEXT NOT NULL DEFAULT 'large',
    "title" TEXT NOT NULL DEFAULT '',
    "period" TEXT NOT NULL DEFAULT '',
    "color" TEXT NOT NULL DEFAULT '#ff2d6f',
    "inverted" BOOLEAN NOT NULL DEFAULT false,
    "curator" TEXT NOT NULL DEFAULT '',
    "intro" TEXT NOT NULL DEFAULT '',
    "startsOn" DATE,
    "endsOn" DATE,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fournees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fournee_mixes" (
    "fourneeId" TEXT NOT NULL,
    "mixId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "fournee_mixes_pkey" PRIMARY KEY ("fourneeId","mixId")
);

-- CreateIndex
CREATE UNIQUE INDEX "fournees_number_key" ON "fournees"("number");

-- CreateIndex
CREATE INDEX "fournee_mixes_mixId_idx" ON "fournee_mixes"("mixId");

-- CreateIndex
CREATE UNIQUE INDEX "fournee_mixes_fourneeId_position_key" ON "fournee_mixes"("fourneeId", "position");

-- AddForeignKey
ALTER TABLE "fournee_mixes" ADD CONSTRAINT "fournee_mixes_fourneeId_fkey" FOREIGN KEY ("fourneeId") REFERENCES "fournees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fournee_mixes" ADD CONSTRAINT "fournee_mixes_mixId_fkey" FOREIGN KEY ("mixId") REFERENCES "mixes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Reprise des fournées 18, 19 et 20, jusqu'ici écrites en markdown. Les textes
-- sont ceux des fichiers, les retours à la ligne de l'intro remplacés par des
-- espaces, comme le site les affiche.
INSERT INTO "fournees" ("id", "number", "layout", "title", "period", "color", "inverted", "curator", "intro", "startsOn", "endsOn", "status", "updatedAt")
VALUES
('fournee-18', 18, 'tall', 'Nuit de quinze heures', 'Tout l''hiver', '#2D5FA8', false, 'pierrot',
 'Il fait noir à 16 h et ça nous va. Cinq mix pour la saison creuse : drone lent, deux heures de dub sous la pluie, et un set enregistré dans une cave à 3 h du matin sans public.',
 '2025-12-01', '2027-01-02', 'paused', CURRENT_TIMESTAMP),
('fournee-19', 19, 'tall', 'Danser tout droit', 'Tout l''hiver', '#1D2632', false, 'Nelly',
 'Il fait noir à 16 h et ça nous va. Cinq mix pour la saison creuse : drone lent, deux heures de dub sous la pluie, et un set enregistré dans une cave à 3 h du matin sans public.',
 '2025-12-01', '2027-01-02', 'paused', CURRENT_TIMESTAMP),
('fournee-20', 20, 'large', 'I want WANT !', 'Jusqu''au 12 décembre', '#ff37ff', false, 'nota2k',
 'On met à l''honneur cette émission qui met la patate avec une petite selection de mix',
 '2026-11-14', '2026-12-12', 'published', CURRENT_TIMESTAMP);

-- Un mix est retrouvé par compte et adresse, sans tenir compte de la casse du
-- compte ; introuvable, il est omis. Les mix que la 18 attribue à `djnelly` sont
-- aujourd'hui chez `nota2k`. Celui de `Lenta-po` n'est plus sur le site.
INSERT INTO "fournee_mixes" ("fourneeId", "mixId", "position")
SELECT r."fourneeId", m."id", r."position"
FROM (VALUES
  ('fournee-18', 'maladresse-ris-de-veau', 0),
  ('fournee-18', 'pronto-pyrolyse', 1),
  ('fournee-18', 'antimythes', 2),
  ('fournee-18', 'souvenir-des-sequelles', 3),
  ('fournee-19', 'tabouiedire', 0),
  ('fournee-19', 'tumeur-belge-dj-pute-acier-2015', 1),
  ('fournee-19', 'total-eclipse-of-the-fun-by-dj-holowestcaust', 2),
  ('fournee-19', 'souvenir-des-sequelles', 3),
  ('fournee-19', 'passages-pas-sages', 4),
  ('fournee-20', 'go-go-america-want-9', 0),
  ('fournee-20', 'want-12', 1),
  ('fournee-20', 'extatic-london-dancefloor-want-13', 2),
  ('fournee-20', 'welcome-to-our-new-galaxy-want-06', 3)
) AS r("fourneeId", "slug", "position")
JOIN "users" u ON lower(u."username") = 'nota2k'
JOIN "mixes" m ON m."userId" = u."id" AND m."slug" = r."slug"
ON CONFLICT DO NOTHING;
