-- Les imports passent désormais l'audio d'un flux en https. Les mix déjà là
-- suivent, pour rester reconnus quand leur source est relue.
UPDATE "mixes"
SET "sourceRef" = 'https' || substr("sourceRef", 5)
WHERE "sourceType" = 'remote' AND "sourceRef" ILIKE 'http://%';
