import { describe, expect, it } from 'vitest';
import { audioOffset, mp3DurationSec, mp3SteadyBitrate } from './mp3-duration';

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

describe('audioOffset', () => {
  it('lit la taille de l’étiquette dans ses dix premiers octets', () => {
    const id3 = Buffer.from([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 2, 44]);
    expect(audioOffset(id3)).toBe(310);
    expect(audioOffset(trame(1))).toBe(0);
  });
});

/** Des trames MPEG 1 couche III à 44,1 kHz, qui se suivent à ce débit. */
function suite(kbps: 128 | 320, count = 6): Buffer {
  const length = Math.floor((144_000 * kbps) / 44_100);
  const one = Buffer.alloc(length);
  one.set([0xff, 0xfb, kbps === 128 ? 0x90 : 0xe0, 0x00]);
  return Buffer.concat(Array.from({ length: count }, () => one));
}

describe('mp3SteadyBitrate', () => {
  it('rend le débit commun à tous les extraits, même coupés en pleine trame', () => {
    const coupe = suite(128, 8).subarray(100);
    expect(mp3SteadyBitrate([suite(128), coupe])).toBe(128_000);
  });

  it.each([
    [
      'le débit varie dans un extrait',
      [Buffer.concat([suite(128), suite(320)])],
    ],
    ['le débit varie d’un extrait à l’autre', [suite(128), suite(320)]],
    ['un extrait n’a pas de trames', [suite(128), Buffer.alloc(4096)]],
    ['trop peu de trames se suivent', [suite(128, 2)]],
    ['aucun extrait n’est donné', []],
  ])('ne rend rien quand %s', (_, extraits) => {
    expect(mp3SteadyBitrate(extraits)).toBeUndefined();
  });
});
