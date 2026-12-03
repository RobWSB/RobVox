import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRobVoxBackupPayload,
  parseAndValidateRobVoxBackup,
} from './backupSchema';
import { DEFAULT_PREFERENCES, type BookRecord, type GlossaryEntry } from '../types/robvox';
import { validateTranslationEndpointUrl } from './security';

test('buildRobVoxBackupPayload redacts level3ApiKey and parseAndValidateRobVoxBackup round-trips safely', () => {
  const prefs = {
    ...DEFAULT_PREFERENCES,
    theme: 'audio-dark' as const,
    quickOnlineTranslationEnabled: true,
    quickOnlinePrivacyAccepted: true,
    level3Enabled: true,
    level3ApiKey: 'sk-super-secret-user-key',
  };
  const books: BookRecord[] = [
    {
      id: 'b1',
      title: 'Deep Focus',
      originalFileName: 'deep.pdf',
      fileSizeBytes: 1024,
      totalPages: 2,
      currentPage: 2,
      currentSentenceIndex: 3,
      progressPercent: 100,
      coverDataUrl: null,
      folder: 'Idiomas',
      tags: ['Inglês'],
      isFavorite: true,
      hasTextLayer: true,
      addedAt: 1000,
      lastReadAt: 2000,
      pdfHash: 'hash-1',
      detectedLanguage: 'en',
      languageOverride: null,
    },
  ];
  const glossary: GlossaryEntry[] = [
    {
      id: 'g1',
      bookId: 'b1',
      page: 1,
      sourceText: 'cognitive load',
      translatedText: 'carga cognitiva',
      sourceLang: 'en',
      targetLang: 'pt-BR',
      note: 'Conceito-chave',
      createdAt: 3000,
    },
  ];

  const payload = buildRobVoxBackupPayload(prefs, books, glossary);
  const serialized = JSON.stringify(payload);
  assert.ok(!serialized.includes('sk-super-secret-user-key'));
  assert.equal(payload.preferences.level3Enabled, false);
  assert.equal(payload.preferences.quickOnlineTranslationEnabled, false);

  const parsed = parseAndValidateRobVoxBackup(serialized);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.payload?.preferences.theme, 'audio-dark');
  assert.equal(parsed.payload?.preferences.quickOnlineTranslationEnabled, false);
  assert.equal(parsed.payload?.books.length, 1);
  assert.equal(parsed.payload?.books[0].currentSentenceIndex, 3);
  assert.equal(parsed.payload?.glossary.length, 1);
  assert.equal(parsed.payload?.glossary[0].translatedText, 'carga cognitiva');
});

test('parseAndValidateRobVoxBackup rejects malformed JSON and strips unsafe tags', () => {
  const bad = parseAndValidateRobVoxBackup('{"app":"OtherApp","schemaVersion":1}');
  assert.equal(bad.valid, false);

  const sanitized = parseAndValidateRobVoxBackup(
    JSON.stringify({
      app: 'RobVox',
      schemaVersion: 1,
      preferences: { maxPdfSizeMb: 9999, theme: 'invalid-theme' },
      books: [{ id: 'b1', title: '<img src=x> Guia', currentPage: -5 }],
      glossary: [
        {
          id: 'g1',
          bookId: 'b1',
          page: 1,
          sourceText: '<b>focus</b>',
          translatedText: '<script>alert(1)</script>foco',
          sourceLang: 'en',
          targetLang: 'pt-BR',
          note: '',
          createdAt: 100,
        },
      ],
    })
  );
  assert.equal(sanitized.valid, true);
  assert.equal(sanitized.payload?.preferences.maxPdfSizeMb, 250);
  assert.equal(sanitized.payload?.preferences.theme, 'audio-dark');
  assert.ok(!sanitized.payload?.books[0].title.includes('<'));
  assert.ok(!sanitized.payload?.glossary[0].translatedText.includes('<'));
});

test('validateTranslationEndpointUrl enforces HTTPS and blocks localhost/private IPs', () => {
  assert.equal(validateTranslationEndpointUrl('https://translate.example.com/translate').valid, true);
  assert.equal(validateTranslationEndpointUrl('http://translate.example.com/translate').valid, false);
  assert.equal(validateTranslationEndpointUrl('https://localhost:8080/translate').valid, false);
  assert.equal(validateTranslationEndpointUrl('https://127.0.0.1/translate').valid, false);
  assert.equal(validateTranslationEndpointUrl('https://169.254.169.254/latest').valid, false);
  assert.equal(validateTranslationEndpointUrl('https://192.168.1.10/api').valid, false);
});
