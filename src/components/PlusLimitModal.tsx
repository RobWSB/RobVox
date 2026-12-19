/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 RWSB Ecossistema de Soluções Inteligentes. Todos os direitos reservados.
 */

import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Crown,
  ExternalLink,
  FileText,
  Laptop,
  Lock,
  Mail,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
} from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { LegalDocumentModal } from './LegalDocumentModal';
import { RobVoxLogo } from './RobVoxLogo';
import { useI18n } from '../contexts/I18nContext';
import type { LegalDocumentKind } from '../utils/legalContent';
import { getRequiredPlanForFeature, type CommercialFeatureId } from '../services/planManager';
import type { CommercialPlanId } from '../config/planConfig';
import {
  LAUNCH_BATCH_LABEL,
  PERPETUAL_LICENSE_MODEL_LABEL,
  PERPETUAL_PLANS,
  getAvailableUpgradeOffer,
} from '../config/planPricing';
import {
  DISTRIBUTION_CONFIG,
  shouldAllowExternalWebCheckout,
  type DistributionChannel,
} from '../config/distributionConfig';
import { getSupabaseClient } from '../services/supabaseClient';
import { obterLicencaAtual } from '../authService.js';
import {
  startLicensePurchase,
  type LicensePurchaseResult,
  type PurchaseTier,
} from '../services/licenseCheckout';
import { DEVELOPER_IDENTITY } from '../utils/appAuthorship';
import { isAndroidNativeApp } from '../config.js';
import { PRIVACY_POLICY_ROUTE, handleSpaLinkClick } from '../utils/appRoutes';
import type { TranslationDictionary } from '../utils/i18n';

interface PlusLimitModalProps {
  open: boolean;
  onClose: () => void;
  activePlan?: CommercialPlanId;
  highlightedFeature?: CommercialFeatureId | null;
  distributionChannel?: DistributionChannel;
  isDesktopDevice?: boolean;
  customBannerText?: string | null;
  onOpenSubscriberLogin?: () => void;
}

const FEATURE_REASON_KEY: Record<CommercialFeatureId, keyof TranslationDictionary> = {
  'pdf-import': 'planBasicFeat1',
  'theme-customization': 'planBasicFeat2',
  'highlights-notes': 'planBasicFeat2',
  'narration-continuous': 'planBasicFeat3',
  'piper-voice': 'voicePiperTitle',
  'kokoro-voice': 'plusBenefit2Title',
  'camera-reading': 'cameraReadBtn',
  translation: 'planPlusFeat3',
  'offline-narration': 'planBasicFeat4',
};

