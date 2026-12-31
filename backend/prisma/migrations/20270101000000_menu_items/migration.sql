-- Le menu du jour de l'accueil : une ligne par mix servi. Table nouvelle et
-- indépendante : elle se défait par un DROP TABLE.
-- CreateTable
CREATE TABLE "menu_items" (
    "day" DATE NOT NULL,
    "position" INTEGER NOT NULL,
    "playsBefore" INTEGER NOT NULL,
    "mixId" TEXT NOT NULL,

    CONSTRAINT "menu_items_pkey" PRIMARY KEY ("day","position")
);

-- CreateIndex
CREATE UNIQUE INDEX "menu_items_mixId_day_key" ON "menu_items"("mixId", "day");

-- AddForeignKey
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_mixId_fkey" FOREIGN KEY ("mixId") REFERENCES "mixes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

