import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMERA_VOLATILE_POLICY,
  buildVolatileCameraSentences,
  cleanOcrExtractedText,
  getPrimaryTesseractLang,
  getTesseractLanguagesForUi,
  preprocessImageDataForOcr,
} from './cameraReader';

test('CAMERA_VOLATILE_POLICY strictly enforces zero saving and zero PDF limit consumption', () => {
  assert.equal(Object.isFrozen(CAMERA_VOLATILE_POLICY), true);
  assert.equal(CAMERA_VOLATILE_POLICY.allowSaveToLibrary, false);
  assert.equal(CAMERA_VOLATILE_POLICY.allowDownload, false);
  assert.equal(CAMERA_VOLATILE_POLICY.allowExport, false);
  assert.equal(CAMERA_VOLATILE_POLICY.allowShare, false);
  assert.equal(CAMERA_VOLATILE_POLICY.persistToVault, false);
  assert.equal(CAMERA_VOLATILE_POLICY.persistToIndexedDb, false);
  assert.equal(CAMERA_VOLATILE_POLICY.persistToOpfs, false);
  assert.equal(CAMERA_VOLATILE_POLICY.persistToLocalStorage, false);
  assert.equal(CAMERA_VOLATILE_POLICY.persistToSessionStorage, false);
  assert.equal(CAMERA_VOLATILE_POLICY.persistToCacheStorage, false);
  assert.equal(CAMERA_VOLATILE_POLICY.consumesPdfImportLimit, false);
  assert.equal(CAMERA_VOLATILE_POLICY.requestCameraOnStartup, false);
  assert.equal(CAMERA_VOLATILE_POLICY.requestCameraOnInstall, false);
  assert.equal(CAMERA_VOLATILE_POLICY.stopCameraTracksImmediatelyAfterCapture, true);
});

test('getTesseractLanguagesForUi maps all 6 supported languages cleanly', () => {
  assert.equal(getPrimaryTesseractLang('pt'), 'por');
  assert.equal(getPrimaryTesseractLang('en'), 'eng');
  assert.equal(getPrimaryTesseractLang('es'), 'spa');
  assert.equal(getPrimaryTesseractLang('fr'), 'fra');
  assert.equal(getPrimaryTesseractLang('it'), 'ita');
  assert.equal(getPrimaryTesseractLang('de'), 'deu');

  assert.equal(getTesseractLanguagesForUi('pt'), 'por+eng');
  assert.equal(getTesseractLanguagesForUi('en'), 'eng+por');
  assert.equal(getTesseractLanguagesForUi('es'), 'spa+eng');
  assert.equal(getTesseractLanguagesForUi('fr'), 'fra+eng');
  assert.equal(getTesseractLanguagesForUi('it'), 'ita+eng');
  assert.equal(getTesseractLanguagesForUi('de'), 'deu+eng');
});

test('preprocessImageDataForOcr converts pixels to high-contrast grayscale within [0, 255]', () => {
  const pixels = new Uint8ClampedArray([
    30, 40, 50, 255, // dark ink pixel
    220, 215, 210, 255, // bright paper pixel
  ]);
  preprocessImageDataForOcr(pixels);

  // Dark pixel becomes grayscale and slightly darker; bright pixel becomes grayscale and brighter
  assert.equal(pixels[0], pixels[1]);
  assert.equal(pixels[1], pixels[2]);
  assert.ok(pixels[0] < 38);
  assert.equal(pixels[3], 255);

  assert.equal(pixels[4], pixels[5]);
  assert.equal(pixels[5], pixels[6]);
  assert.ok(pixels[4] > 220);
  assert.equal(pixels[7], 255);
});

test('cleanOcrExtractedText rejoins hyphenated breaks and rejects empty noise', () => {
  assert.equal(cleanOcrExtractedText('   ... --  '), '');
  assert.equal(cleanOcrExtractedText(''), '');

  const raw = 'A leitura digi-\ntal melhora o foco.\n\nSegunda frase   com   espaços.';
  const cleaned = cleanOcrExtractedText(raw);
  assert.equal(cleaned, 'A leitura digital melhora o foco.\n\nSegunda frase com espaços.');

  const sentences = buildVolatileCameraSentences(cleaned);
  assert.equal(sentences.length, 2);
  assert.equal(sentences[0].sentenceIndexInPage, 0);
  assert.equal(sentences[0].text, 'A leitura digital melhora o foco.');
  assert.equal(sentences[1].sentenceIndexInPage, 1);
  assert.equal(sentences[1].text, 'Segunda frase com espaços.');
});