export function PlusLimitModal({
  open,
  onClose,
  activePlan = 'free',
  highlightedFeature = null,
  distributionChannel = 'web',
  isDesktopDevice = false,
  customBannerText = null,
  onOpenSubscriberLogin,
}: PlusLimitModalProps) {
  const { t } = useI18n();
  const [purchasingTier, setPurchasingTier] = useState<PurchaseTier | null>(null);
  const [purchaseNotice, setPurchaseNotice] = useState<LicensePurchaseResult | null>(null);
  const [legalModalKind, setLegalModalKind] = useState<LegalDocumentKind | null>(null);
  const [supabaseTier, setSupabaseTier] = useState<CommercialPlanId>('free');

  useEffect(() => {
    if (!open) return;
    let active = true;
    void obterLicencaAtual().then((licenca) => {
      if (!active) return;
      setSupabaseTier(licenca.tier);
    });
    return () => {
      active = false;
    };
  }, [open]);

  const effectiveActivePlan: CommercialPlanId =
    activePlan === 'plus' || supabaseTier === 'plus'
      ? 'plus'
      : activePlan === 'basic' || supabaseTier === 'basic'
        ? 'basic'
        : 'free';

  const handleStartPurchase = async (tier: PurchaseTier) => {
    if (purchasingTier) return;
    setPurchasingTier(tier);
    setPurchaseNotice(null);
    try {
      let currentUserId: string | null = null;
      try {
        const { data } = await getSupabaseClient().auth.getSession();
        currentUserId = data.session?.user?.id ?? null;
      } catch {
        currentUserId = null;
      }
      const result = await startLicensePurchase(tier, {
        userId: currentUserId,
        channel: distributionChannel,
      });
      setPurchaseNotice(result);
    } finally {
      setPurchasingTier(null);
    }
  };

  const isAndroidApp = isAndroidNativeApp();
  const recommendedPlan = highlightedFeature
    ? getRequiredPlanForFeature(highlightedFeature)
    : 'plus';
  const featureBanner =
    customBannerText ?? (highlightedFeature ? t(FEATURE_REASON_KEY[highlightedFeature]) : null);
  const allowExternalWebFlows = !isAndroidApp && shouldAllowExternalWebCheckout(distributionChannel);
  const basicUpgradeOffer = getAvailableUpgradeOffer(effectiveActivePlan);

  const freePlan = PERPETUAL_PLANS.free;
  const basicPlan = PERPETUAL_PLANS.basic;
  const plusPlan = PERPETUAL_PLANS.plus;

  return (
    <>
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Planos e Licença Perpétua"
      subtitle={`${PERPETUAL_LICENSE_MODEL_LABEL} • Sem mensalidades`}
      maxWidthClass="md:max-w-3xl"
      zIndexClass="z-[70]"
    >
      <div
        className="space-y-4"
        data-testid="plus-limit-modal"
        data-channel={distributionChannel}
        data-desktop={isDesktopDevice ? 'true' : 'false'}
        data-active-plan={activePlan}
      >
        {/* Branded Hero Header */}
        <div className="relative overflow-hidden rounded-2xl bg-[#0E1117] border border-white/10 p-4 flex items-center gap-3.5">
          <div
            className="pointer-events-none absolute -top-12 -right-10 w-44 h-44 rounded-full opacity-25 blur-2xl"
            style={{
              background: 'radial-gradient(circle, #38BDF8 0%, #0F766E 65%, transparent 100%)',
            }}
            aria-hidden="true"
          />
          <RobVoxLogo size={46} interactive className="shrink-0 rounded-xl shadow-md" />
          <div className="min-w-0 relative">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#38BDF8]">
              {PERPETUAL_LICENSE_MODEL_LABEL}
            </p>
            <h4 className="text-sm font-bold text-white leading-snug mt-0.5">
              Pague uma única vez — acesso perpétuo sem mensalidades
            </h4>
            <p
              className="text-xs text-[#94A3B8] mt-0.5 leading-relaxed"
              data-testid="plans-hero-banner-text"
            >
              {featureBanner ??
                'Seus arquivos PDF continuam protegidos localmente no aparelho em qualquer plano.'}
            </p>
          </div>
        </div>

        {/* Subtle Launch Batch Banner */}
        <div className="flex items-center justify-center sm:justify-start">
          <p
            data-testid="plans-launch-batch-badge"
            className="inline-flex flex-wrap items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rv-accent-soft/80 border border-[#38BDF8]/40 text-xs font-semibold text-rv-text leading-snug"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
            <span>{LAUNCH_BATCH_LABEL}</span>
          </p>
        </div>

        {/* Dedicated Upgrade Banner: Displayed ONLY for Basic users on Web (hidden on Android Play Store) */}
        {!isAndroidApp && basicUpgradeOffer && (
          <section
            data-testid="plan-upgrade-basic-to-plus"
            className="rounded-2xl p-4 bg-gradient-to-r from-[#0F766E]/25 via-[#0E1117] to-[#38BDF8]/20 border border-[#38BDF8]/60 space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Crown className="w-4 h-4 text-[#38BDF8] shrink-0" aria-hidden="true" />
                <span className="text-sm font-bold text-white">{basicUpgradeOffer.title}</span>
              </div>
              <span className="inline-flex flex-wrap items-baseline gap-1.5 px-2.5 py-1 rounded-lg bg-[#38BDF8]/20 border border-[#38BDF8]/45 text-xs text-white">
                <span className="text-[11px] text-[#CBD5E1]">de</span>
                <del
                  className="text-[11px] text-[#CBD5E1] line-through decoration-[#CBD5E1]/90"
                  aria-label={`Preço oficial ${basicUpgradeOffer.officialPriceLabel}`}
                >
                  {basicUpgradeOffer.officialPriceLabel}
                </del>
                <span className="text-[11px] text-[#CBD5E1]">por</span>
                <strong className="font-extrabold text-[#38BDF8]">
                  {basicUpgradeOffer.priceLabel}
                </strong>
                <span className="text-[11px] font-semibold text-[#E2E8F0]">
                  — {basicUpgradeOffer.billingLabel}
                </span>
              </span>
            </div>
            <p className="text-xs text-[#E2E8F0] leading-relaxed">{basicUpgradeOffer.summary}</p>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2 text-[11px] font-semibold text-[#38BDF8]">
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{basicUpgradeOffer.devicesTransitionLabel}</span>
              </div>
              <button
                type="button"
                disabled={purchasingTier !== null}
                onClick={() => void handleStartPurchase('upgrade_plus')}
                data-testid="plan-checkout-upgrade-btn"
                className="min-h-[40px] px-4 rounded-xl rv-brand-cta text-xs font-semibold inline-flex items-center gap-1.5 active:scale-95 transition-transform cursor-pointer disabled:opacity-60"
              >
                <Crown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {purchasingTier === 'upgrade_plus'
                    ? 'Processando...'
                    : distributionChannel === 'play_store'
                      ? 'Upgrade via Google Play'
                      : `Fazer upgrade por ${basicUpgradeOffer.priceLabel}`}
                </span>
              </button>
            </div>
          </section>
        )}

        {/* 3-Plan Perpetual License Comparison Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {/* 1. Free — R$ 0 (1 dispositivo) */}
          <div
            className={`rounded-2xl p-4 border flex flex-col justify-between gap-3 ${
              activePlan === 'free'
                ? 'bg-rv-surface border-[#38BDF8]/50'
                : 'bg-rv-surface/70 border-rv-border'
            }`}
            data-testid="plan-card-free"
          >
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm font-bold text-rv-text leading-snug">{freePlan.name}</span>
                {activePlan === 'free' && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-rv-accent-soft text-rv-accent whitespace-nowrap shrink-0">
                    {t('planCurrentBadge')}
                  </span>
                )}
              </div>

              <div className="space-y-0.5">
                <p className="text-xl font-extrabold tracking-tight text-rv-text">
                  {freePlan.priceLabel}
                </p>
                <p className="text-[11px] font-semibold text-rv-muted">
                  {freePlan.billingLabel} • {freePlan.devicesLabel}
                </p>
              </div>

              <ul className="space-y-1.5 text-[11px] text-rv-text pt-1">
                {freePlan.includedFeatures.map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-rv-muted shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{feat}</span>
                  </li>
                ))}
                {freePlan.excludedFeatures.map((feat) => (
                  <li key={feat} className="flex items-start gap-2 text-rv-muted/85">
                    <Lock className="w-3 h-3 text-rv-muted shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* 2. Basic — R$ 69,90 pagamento único (1 dispositivo) */}
          <div
            className={`rounded-2xl p-4 border flex flex-col justify-between gap-3 ${
              recommendedPlan === 'basic'
                ? 'bg-[#0F766E]/15 border-[#38BDF8] shadow-[0_0_24px_rgba(56,189,248,0.12)]'
                : activePlan === 'basic'
                  ? 'bg-rv-surface border-[#0F766E]'
                  : 'bg-rv-surface border-rv-border'
            }`}
            data-testid="plan-card-basic"
          >
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm font-bold text-rv-text flex items-center gap-1.5 leading-snug">
                  <Star className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
                  <span>{basicPlan.name}</span>
                </span>
                {activePlan === 'basic' ? (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#0F766E]/25 text-[#38BDF8] whitespace-nowrap shrink-0">
                    {t('planCurrentBadge')}
                  </span>
                ) : recommendedPlan === 'basic' ? (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#38BDF8]/20 text-[#38BDF8] whitespace-nowrap shrink-0">
                    {t('planUnlocksHere')}
                  </span>
                ) : null}
              </div>

              <div className="space-y-1">
                {basicPlan.officialPriceLabel && (
                  <p className="flex flex-wrap items-baseline gap-1 text-xs text-rv-muted leading-snug">
                    <span>de</span>
                    <del
                      className="line-through decoration-rv-muted font-medium"
                      aria-label={`Preço oficial ${basicPlan.officialPriceLabel}`}
                    >
                      {basicPlan.officialPriceLabel}
                    </del>
                    <span>por</span>
                  </p>
                )}
                <p className="text-2xl font-extrabold tracking-tight text-rv-text leading-tight">
                  {basicPlan.priceLabel}
                </p>
                <p className="text-[11px] font-semibold text-rv-accent leading-snug">
                  {basicPlan.billingLabel} • {basicPlan.devicesLabel}
                </p>
                {basicPlan.launchBatchLabel && (
                  <p className="text-[11px] font-medium text-rv-muted leading-snug">
                    {basicPlan.launchBatchLabel}
                  </p>
                )}
              </div>

              <ul className="space-y-1.5 text-[11px] text-rv-text pt-1">
                {basicPlan.includedFeatures.map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-[#38BDF8] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{feat}</span>
                  </li>
                ))}
                {basicPlan.excludedFeatures.map((feat) => (
                  <li key={feat} className="flex items-start gap-2 text-rv-muted/85">
                    <Lock className="w-3 h-3 text-rv-muted shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            {!isAndroidApp && activePlan === 'free' && (
              <button
                type="button"
                disabled={purchasingTier !== null}
                onClick={() => void handleStartPurchase('basic')}
                data-testid="plan-checkout-basic-btn"
                className="w-full min-h-[42px] px-3 rounded-xl bg-rv-elevated border border-rv-accent/55 text-xs font-semibold text-rv-text hover:bg-rv-accent-soft/60 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
              >
                {purchasingTier === 'basic'
                  ? 'Processando...'
                  : distributionChannel === 'play_store'
                    ? 'Adquirir Basic • Google Play'
                    : `Adquirir Basic (${basicPlan.priceLabel})`}
              </button>
            )}
          </div>

          {/* 3. Plus — R$ 119,90 pagamento único (3 dispositivos) */}
          <div
            className={`rounded-2xl p-4 border flex flex-col justify-between gap-3 ${
              recommendedPlan === 'plus'
                ? 'bg-gradient-to-b from-[#0F766E]/25 to-[#0E1117] border-[#38BDF8] shadow-[0_0_28px_rgba(56,189,248,0.18)]'
                : 'bg-[#0E1117] border-[#0F766E]/60'
            }`}
            data-testid="plan-card-plus"
          >
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm font-bold text-white flex items-center gap-1.5 leading-snug">
                  <Crown className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
                  <span>{plusPlan.name}</span>
                </span>
                {activePlan === 'plus' ? (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#38BDF8]/20 text-[#38BDF8] whitespace-nowrap shrink-0">
                    {t('planCurrentBadge')}
                  </span>
                ) : (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-gradient-to-r from-[#0F766E] to-[#38BDF8] text-white whitespace-nowrap shrink-0">
                    Completo
                  </span>
                )}
              </div>

              <div className="space-y-1">
                <p className="flex flex-wrap items-baseline gap-1 text-xs text-[#CBD5E1] leading-snug">
                  <span>de</span>
                  <del
                    className="line-through decoration-[#CBD5E1] font-medium"
                    aria-label={`Preço oficial ${
                      basicUpgradeOffer
                        ? basicUpgradeOffer.officialPriceLabel
                        : plusPlan.officialPriceLabel
                    }`}
                  >
                    {basicUpgradeOffer
                      ? basicUpgradeOffer.officialPriceLabel
                      : plusPlan.officialPriceLabel}
                  </del>
                  <span>por</span>
                </p>
                <p className="text-2xl font-extrabold tracking-tight text-white leading-tight">
                  {basicUpgradeOffer ? basicUpgradeOffer.priceLabel : plusPlan.priceLabel}
                </p>
                <p className="text-[11px] font-semibold text-[#38BDF8] leading-snug">
                  {basicUpgradeOffer
                    ? `Upgrade Basic → Plus • ${basicUpgradeOffer.billingLabel} • ${plusPlan.devicesLabel}`
                    : `${plusPlan.billingLabel} • ${plusPlan.devicesLabel}`}
                </p>
                {!basicUpgradeOffer && plusPlan.launchBatchLabel && (
                  <p className="text-[11px] font-medium text-[#CBD5E1] leading-snug">
                    {plusPlan.launchBatchLabel}
                  </p>
                )}
              </div>

              <ul className="space-y-1.5 text-[11px] text-[#E2E8F0] pt-1">
                {plusPlan.includedFeatures.map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-[#38BDF8] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            {!isAndroidApp && activePlan !== 'plus' && (
              <button
                type="button"
                disabled={purchasingTier !== null}
                onClick={() => void handleStartPurchase(basicUpgradeOffer ? 'upgrade_plus' : 'plus')}
                data-testid="plan-checkout-plus-btn"
                className="w-full min-h-[42px] px-3 rounded-xl rv-brand-cta text-xs font-semibold active:scale-[0.98] transition-transform cursor-pointer disabled:opacity-60"
              >
                {purchasingTier === 'plus' || purchasingTier === 'upgrade_plus'
                  ? 'Processando...'
                  : distributionChannel === 'play_store'
                    ? basicUpgradeOffer
                      ? 'Upgrade Plus • Google Play'
                      : 'Adquirir Plus • Google Play'
                    : basicUpgradeOffer
                      ? `Upgrade para Plus (${basicUpgradeOffer.priceLabel})`
                      : `Adquirir Plus (${plusPlan.priceLabel})`}
              </button>
            )}
          </div>
        </div>

        {/* Google Play Store Compliance Notice (Android Native Mode) vs Web Checkout Legal Notice */}
        {isAndroidApp ? (
          <div
            data-testid="android-play-license-notice"
            className="rounded-2xl bg-rv-surface border border-rv-border p-4 text-center"
          >
            <p className="text-sm font-semibold text-rv-text">
              Gerencie sua licença pelo site oficial do RobVox.
            </p>
          </div>
        ) : (
          <p
            data-testid="plans-legal-checkout-notice"
            className="text-[11px] text-rv-muted text-center leading-relaxed px-2"
          >
            Pagamento único (Licença Perpétua). Ao adquirir, você concorda com os{' '}
            <button
              type="button"
              onClick={() => setLegalModalKind('terms')}
              className="font-semibold text-rv-text underline underline-offset-2 hover:text-rv-accent cursor-pointer"
            >
              Termos de Uso
            </button>
            ,{' '}
            <a
              href={PRIVACY_POLICY_ROUTE}
              onClick={(e) => handleSpaLinkClick(e, PRIVACY_POLICY_ROUTE, onClose)}
              className="font-semibold text-rv-text underline underline-offset-2 hover:text-rv-accent cursor-pointer"
            >
              Política de Privacidade
            </a>{' '}
            e garantia legal de 7 dias.
          </p>
        )}

        {/* Discreet Channel-Aware Checkout Feedback (Google Play notice or Web status) */}
        {purchaseNotice && (
          <div
            role="status"
            data-testid="plan-checkout-status-notice"
            data-provider={purchaseNotice.provider}
            data-status={purchaseNotice.status}
            className={`rounded-2xl border p-3.5 text-xs leading-relaxed flex flex-wrap items-center justify-between gap-2 ${
              purchaseNotice.ok
                ? 'bg-rv-accent-soft/75 border-rv-accent/50 text-rv-text'
                : 'bg-rv-surface border-rv-border text-rv-text'
            }`}
          >
            <p className="font-medium">{purchaseNotice.message}</p>
            {purchaseNotice.status === 'auth_required' && onOpenSubscriberLogin && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSubscriberLogin();
                }}
                className="min-h-[34px] px-3 rounded-xl bg-rv-accent text-rv-accent-contrast text-xs font-semibold cursor-pointer shrink-0"
              >
                Entrar na conta
              </button>
            )}
          </div>
        )}

        {/* Web-Only Continuity Card: Clean Desktop Web info on computers; Play Store transition on mobile Web */}
        {allowExternalWebFlows && !isDesktopDevice && (
          <div
            data-testid="plans-web-channel-section"
            className="p-3.5 rounded-2xl bg-rv-surface border border-rv-border space-y-2.5"
          >
            <div className="flex items-start gap-2.5">
              <Smartphone className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1 min-w-0">
                <p className="text-xs font-semibold text-rv-text">{t('plansWebPlayGuideTitle')}</p>
                <p className="text-[11px] text-rv-muted leading-relaxed">
                  {t('plansWebPlayGuideDesc')}
                </p>
              </div>
            </div>
            {DISTRIBUTION_CONFIG.playStoreAppPublished && DISTRIBUTION_CONFIG.playStoreUrl && (
              <a
                href={DISTRIBUTION_CONFIG.playStoreUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="plans-open-play-store-link"
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl bg-rv-elevated border border-rv-border text-xs font-semibold text-rv-text hover:bg-rv-hover"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                <span>{t('plansOpenPlayStoreBtn')}</span>
              </a>
            )}
          </div>
        )}

        {allowExternalWebFlows && isDesktopDevice && (
          <div
            data-testid="plans-desktop-web-section"
            className="p-3.5 rounded-2xl bg-rv-surface border border-rv-border flex items-start gap-2.5"
          >
            <Laptop className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-semibold text-rv-text">{t('plansDesktopWebTitle')}</p>
              <p className="text-[11px] text-rv-muted leading-relaxed">
                Use o RobVox no navegador ou no app instalado. Sua Licença Perpétua (pagamento único)
                acompanha sua conta com privacidade local dos seus PDFs.
              </p>
            </div>
          </div>
        )}

        {/* Channel-aware primary CTA (hidden on Android Play Store to avoid external billing cues) */}
        <div className="pt-1 space-y-2.5">
          {!isAndroidApp && (
            <div
              className="w-full min-h-[48px] px-4 rounded-2xl bg-gradient-to-r from-[#0F766E]/80 to-[#38BDF8]/80 text-white text-sm font-semibold flex items-center justify-center gap-2 opacity-95 select-none text-center"
              data-testid="plans-coming-soon-cta"
            >
              <Crown className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {basicUpgradeOffer
                  ? basicUpgradeOffer.ctaLabel
                  : distributionChannel === 'play_store'
                    ? 'Licença Perpétua (pagamento único) via Google Play'
                    : `${PERPETUAL_LICENSE_MODEL_LABEL} • Basic ${basicPlan.priceLabel} | Plus ${plusPlan.priceLabel}`}
              </span>
            </div>
          )}

          {/* Discreet footer actions */}
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pt-1">
            {onOpenSubscriberLogin && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSubscriberLogin();
                }}
                data-testid="plans-subscriber-login-btn"
                className="inline-flex items-center gap-1.5 min-h-[36px] px-2 text-xs font-semibold text-rv-accent hover:underline cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{t('subscriberLoginLinkBtn')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setLegalModalKind('terms')}
              data-testid="plans-open-terms-btn"
              className="inline-flex items-center gap-1.5 min-h-[36px] px-2 text-xs font-semibold text-rv-muted hover:text-rv-text hover:underline cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 shrink-0 text-rv-accent" aria-hidden="true" />
              <span>Termos de Uso e Reembolso</span>
            </button>

            <a
              href={PRIVACY_POLICY_ROUTE}
              onClick={(e) => handleSpaLinkClick(e, PRIVACY_POLICY_ROUTE, onClose)}
              data-testid="plans-open-privacy-btn"
              className="inline-flex items-center gap-1.5 min-h-[36px] px-2 text-xs font-semibold text-rv-muted hover:text-rv-text hover:underline cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-rv-accent" aria-hidden="true" />
              <span>Política de Privacidade</span>
            </a>
          </div>

          <button
            type="button"
            onClick={onClose}
            data-testid="plus-limit-close-btn"
            className="w-full min-h-[44px] rounded-2xl bg-rv-surface border border-rv-border text-sm font-semibold text-rv-text hover:bg-rv-bg active:scale-[0.98] transition-all cursor-pointer"
          >
            {t('commonBack')}
          </button>

          <p className="text-[10px] text-center text-rv-muted/80 pt-1">
            RobVox • {DEVELOPER_IDENTITY}
          </p>
        </div>
      </div>
    </BottomSheet>
    <LegalDocumentModal
      kind={legalModalKind}
      onClose={() => setLegalModalKind(null)}
    />
    </>
  );
}
