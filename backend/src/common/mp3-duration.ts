/** Hz, par version MPEG (les deux bits de l'en-tête), puis par indice. */
const SAMPLE_RATES: Record<number, number[]> = {
  3: [44100, 48000, 32000], // MPEG 1
  2: [22050, 24000, 16000], // MPEG 2
  0: [11025, 12000, 8000], // MPEG 2.5
};

/** Où commence le son, après l'étiquette ID3v2 s'il y en a une. */
function audioOffset(head: Buffer): number {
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
