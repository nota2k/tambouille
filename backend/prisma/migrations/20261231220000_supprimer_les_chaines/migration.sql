-- Supprime l'ancien modèle des chaînes, copié dans les playlists par
-- `20261231210000_playlists_absorbent_les_chaines`.
--
-- SANS RETOUR : le code d'avant la fusion ne peut plus être redéployé. La
-- comparaison des deux modèles n'a signalé aucun écart en production le
-- 31 décembre 2026.
--
-- Une playlist sans slug fait échouer le NOT NULL, et la migration est refusée
-- en bloc.
-- DropForeignKey
ALTER TABLE "channel_follows" DROP CONSTRAINT "channel_follows_channelId_fkey";

-- DropForeignKey
ALTER TABLE "channel_follows" DROP CONSTRAINT "channel_follows_userId_fkey";

-- DropForeignKey
ALTER TABLE "channel_source_items" DROP CONSTRAINT "channel_source_items_channelSourceId_fkey";

-- DropForeignKey
ALTER TABLE "channel_sources" DROP CONSTRAINT "channel_sources_channelId_fkey";

-- DropForeignKey
ALTER TABLE "channels" DROP CONSTRAINT "channels_userId_fkey";

-- DropForeignKey
ALTER TABLE "mixes" DROP CONSTRAINT "mixes_channelId_fkey";

-- DropIndex
DROP INDEX "mixes_channelId_publishedAt_idx";

-- AlterTable
ALTER TABLE "mixes" DROP COLUMN "channelId";

-- AlterTable
ALTER TABLE "playlists" ALTER COLUMN "slug" SET NOT NULL;

-- DropTable
DROP TABLE "channel_follows";

-- DropTable
DROP TABLE "channel_source_items";

-- DropTable
DROP TABLE "channel_sources";

-- DropTable
DROP TABLE "channels";

