import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_CLOUD_PDF_BYTES,
  OFFLINE_BETA_MODULO,
  OFFLINE_BETA_TARGET_REMAINDER,
  SLOT_BINDING_CONFIRMATION_MESSAGE,
  buildCloudPdfStoragePath,
  buildLicenseSlotsViewModel,
  classifyDevicePlatform,
  computeAsciiSum,
  detectActivationCodeKind,
  evaluateLicenseSlot,
  formatDeviceSerialFromRawId,
  generateOnlineLicenseKey,
  generateOfflineBetaCode,
  isBookEligibleForCloudSync,
  isBookLocalOnlyDueToSize,
  mergeRemoteBookProgress,
  validateOfflineBetaCode,
  type LicenseRecordRow,
} from './licenseLogic.ts';
import type { BookRecord } from '../types/robvox';

describe('licenseLogic — 3-device classification, permanent lock, offline Beta math & cloud sync', () => {
  it('classifies Android < 600px as phone, Android >= 600px as tablet, and desktop browsers as desktop', () => {
    assert.equal(
      classifyDevicePlatform({
        userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36',
        screenWidth: 412,
        screenHeight: 915,
      }),
      'phone'
    );

    // Landscape phone still has min(915, 412) = 412 < 600 -> phone!
    assert.equal(
      classifyDevicePlatform({
        userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36',
        screenWidth: 915,
        screenHeight: 412,
      }),
      'phone'
    );

    assert.equal(
      classifyDevicePlatform({
        userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36',
        screenWidth: 800,
        screenHeight: 1280,
      }),
      'tablet'
    );

    assert.equal(
      classifyDevicePlatform({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0',
        screenWidth: 1440,
        screenHeight: 900,
      }),
      'desktop'
    );
  });

  it('deterministically formats Android device IDs into RVX-XXXX-XXXX serials', () => {
    const s1 = formatDeviceSerialFromRawId('android-id-9a8b7c6d5e');
    const s2 = formatDeviceSerialFromRawId('android-id-9a8b7c6d5e');
    const s3 = formatDeviceSerialFromRawId('android-id-different');

    assert.match(s1, /^RVX-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    assert.equal(s1, s2);
    assert.notEqual(s1, s3);
    assert.equal(formatDeviceSerialFromRawId('RVX-ABCD-2345'), 'RVX-ABCD-2345');
  });

  it('generates and validates offline mathematical Beta codes with sumASCII % 37 === 19', () => {
    const serial = 'RVX-ABCD-2345';

    for (const kind of ['15d', '30d', 'vip', 'dev'] as const) {
      const code = generateOfflineBetaCode(kind, serial);
      assert.equal(computeAsciiSum(code) % OFFLINE_BETA_MODULO, OFFLINE_BETA_TARGET_REMAINDER);

      const res = validateOfflineBetaCode(code, serial);
      assert.equal(res.valid, true, `Expected ${code} (${kind}) to validate`);
      assert.equal(res.kind, kind);
    }

    // DEV code must fail on a different device serial
    const devCode = generateOfflineBetaCode('dev', serial);
    const wrongDeviceRes = validateOfflineBetaCode(devCode, 'RVX-WXYZ-6789');
    assert.equal(wrongDeviceRes.valid, false);
    assert.equal(wrongDeviceRes.reason, 'wrong-device');

    // Tampered checksum fails
    const badCode = 'RVX-VIP-ZZZZ';
    if (computeAsciiSum(badCode) % 37 !== 19) {
      const tamperedRes = validateOfflineBetaCode(badCode, serial);
      assert.equal(tamperedRes.valid, false);
      assert.equal(tamperedRes.reason, 'invalid-checksum');
    }
  });

  it('generates valid online license keys and detects code kinds accurately', () => {
    const bas = generateOnlineLicenseKey('basic');
    const pls = generateOnlineLicenseKey('plus');

    assert.match(bas, /^RVX-BAS-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    assert.match(pls, /^RVX-PLS-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    assert.equal(detectActivationCodeKind(bas), 'online-basic');
    assert.equal(detectActivationCodeKind(pls), 'online-plus');
    assert.equal(detectActivationCodeKind('RVX-B15-ABCD'), 'offline-beta-15');
    assert.equal(detectActivationCodeKind('RVX-B30-ABCD'), 'offline-beta-30');
    assert.equal(detectActivationCodeKind('RVX-VIP-ABCD'), 'offline-beta-vip');
    assert.equal(detectActivationCodeKind('RVX-DEV-ABCD'), 'offline-beta-dev');
  });

  it('enforces 3-device permanent lock rules (empty -> confirm, same device -> unlock, other device -> block)', () => {
    const row: LicenseRecordRow = {
      license_key: 'RVX-PLS-ABCD-2345',
      plan: 'plus',
      phone_device_id: 'RVX-PHON-1111',
      tablet_device_id: null,
      desktop_device_id: 'RVX-DESK-9999',
    };

    const samePhone = evaluateLicenseSlot(row, 'phone', 'RVX-PHON-1111');
    assert.equal(samePhone.status, 'already-bound-here');

    const otherPhone = evaluateLicenseSlot(row, 'phone', 'RVX-PHON-2222');
    assert.equal(otherPhone.status, 'occupied-by-other');
    if (otherPhone.status === 'occupied-by-other') {
      assert.match(otherPhone.message, /Celular/);
    }

    const freeTablet = evaluateLicenseSlot(row, 'tablet', 'RVX-TABL-3333');
    assert.equal(freeTablet.status, 'available-needs-confirm');
    if (freeTablet.status === 'available-needs-confirm') {
      assert.equal(freeTablet.confirmationMessage, SLOT_BINDING_CONFIRMATION_MESSAGE);
    }

    const slotsVm = buildLicenseSlotsViewModel(row, 'desktop', 'RVX-DESK-9999');
    assert.equal(slotsVm.find((s) => s.platform === 'phone')?.statusLabel, 'Vinculado');
    assert.equal(slotsVm.find((s) => s.platform === 'tablet')?.statusLabel, 'Disponível');
    assert.equal(slotsVm.find((s) => s.platform === 'desktop')?.statusLabel, 'Ativo neste aparelho');
  });

  it('enforces <= 25 MB cloud sync ceiling, safe storage paths, and newer-timestamp progress merge', () => {
    assert.equal(isBookEligibleForCloudSync(MAX_CLOUD_PDF_BYTES), true);
    assert.equal(isBookLocalOnlyDueToSize(MAX_CLOUD_PDF_BYTES), false);
    assert.equal(isBookEligibleForCloudSync(MAX_CLOUD_PDF_BYTES + 1), false);
    assert.equal(isBookLocalOnlyDueToSize(MAX_CLOUD_PDF_BYTES + 1), true);

    assert.equal(
      buildCloudPdfStoragePath('RVX-PLS-ABCD-2345', '../book_123'),
      'RVX-PLS-ABCD-2345/book_123.pdf'
    );

    const localBook: BookRecord = {
      id: 'book-1',
      title: 'Livro Teste',
      originalFileName: 'livro.pdf',
      fileSizeBytes: 500_000,
      totalPages: 100,
      currentPage: 10,
      progressPercent: 10,
      coverDataUrl: null,
      folder: '',
      tags: [],
      isFavorite: false,
      hasTextLayer: true,
      addedAt: 1_700_000_000_000,
      lastReadAt: 1_700_000_100_000,
    };

    const olderRemote = mergeRemoteBookProgress(localBook, {
      license_key: 'RVX-PLS-ABCD-2345',
      book_id: 'book-1',
      current_page: 2,
      progress_percent: 2,
      is_favorite: true,
      updated_at: new Date(1_700_000_050_000).toISOString(),
    });
    assert.equal(olderRemote.changed, false);

    const newerRemote = mergeRemoteBookProgress(localBook, {
      license_key: 'RVX-PLS-ABCD-2345',
      book_id: 'book-1',
      current_page: 42,
      progress_percent: 42,
      is_favorite: true,
      updated_at: new Date(1_700_000_500_000).toISOString(),
    });
    assert.equal(newerRemote.changed, true);
    assert.equal(newerRemote.merged.currentPage, 42);
    assert.equal(newerRemote.merged.progressPercent, 42);
    assert.equal(newerRemote.merged.isFavorite, true);
  });
});
