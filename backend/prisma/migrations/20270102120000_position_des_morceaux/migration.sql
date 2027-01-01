-- Le rang d'un morceau dans sa tracklist. Colonne nouvelle avec un défaut : la
-- version précédente l'ignore, et les morceaux déjà là gardent leur ordre actuel.
-- AlterTable
ALTER TABLE "tracklist_entries" ADD COLUMN     "position" INTEGER NOT NULL DEFAULT 0;
