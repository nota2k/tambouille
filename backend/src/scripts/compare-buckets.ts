/**
 * Compare deux buckets R2, nom et taille de chaque fichier, sans rien écrire.
 *
 * Sert à changer de compte Cloudflare : l'ancien bucket ne se supprime que si
 * tout ce qu'il contient est dans le nouveau. Un fichier présent seulement dans
 * le nouveau n'est pas une erreur : il a été déposé depuis la bascule.
 *
 *     npm run compare:buckets
 *
 * Les huit variables sont exigées, et `.env` n'est pas lu : il désigne un seul
 * des deux buckets, et se tromper de côté donnerait un « tout y est » faux.
 */
import { ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';

const SIDES = ['SOURCE', 'TARGET'] as const;
const FIELDS = [
  'ACCOUNT_ID',
  'ACCESS_KEY_ID',
  'SECRET_ACCESS_KEY',
  'BUCKET_NAME',
] as const;
type Side = (typeof SIDES)[number];

const variable = (side: Side, field: (typeof FIELDS)[number]) =>
  `${side}_R2_${field}`;

const gio = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(2)} Gio`;

/** Tout le bucket, et pas les seuls répertoires que le serveur écrit. */
async function sizes(side: Side): Promise<Map<string, number>> {
  const read = (field: (typeof FIELDS)[number]) =>
    process.env[variable(side, field)] ?? '';
  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${read('ACCOUNT_ID')}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: read('ACCESS_KEY_ID'),
      secretAccessKey: read('SECRET_ACCESS_KEY'),
    },
  });

  const found = new Map<string, number>();
  let next: string | undefined;
  do {
    const page = await client.send(
      new ListObjectsV2Command({
        Bucket: read('BUCKET_NAME'),
        ContinuationToken: next,
      }),
    );
    for (const { Key, Size } of page.Contents ?? []) {
      if (Key) found.set(Key, Size ?? 0);
    }
    next = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (next);
  return found;
}

export async function main(): Promise<void> {
  const absent = SIDES.flatMap((side) =>
    FIELDS.map((field) => variable(side, field)),
  ).filter((name) => !process.env[name]);
  if (absent.length > 0) {
    console.error(`Variables absentes : ${absent.join(', ')}`);
    process.exitCode = 2;
    return;
  }

  try {
    const source = await sizes('SOURCE');
    const target = await sizes('TARGET');
    const describe = (side: Side, files: Map<string, number>) => {
      const total = [...files.values()].reduce((sum, size) => sum + size, 0);
      const bucket = process.env[variable(side, 'BUCKET_NAME')];
      console.log(`${bucket} : ${files.size} fichiers, ${gio(total)}`);
    };
    describe('SOURCE', source);
    describe('TARGET', target);

    // Une source vide est une mauvaise clé ou un mauvais nom, pas un succès.
    if (source.size === 0) {
      console.error('Le bucket de départ est vide : rien à comparer.');
      process.exitCode = 1;
      return;
    }

    let missing = 0;
    let different = 0;
    for (const [key, size] of source) {
      const copied = target.get(key);
      if (copied === undefined) {
        missing++;
        console.log(`  absent     ${key}`);
      } else if (copied !== size) {
        different++;
        console.log(`  différent  ${key}  ${size} octets, puis ${copied}`);
      }
    }
    const added = [...target.keys()].filter((key) => !source.has(key)).length;
    console.log(
      `\n${missing} absents, ${different} différents, ${added} seulement à l’arrivée`,
    );
    if (missing + different > 0) process.exitCode = 1;
    else console.log('Tout le bucket de départ est à l’arrivée.');
  } catch (error) {
    console.error(String(error));
    process.exitCode = 1;
  }
}

if (require.main === module) {
  void main();
}
