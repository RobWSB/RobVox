/**
 * Pure RIFF/WAVE PCM binary encoder (16-bit mono PCM).
 * Used both for generating the continuous silent keep-alive audio loop
 * and for encoding real audio/wav Blobs produced by the offline neural TTS Worker.
 */

function writeAscii(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i += 1) {
    view.setUint8(offset + i, str.charCodeAt(i) & 0xff);
  }
}

/**
 * Encodes Float32 PCM samples (-1.0..1.0) into a valid 16-bit mono WAV byte buffer.
 */
export function encodePcmFloat32ToWav(
  samples: Float32Array,
  sampleRate = 22050
): Uint8Array<ArrayBuffer> {
  const numChannels = 1;
  const bitsPerSample = 16;
  const bytesPerSample = bitsPerSample / 8;
  const dataByteLength = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  // RIFF chunk descriptor
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(view, 8, 'WAVE');

  // fmt sub-chunk
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM header size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true); // ByteRate
  view.setUint16(32, numChannels * bytesPerSample, true); // BlockAlign
  view.setUint16(34, bitsPerSample, true);

  // data sub-chunk
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    view.setInt16(offset, Math.round(int16), true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

/**
 * Generates a compact silent WAV binary (default 2 seconds at 8 kHz = ~32 KB)
 * for looping on the persistent HTML5 <audio> element as a background keep-alive.
 */
export function createSilentWavBytes(
  durationSeconds = 2,
  sampleRate = 8000
): Uint8Array<ArrayBuffer> {
  const safeDuration = Math.max(0.25, Math.min(10, durationSeconds));
  const totalSamples = Math.floor(safeDuration * sampleRate);
  const samples = new Float32Array(totalSamples);
  return encodePcmFloat32ToWav(samples, sampleRate);
}

export function createSilentWavBlob(durationSeconds = 2, sampleRate = 8000): Blob {
  return new Blob([createSilentWavBytes(durationSeconds, sampleRate)], { type: 'audio/wav' });
}
