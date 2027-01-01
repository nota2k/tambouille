import { describe, expect, it } from 'vitest';
import { mp3DurationSec } from './mp3-duration';

/** Une première trame MPEG 1 couche III, 44,1 kHz, stéréo. */
function trame(frames: number, name = 'Info', flags = 1): Buffer {
  const head = Buffer.alloc(64);
  head.set([0xff, 0xfb, 0x90, 0x00]);
  head.write(name, 36, 'latin1');
  head.writeUInt32BE(flags, 40);
  head.writeUInt32BE(frames, 44);
  return head;
}

describe('mp3DurationSec', () => {
  it.each(['Info', 'Xing'])('compte les trames de l’en-tête %s', (name) => {
    // 38,28 trames par seconde à 44,1 kHz.
    expect(mp3DurationSec(trame(137_813, name))).toBe(3600);
  });

  it('saute une étiquette ID3', () => {
    const id3 = Buffer.alloc(10 + 300);
    id3.write('ID3', 'latin1');
    id3.set([0, 0, 2, 44], 6); // 2 × 128 + 44 = 300
    expect(mp3DurationSec(Buffer.concat([id3, trame(137_813)]))).toBe(3600);
  });

  it.each([
    ['vide', Buffer.alloc(0)],
    ['qui n’est pas un mp3', Buffer.from('<html>une page</html>')],
    ['sans en-tête', trame(137_813, '????')],
    ['sans nombre de trames', trame(137_813, 'Info', 0)],
    ['coupé', trame(137_813).subarray(0, 40)],
  ])('ne devine rien d’un fichier %s', (_, head) => {
    expect(mp3DurationSec(head)).toBeUndefined();
  });
});
