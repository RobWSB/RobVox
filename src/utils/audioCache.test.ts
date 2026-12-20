import test from 'node:test';
import assert from 'node:assert/strict';
import { TtsAudioCache, buildAudioCacheKey, planLruEvictions } from './audioCache';

test('planLruEvictions remove os itens menos usados recentemente quando excede o limite', () => {
  const entries = [
    { key: 'a', byteLength: 400, lastAccessedAt: 100 },
    { key: 'b', byteLength: 400, lastAccessedAt: 300 },
    { key: 'c', byteLength: 400, lastAccessedAt: 200 },
  ];

  // Current total = 1200, max = 1000, incoming = 300 -> need to free >= 500 -> evicts 'a' (100) then 'c' (200)
  const evicted = planLruEvictions(entries, 300, 1000);
  assert.deepEqual(evicted, ['a', 'c']);
});

test('planLruEvictions não remove nada quando há espaço suficiente', () => {
  const entries = [
    { key: 'a', byteLength: 200, lastAccessedAt: 100 },
    { key: 'b', byteLength: 200, lastAccessedAt: 200 },
  ];
  assert.deepEqual(planLruEvictions(entries, 300, 1000), []);
});

test('buildAudioCacheKey gera chave determinística diferenciando voz, texto e velocidade', () => {
  const k1 = buildAudioCacheKey({ voiceId: 'faber', spokenText: 'Olá mundo', rate: 1 });
  const k2 = buildAudioCacheKey({ voiceId: 'faber', spokenText: 'Olá mundo', rate: 1 });
  const k3 = buildAudioCacheKey({ voiceId: 'faber', spokenText: 'Olá mundo', rate: 1.25 });
  const k4 = buildAudioCacheKey({ voiceId: 'dora', spokenText: 'Olá mundo', rate: 1 });

  assert.equal(k1, k2);
  assert.notEqual(k1, k3);
  assert.notEqual(k1, k4);
});

test('TtsAudioCache persiste, atualiza LRU ao ler e respeita limite de bytes no fallback em memória', async () => {
  const cache = new TtsAudioCache(70 * 1024); // 70 KB cap
  const payload30kb = new Blob([new Uint8Array(30 * 1024)], { type: 'audio/wav' });

  await cache.set('k1', 'faber', payload30kb);
  await new Promise((r) => setTimeout(r, 5));
  await cache.set('k2', 'faber', payload30kb);
  await new Promise((r) => setTimeout(r, 5));

  // Access k1 so k2 becomes the least recently used
  const hit1 = await cache.get('k1');
  assert.ok(hit1);
  assert.equal(hit1.size, 30 * 1024);

  await new Promise((r) => setTimeout(r, 5));
  await cache.set('k3', 'faber', payload30kb);

  // k2 must have been evicted to fit k3 under 70 KB
  assert.equal(await cache.get('k2'), null);
  assert.ok(await cache.get('k1'));
  assert.ok(await cache.get('k3'));

  const stats = await cache.getStats();
  assert.equal(stats.entryCount, 2);
  assert.ok(stats.totalBytes <= stats.maxBytes);
});
