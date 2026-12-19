import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSafeCaptureDownloadFilename,
  buildSafeCaptureTitle,
  filterCapturesByFolder,
  isValidStudyCaptureMime,
} from './capturesModel';

describe('Isolated Study Captures model (Plus tier)', () => {
  it('accepts only image MIME types and strictly rejects PDFs', () => {
    assert.equal(isValidStudyCaptureMime('image/jpeg'), true);
    assert.equal(isValidStudyCaptureMime('image/png'), true);
    assert.equal(isValidStudyCaptureMime('image/webp'), true);
    assert.equal(isValidStudyCaptureMime('application/pdf'), false);
    assert.equal(isValidStudyCaptureMime('text/html'), false);
  });

  it('builds safe image-only download filenames and strips any .pdf suffix', () => {
    assert.equal(buildSafeCaptureDownloadFilename('Quadro Aula 04', 'image/jpeg'), 'Quadro_Aula_04.jpg');
    assert.equal(buildSafeCaptureDownloadFilename('slide.pdf', 'image/png'), 'slide.png');
    assert.equal(buildSafeCaptureDownloadFilename('   ', 'image/webp'), 'captura_estudo.webp');
  });

  it('formats fallback capture titles with date & time and filters by capture folder', () => {
    const title = buildSafeCaptureTitle('', new Date(2026, 11, 18, 9, 5));
    assert.equal(title, 'Captura 18/12 09:05');

    const items = [
      { id: '1', folderId: null },
      { id: '2', folderId: 'cf-1' },
      { id: '3', folderId: 'cf-2' },
    ];
    assert.equal(filterCapturesByFolder(items, null).length, 3);
    assert.deepEqual(
      filterCapturesByFolder(items, 'cf-1').map((i) => i.id),
      ['2']
    );
  });
});
