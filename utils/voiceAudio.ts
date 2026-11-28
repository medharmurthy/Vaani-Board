export const VOICE_SAMPLE_RATE = 16_000;
export const MIN_VOICE_SECONDS = 0.4;
export const MAX_VOICE_SECONDS = 120;
export const MAX_VOICE_WAV_BYTES = VOICE_SAMPLE_RATE * MAX_VOICE_SECONDS * 2 + 4096;

function chunkName(view: DataView, offset: number, tag: string): boolean {
  return [...tag].every((character, index) => view.getUint8(offset + index) === character.charCodeAt(0));
}

/** Read one sample count from a bounded, mono, 16-bit PCM WAV. */
export function pcmWavDuration(view: DataView): number | null {
  if (view.byteLength < 44 || !chunkName(view, 0, 'RIFF') || !chunkName(view, 8, 'WAVE')) return null;
  const end = view.getUint32(4, true) + 8;
  if (end !== view.byteLength) return null;

  let hasPcmFormat = false;
  for (let offset = 12; offset + 8 <= end;) {
    const length = view.getUint32(offset + 4, true);
    const start = offset + 8;
    if (start + length > end) return null;
    if (chunkName(view, offset, 'fmt ')) {
      if (length < 16 || view.getUint16(start, true) !== 1 || view.getUint16(start + 2, true) !== 1
        || view.getUint32(start + 4, true) !== VOICE_SAMPLE_RATE || view.getUint32(start + 8, true) !== VOICE_SAMPLE_RATE * 2
        || view.getUint16(start + 12, true) !== 2 || view.getUint16(start + 14, true) !== 16) return null;
      hasPcmFormat = true;
    }
    if (chunkName(view, offset, 'data')) {
      return hasPcmFormat && length % 2 === 0 ? length / (2 * VOICE_SAMPLE_RATE) : null;
    }
    offset = start + length + (length % 2);
  }
  return null;
}

export function encodePcmWav(samples: Float32Array): ArrayBuffer {
  const bytes = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(bytes);
  const writeTag = (offset: number, tag: string) => {
    for (let i = 0; i < tag.length; i++) view.setUint8(offset + i, tag.charCodeAt(i));
  };
  writeTag(0, 'RIFF');
  view.setUint32(4, bytes.byteLength - 8, true);
  writeTag(8, 'WAVE');
  writeTag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, VOICE_SAMPLE_RATE, true);
  view.setUint32(28, VOICE_SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeTag(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, index) => {
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + index * 2, clamped * (clamped < 0 ? 32768 : 32767), true);
  });
  return bytes;
}
