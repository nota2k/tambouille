import { S3Client } from '@aws-sdk/client-s3';

interface R2Access {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
}

/**
 * Le client de R2, qui n'attend jamais sans fin.
 *
 * Par défaut, le SDK laisse une requête ouverte aussi longtemps que R2 se tait.
 * Ici, une minute de silence la coupe, et le SDK retente : trois essais en
 * tout. Un envoi lent mais qui avance n'est pas coupé.
 *
 * `silenceMs` et `endpoint` ne se changent que dans les tests.
 */
export function createR2Client(
  { accountId, accessKeyId, secretAccessKey }: R2Access,
  {
    silenceMs = 60_000,
    endpoint = `https://${accountId}.r2.cloudflarestorage.com`,
  } = {},
): S3Client {
  return new S3Client({
    region: 'auto',
    endpoint,
    credentials: { accessKeyId, secretAccessKey },
    requestHandler: { connectionTimeout: 10_000, socketTimeout: silenceMs },
  });
}
