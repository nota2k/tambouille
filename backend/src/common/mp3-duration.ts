/** Hz, par version MPEG (les deux bits de l'en-tête), puis par indice. */
const SAMPLE_RATES: Record<number, number[]> = {
  3: [44100, 48000, 32000], // MPEG 1
  2: [22050, 24000, 16000], // MPEG 2
  0: [11025, 12000, 8000], // MPEG 2.5
};

/** Où commence le son, après l'étiquette ID3v2 s'il y en a une. */
export function audioOffset(head: Buffer): number {
  if (head.length < 10 || head.toString('latin1', 0, 3) !== 'ID3') return 0;
  // Quatre octets de sept bits utiles.
  return 10 + ((head[6] << 21) | (head[7] << 14) | (head[8] << 7) | head[9]);
}

/**
 * La durée d'un mp3 d'après ses premiers octets, sans lire le reste.
 *
 * La première trame porte d'ordinaire un en-tête « Xing » ou « Info », qui
 * compte les trames du fichier. Sans lui, la durée reste inconnue plutôt que
 * devinée sur le débit.
 */
export function mp3DurationSec(head: Buffer): number | undefined {
  const start = audioOffset(head);
  if (head.length < start + 4) return undefined;
  // Onze bits de synchronisation, puis la couche III.
  const sync = head.readUInt16BE(start);
  if ((sync & 0xffe0) !== 0xffe0 || ((sync >> 1) & 3) !== 1) return undefined;

  const version = (sync >> 3) & 3;
  const sampleRate = SAMPLE_RATES[version]?.[(head[start + 2] >> 2) & 3];
  if (!sampleRate) return undefined;

  const mono = head[start + 3] >> 6 === 3;
  const sideInfo = version === 3 ? (mono ? 17 : 32) : mono ? 9 : 17;
  const tag = start + 4 + sideInfo;
  if (head.length < tag + 12) return undefined;
  const name = head.toString('latin1', tag, tag + 4);
  // Le premier drapeau dit si le nombre de trames est renseigné.
  if ((name !== 'Xing' && name !== 'Info') || !(head[tag + 7] & 1)) {
    return undefined;
  }
  const samplesPerFrame = version === 3 ? 1152 : 576;
  const seconds = Math.round(
    (head.readUInt32BE(tag + 8) * samplesPerFrame) / sampleRate,
  );
  return seconds || undefined;
}

/** kbit/s en couche III, par indice : MPEG 1, puis MPEG 2 et 2.5. */
const BITRATES = {
  mpeg1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  mpeg2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};

/** La trame qui commence là, s'il y en a une. */
function frameAt(
  bytes: Buffer,
  at: number,
): { bitrate: number; length: number } | undefined {
  if (at + 4 > bytes.length) return undefined;
  const sync = bytes.readUInt16BE(at);
  if ((sync & 0xffe0) !== 0xffe0 || ((sync >> 1) & 3) !== 1) return undefined;
  const version = (sync >> 3) & 3;
  const flags = bytes[at + 2];
  const sampleRate = SAMPLE_RATES[version]?.[(flags >> 2) & 3];
  const kbps = BITRATES[version === 3 ? 'mpeg1' : 'mpeg2'][flags >> 4];
  if (!sampleRate || !kbps) return undefined;
  const bitrate = kbps * 1000;
  const padding = (flags >> 1) & 1;
  const length =
    Math.floor(((version === 3 ? 144 : 72) * bitrate) / sampleRate) + padding;
  return { bitrate, length };
}

/** Deux octets du son peuvent imiter une trame, pas cinq trames d'affilée. */
const MIN_FRAMES = 5;

/** Les débits des trames d'un extrait, qui peut commencer en pleine trame. */
function bitratesIn(sample: Buffer): number[] {
  for (let start = 0; start < sample.length; start++) {
    const bitrates: number[] = [];
    let at = start;
    for (let frame = frameAt(sample, at); frame; frame = frameAt(sample, at)) {
      bitrates.push(frame.bitrate);
      at += frame.length;
    }
    if (bitrates.length >= MIN_FRAMES) return bitrates;
  }
  return [];
}

/**
 * Le débit d'un mp3, en bits par seconde, si tous ses extraits ont le même.
 *
 * Rien dès qu'un extrait diffère ou ne se lit pas : la durée calculée sur un
 * débit variable serait fausse.
 */
export function mp3SteadyBitrate(samples: Buffer[]): number | undefined {
  const found = samples.map(bitratesIn);
  if (found.some((bitrates) => bitrates.length === 0)) return undefined;
  const distinct = new Set(found.flat());
  return distinct.size === 1 ? [...distinct][0] : undefined;
}
