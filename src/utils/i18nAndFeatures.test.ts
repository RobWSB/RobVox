import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  SUPPORTED_UI_LANGUAGES,
  detectDeviceUiLanguage,
  formatI18nTemplate,
  getDayPeriodForHour,
  getDictionary,
  getHtmlLangForUiLanguage,
  getTimeOfDayGreeting,
  resolveEffectiveUiLanguage,
  uiLanguageToTranslationTarget,
} from './i18n';
import { getLegalDocumentContent } from './legalContent';
import {
  clampSelectionToolbarPosition,
  convertClientRectsToPagePercentages,
  getHighlightNoteBadgeAnchor,
  mergeSameLineHighlightRects,
} from './pdfHighlights';
import {
  CONSENT_POLICY_VERSION,
  buildConsentRecord,
  formatConsentDate,
  isConsentValid,
} from './consentPolicy';

describe('Multilingual detection & time-of-day greeting', () => {
  it('detects all 6 supported device languages and falls back to English for unsupported ones', () => {
    assert.equal(detectDeviceUiLanguage(['pt-BR', 'en-US']), 'pt');
    assert.equal(detectDeviceUiLanguage(['en-GB']), 'en');
    assert.equal(detectDeviceUiLanguage(['es-MX']), 'es');
    assert.equal(detectDeviceUiLanguage(['fr-CA', 'en']), 'fr');
    assert.equal(detectDeviceUiLanguage(['it-IT']), 'it');
    assert.equal(detectDeviceUiLanguage(['de-AT']), 'de');
    assert.equal(detectDeviceUiLanguage(['ja-JP', 'ko-KR']), 'en');
    assert.equal(detectDeviceUiLanguage([], 'pt-PT'), 'pt');
    assert.equal(detectDeviceUiLanguage(null, null), 'en');
  });

  it('resolves auto vs manual preference and aligns HTML lang and translation targets', () => {
    assert.equal(resolveEffectiveUiLanguage('auto', 'pt'), 'pt');
    assert.equal(resolveEffectiveUiLanguage('fr', 'pt'), 'fr');
    assert.equal(getHtmlLangForUiLanguage('pt'), 'pt-BR');
    assert.equal(getHtmlLangForUiLanguage('en'), 'en');
    assert.equal(uiLanguageToTranslationTarget('pt'), 'pt-BR');
    assert.equal(uiLanguageToTranslationTarget('es'), 'es');
  });

  it('computes morning, afternoon, and evening greetings accurately at hour boundaries', () => {
    assert.equal(getDayPeriodForHour(5), 'morning');
    assert.equal(getDayPeriodForHour(11), 'morning');
    assert.equal(getDayPeriodForHour(12), 'afternoon');
    assert.equal(getDayPeriodForHour(17), 'afternoon');
    assert.equal(getDayPeriodForHour(18), 'evening');
    assert.equal(getDayPeriodForHour(23), 'evening');
    assert.equal(getDayPeriodForHour(0), 'evening');
    assert.equal(getDayPeriodForHour(4), 'evening');

    assert.deepEqual(getTimeOfDayGreeting('pt', 9), {
      welcome: 'Seja bem-vindo',
      greeting: 'Bom dia',
      period: 'morning',
    });
    assert.deepEqual(getTimeOfDayGreeting('pt', 15), {
      welcome: 'Seja bem-vindo',
      greeting: 'Boa tarde',
      period: 'afternoon',
    });
    assert.deepEqual(getTimeOfDayGreeting('pt', 21), {
      welcome: 'Seja bem-vindo',
      greeting: 'Boa noite',
      period: 'evening',
    });
    assert.deepEqual(getTimeOfDayGreeting('en', 8), {
      welcome: 'Welcome',
      greeting: 'Good morning',
      period: 'morning',
    });
    assert.deepEqual(getTimeOfDayGreeting('es', 14), {
      welcome: 'Bienvenido',
      greeting: 'Buenas tardes',
      period: 'afternoon',
    });
    assert.deepEqual(getTimeOfDayGreeting('de', 20), {
      welcome: 'Willkommen',
      greeting: 'Guten Abend',
      period: 'evening',
    });
  });

  it('formats template strings and preserves RobVox + author authorship across all 6 languages', () => {
    assert.equal(formatI18nTemplate('Página {page} de {total}', { page: 3, total: 12 }), 'Página 3 de 12');

    for (const lang of SUPPORTED_UI_LANGUAGES) {
      const dict = getDictionary(lang.code);
      assert.ok(dict.aboutAuthorshipNote.includes('RWSB Ecossistema de Soluções Inteligentes'));
      assert.ok(dict.aboutFooterSignature.includes('RobVox'));
      assert.ok(dict.aboutFooterSignature.includes('RWSB Ecossistema de Soluções Inteligentes'));
      assert.ok(dict.consentPerm5Title.trim().length > 0);
      assert.ok(dict.cameraReadBtn.trim().length > 0);
      assert.ok(dict.cameraVolatileBadge.trim().length > 0);
      assert.ok(dict.sleepTimerOff.trim().length > 0);
      assert.ok(dict.audioSettingsTitle.trim().length > 0);
      assert.ok(dict.tutorialStep6Title.trim().length > 0);
      assert.ok(dict.settingsCameraPermissionValue.trim().length > 0);
      assert.ok(dict.updateBannerTitle.trim().length > 0);
      assert.ok(dict.updateApplyNowBtn.trim().length > 0);
      assert.ok(dict.updateKeepCurrentBtn.trim().length > 0);
      assert.ok(dict.editionSectionTitle.trim().length > 0);
      assert.ok(dict.editionBasicLabel.trim().length > 0);
      assert.equal(dict.editionBasicLabel.includes('Versão Básica'), false);
      assert.ok(dict.editionFullLabel.trim().length > 0);
      assert.ok(dict.editionInviteTitle.trim().length > 0);
      assert.ok(dict.editionUpgradeBtn.trim().length > 0);
      assert.ok(dict.editionKeepBasicBtn.trim().length > 0);
      assert.ok(dict.editionCheckUpdatesBtn.trim().length > 0);
      assert.ok(dict.plusSubscriptionPreparing.trim().length > 0);
      assert.ok(dict.plusBackBtn.trim().length > 0);
      assert.ok(dict.plusBenefit2Title.includes('Dora'));
      assert.ok(dict.plusBenefit2Title.includes('Alex'));
      assert.ok(dict.plansModalTitle.trim().length > 0);
      assert.ok(dict.planBasicName.trim().length > 0);
      assert.ok(dict.planPlusName.trim().length > 0);
      assert.ok(dict.basicDeleteSlotSwapWarning.trim().length > 0);
      assert.ok(dict.supportModalTitle.trim().length > 0);
      assert.ok(dict.supportChannelPreparing.trim().length > 0);
      assert.ok(dict.supportPrivacyNotice.trim().length > 0);
      assert.ok(dict.batteryTipTitle.trim().length > 0);
      assert.ok(dict.batteryTipDesc.trim().length > 0);
      assert.ok(dict.autoTranslateOnlineTitle.trim().length > 0);
      assert.ok(dict.autoTranslateOnlineDesc.trim().length > 0);
      assert.ok(dict.settingsSupportReportBtn.trim().length > 0);

      const terms = getLegalDocumentContent(lang.code, 'terms');
      const privacy = getLegalDocumentContent(lang.code, 'privacy');
      assert.ok(
        terms.sections.some((s) =>
          s.paragraphs.some((p) => p.includes('RWSB Ecossistema de Soluções Inteligentes'))
        )
      );
      assert.ok(privacy.intro.includes('RWSB Ecossistema de Soluções Inteligentes'));
      assert.ok(privacy.sections.length >= 2);
      assert.ok(terms.sections.length >= 3);
      assert.ok(
        privacy.sections.some((s) =>
          s.paragraphs.some((p) => p.includes('RAM'))
        )
      );
    }
  });

  it('provides official PT-BR Terms of Use & Perpetual License on Web and isolates Mercado Pago on Play Store', () => {
    const webTerms = getLegalDocumentContent('pt', 'terms', 'web');
    assert.equal(webTerms.title, 'Termos de Uso e Licença Perpétua — RobVox');
    assert.ok(webTerms.updatedLabel.includes('18 de dezembro de 2026'));
    assert.equal(webTerms.sections.length, 5);

    const serializedWeb = JSON.stringify(webTerms);
    assert.ok(serializedWeb.includes('1. OBJETO'));
    assert.ok(serializedWeb.includes('2. LICENÇA PERPÉTUA (PAGAMENTO ÚNICO)'));
    assert.ok(serializedWeb.includes('Plano Free:'));
    assert.ok(serializedWeb.includes('Plano Basic:'));
    assert.ok(serializedWeb.includes('Plano Plus:'));
    assert.ok(serializedWeb.includes('art. 49 do Código de Defesa do Consumidor'));
    assert.ok(serializedWeb.includes('Mercado Pago'));
    assert.ok(serializedWeb.includes('Upgrade (Basic → Plus)'));
    assert.ok(serializedWeb.includes('5. EXCLUSÃO DE CONTA'));

    const playTerms = getLegalDocumentContent('pt', 'terms', 'play_store');
    const serializedPlay = JSON.stringify(playTerms);
    assert.equal(playTerms.sections.length, 5);
    assert.equal(serializedPlay.includes('Mercado Pago'), false);
    assert.ok(serializedPlay.includes('Google Play'));
    assert.ok(serializedPlay.includes('Upgrade (Basic → Plus)'));

    const privacyPt = getLegalDocumentContent('pt', 'privacy', 'web');
    const serializedPrivacy = JSON.stringify(privacyPt);
    assert.ok(serializedPrivacy.includes('pastas personalizadas'));
    assert.ok(serializedPrivacy.includes('cores'));
    assert.ok(serializedPrivacy.includes('Capturas'));
    assert.ok(serializedPrivacy.includes('100% locais'));
    assert.ok(serializedPrivacy.includes('UID'));
    assert.ok(serializedPrivacy.includes('Supabase'));
  });
});

