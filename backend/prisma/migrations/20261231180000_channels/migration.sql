-- Les chaînes : une émission suivie, dans un compte, éventuellement reliée à une
-- source. Migration additive : l'ancien code, qui tourne un instant sur ce
-- schéma pendant un déploiement, ignore les tables et reçoit les défauts.
-- AlterTable
ALTER TABLE "mixes" ADD COLUMN     "channelId" TEXT,
ADD COLUMN     "importedAutomatically" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Les mix déjà là sont « parus » le jour de leur dépôt.
UPDATE "mixes" SET "publishedAt" = "createdAt";

-- CreateTable
CREATE TABLE "channels" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "coverUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "channels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "channel_follows" (
    "userId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "channel_follows_pkey" PRIMARY KEY ("userId","channelId")
);

-- CreateTable
CREATE TABLE "channel_sources" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "linkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,

    CONSTRAINT "channel_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "channel_source_items" (
    "id" TEXT NOT NULL,
    "channelSourceId" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "channel_source_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "channels_userId_slug_key" ON "channels"("userId", "slug");

-- CreateIndex
CREATE INDEX "channel_follows_channelId_idx" ON "channel_follows"("channelId");

-- CreateIndex
CREATE UNIQUE INDEX "channel_sources_channelId_key" ON "channel_sources"("channelId");

-- CreateIndex
CREATE INDEX "channel_sources_fetchedAt_idx" ON "channel_sources"("fetchedAt");

-- CreateIndex
CREATE UNIQUE INDEX "channel_source_items_channelSourceId_ref_key" ON "channel_source_items"("channelSourceId", "ref");

-- CreateIndex
CREATE INDEX "mixes_channelId_publishedAt_idx" ON "mixes"("channelId", "publishedAt");

-- AddForeignKey
ALTER TABLE "mixes" ADD CONSTRAINT "mixes_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "channels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channels" ADD CONSTRAINT "channels_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_follows" ADD CONSTRAINT "channel_follows_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_follows" ADD CONSTRAINT "channel_follows_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_sources" ADD CONSTRAINT "channel_sources_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "channel_source_items" ADD CONSTRAINT "channel_source_items_channelSourceId_fkey" FOREIGN KEY ("channelSourceId") REFERENCES "channel_sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;
