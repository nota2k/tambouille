-- Le temps joué d'un mix, et le moment où il est devenu « écouté ». Colonnes
-- nouvelles : la version précédente les ignore, et les lancements déjà là
-- restent non écoutés.
-- AlterTable
ALTER TABLE "play_history" ADD COLUMN     "listenedAt" TIMESTAMP(3),
ADD COLUMN     "playedSec" INTEGER NOT NULL DEFAULT 0;