describe('PDF relative percentage highlights & selection toolbar positioning', () => {
  it('converts client rects into page percentage coordinates and merges same-line spans', () => {
    const pageBounds = { left: 100, top: 200, width: 500, height: 1000 };
    const rects = convertClientRectsToPagePercentages(
      [
        { left: 150, top: 300, width: 100, height: 20 },
        { left: 252, top: 301, width: 98, height: 19 },
        { left: 150, top: 340, width: 120, height: 20 },
      ],
      pageBounds
    );

    assert.equal(rects.length, 2);
    assert.equal(rects[0].x, 10);
    assert.equal(rects[0].y, 10);
    assert.equal(rects[0].width, 40);
    assert.equal(rects[0].height, 2);
    assert.equal(rects[1].y, 14);
  });

  it('computes top-right note badge anchor and clamps selection toolbar within viewport', () => {
    const merged = mergeSameLineHighlightRects([
      { x: 12, y: 20, width: 30, height: 2.5 },
    ]);
    const anchor = getHighlightNoteBadgeAnchor(merged);
    assert.deepEqual(anchor, { leftPct: 42, topPct: 20 });

    const pos = clampSelectionToolbarPosition({
      anchorX: 10,
      anchorY: 20,
      toolbarWidth: 240,
      toolbarHeight: 44,
      viewportWidth: 390,
      viewportHeight: 844,
    });
    assert.equal(pos.left, 12);
    assert.ok(pos.top >= 12);
  });
});

describe('Consent & permissions policy record', () => {
  it('validates consent version and formats acceptance date', () => {
    assert.equal(isConsentValid(null), false);
    assert.equal(
      isConsentValid({
        accepted: true,
        policyVersion: '0.9',
        acceptedAt: '2026-12-01T10:00:00.000Z',
        persistentStorageGranted: true,
      }),
      false
    );

    const record = buildConsentRecord(true, new Date('2026-12-03T15:00:00.000Z'));
    assert.equal(record.policyVersion, CONSENT_POLICY_VERSION);
    assert.equal(isConsentValid(record), true);
    assert.ok(formatConsentDate(record.acceptedAt, 'pt').length > 4);
    assert.ok(formatConsentDate(record.acceptedAt, 'en').length > 4);
  });
});
