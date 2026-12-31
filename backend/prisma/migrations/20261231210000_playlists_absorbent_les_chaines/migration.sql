-- Les playlists absorbent les chaînes. Migration additive : l'ancien code, qui
-- tourne un instant sur ce schéma, garde ses tables et reçoit les défauts.
-- Une version suivante supprimera `channels`, ses voisines et `mixes.channelId`.
-- AlterTable
ALTER TABLE "playlist_items" ADD COLUMN     "byOwner" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "playlists" ADD COLUMN     "coverUrl" TEXT,
ADD COLUMN     "order" TEXT NOT NULL DEFAULT 'manual',
ADD COLUMN     "slug" TEXT;

-- CreateTable
CREATE TABLE "playlist_follows" (
    "userId" TEXT NOT NULL,
    "playlistId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "playlist_follows_pkey" PRIMARY KEY ("userId","playlistId")
);

-- CreateTable
CREATE TABLE "playlist_sources" (
    "id" TEXT NOT NULL,
    "playlistId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "linkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,

    CONSTRAINT "playlist_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "playlist_source_items" (
    "id" TEXT NOT NULL,
    "playlistSourceId" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "playlist_source_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "playlist_follows_playlistId_idx" ON "playlist_follows"("playlistId");

-- CreateIndex
CREATE UNIQUE INDEX "playlist_sources_playlistId_key" ON "playlist_sources"("playlistId");

-- CreateIndex
CREATE INDEX "playlist_sources_fetchedAt_idx" ON "playlist_sources"("fetchedAt");

-- CreateIndex
CREATE UNIQUE INDEX "playlist_source_items_playlistSourceId_ref_key" ON "playlist_source_items"("playlistSourceId", "ref");

-- CreateIndex
CREATE INDEX "playlist_items_playlistId_addedAt_idx" ON "playlist_items"("playlistId", "addedAt");

-- CreateIndex
CREATE INDEX "playlist_items_mixId_idx" ON "playlist_items"("mixId");

-- CreateIndex
CREATE UNIQUE INDEX "playlists_userId_slug_key" ON "playlists"("userId", "slug");

-- AddForeignKey
ALTER TABLE "playlist_follows" ADD CONSTRAINT "playlist_follows_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "playlist_follows" ADD CONSTRAINT "playlist_follows_playlistId_fkey" FOREIGN KEY ("playlistId") REFERENCES "playlists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "playlist_sources" ADD CONSTRAINT "playlist_sources_playlistId_fkey" FOREIGN KEY ("playlistId") REFERENCES "playlists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "playlist_source_items" ADD CONSTRAINT "playlist_source_items_playlistSourceId_fkey" FOREIGN KEY ("playlistSourceId") REFERENCES "playlist_sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Les lignes déjà là : le mix et la playlist sont-ils au même compte ?
UPDATE "playlist_items" i SET "byOwner" = true
FROM "playlists" p, "mixes" m
WHERE p."id" = i."playlistId" AND m."id" = i."mixId" AND p."userId" = m."userId";

-- La copie garde les identifiants : le flux d'une chaîne garde son adresse.
-- Le slug des playlists déjà là reste nul, il se calcule en TypeScript
-- (`npm run backfill:playlist-slugs`).
INSERT INTO "playlists" ("id", "title", "slug", "description", "coverUrl", "order", "createdAt", "updatedAt", "userId")
SELECT "id", "title", "slug", "description", "coverUrl", 'date', "createdAt", "updatedAt", "userId"
FROM "channels";

-- Ajoutés le jour de leur dépôt : rien ne remonte chez les abonnés à la bascule.
INSERT INTO "playlist_items" ("id", "position", "addedAt", "byOwner", "playlistId", "mixId")
SELECT gen_random_uuid()::text,
       row_number() OVER (PARTITION BY "channelId" ORDER BY "publishedAt" DESC, "id" DESC) - 1,
       "createdAt", true, "channelId", "id"
FROM "mixes" WHERE "channelId" IS NOT NULL;

INSERT INTO "playlist_follows" ("userId", "playlistId", "createdAt")
SELECT "userId", "channelId", "createdAt" FROM "channel_follows";

INSERT INTO "playlist_sources" ("id", "playlistId", "url", "label", "linkedAt", "fetchedAt", "lastError")
SELECT "id", "channelId", "url", "label", "linkedAt", "fetchedAt", "lastError" FROM "channel_sources";

INSERT INTO "playlist_source_items" ("id", "playlistSourceId", "ref", "status", "attempts", "updatedAt")
SELECT "id", "channelSourceId", "ref", "status", "attempts", "updatedAt" FROM "channel_source_items";
