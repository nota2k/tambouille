import { UploadPartCommand } from '@aws-sdk/client-s3';
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createR2Client } from './r2-client';

const SILENCE_MS = 150;

describe('createR2Client', () => {
  let server: Server;

  afterEach(() => {
    server.closeAllConnections();
    server.close();
  });

  /** Un faux R2 sur cette machine, qui répond comme le dit `answer`. */
  async function uploadTo(answer: (attempt: number) => RequestListener) {
    let attempts = 0;
    server = createServer((req, res) => {
      attempts++;
      req.resume();
      answer(attempts)(req, res);
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    const client = createR2Client(
      { accountId: 'compte', accessKeyId: 'cle', secretAccessKey: 'secret' },
      { silenceMs: SILENCE_MS, endpoint: `http://127.0.0.1:${port}` },
    );
    const sent = client.send(
      new UploadPartCommand({
        Bucket: 'bucket',
        Key: 'audio/a.mp3',
        UploadId: 'envoi',
        PartNumber: 1,
        Body: Buffer.from('mp3'),
      }),
    );
    return { sent, attempts: () => attempts };
  }

  // Un import est resté figé 45 minutes sur une réponse jamais venue.
  it('retente quand R2 se tait', async () => {
    const { sent, attempts } = await uploadTo((attempt) => (_req, res) => {
      if (attempt > 1) res.setHeader('ETag', '"ok"').end();
    });
    await expect(sent).resolves.toMatchObject({ ETag: '"ok"' });
    expect(attempts()).toBe(2);
  });

  it('finit par échouer quand R2 ne répond jamais', async () => {
    const { sent, attempts } = await uploadTo(() => () => undefined);
    await expect(sent).rejects.toMatchObject({ name: 'TimeoutError' });
    expect(attempts()).toBe(3);
  });

  it('laisse finir une réponse lente qui avance', async () => {
    const { sent, attempts } = await uploadTo(() => (_req, res) => {
      res.setHeader('ETag', '"lent"').flushHeaders();
      let left = 4;
      const beat = setInterval(() => {
        if (left-- > 0) return void res.write(' ');
        clearInterval(beat);
        res.end();
      }, SILENCE_MS / 2);
    });
    await expect(sent).resolves.toMatchObject({ ETag: '"lent"' });
    expect(attempts()).toBe(1);
  });
});
