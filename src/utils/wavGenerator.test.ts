import test from 'node:test';
import assert from 'node:assert/strict';
import { createSilentWavBytes, encodePcmFloat32ToWav } from './wavGenerator';

test('encodePcmFloat32ToWav writes valid RIFF/WAVE PCM header and exact byte size', () => {
  const samples = new Float32Array([0, 0.5, -0.5, 1, -1]);
  const bytes = encodePcmFloat32ToWav(samples, 22050);

  assert.equal(bytes.length, 44 + samples.length * 2);

  const ascii = (start: number, end: number) =>
    String.fromCharCode(...bytes.slice(start, end));
  assert.equal(ascii(0, 4), 'RIFF');
  assert.equal(ascii(8, 12), 'WAVE');
  assert.equal(ascii(12, 16), 'fmt ');
  assert.equal(ascii(36, 40), 'data');

  const view = new DataView(bytes.buffer);
  assert.equal(view.getUint16(20, true), 1); // PCM
  assert.equal(view.getUint16(22, true), 1); // Mono
  assert.equal(view.getUint32(24, true), 22050);
  assert.equal(view.getUint32(40, true), samples.length * 2);
});

test('createSilentWavBytes creates valid silent keep-alive WAV buffer', () => {
  const bytes = createSilentWavBytes(1, 8000);
  assert.equal(bytes.length, 44 + 8000 * 2);
  // Every PCM sample byte should be 0 (silence)
  const payload = bytes.slice(44);
  assert.equal(payload.every((b) => b === 0), true);
});
