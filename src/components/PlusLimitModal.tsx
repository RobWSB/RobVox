/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import { useState } from 'react';
import {
  Check,
  Crown,
  ExternalLink,
  KeyRound,
  Laptop,
  Lock,
  Mail,
  Smartphone,
  Sparkles,
  Star,
} from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { RobVoxLogo } from './RobVoxLogo';
import { useI18n } from '../contexts/I18nContext';
import { getRequiredPlanForFeature, type CommercialFeatureId } from '../services/planManager';
import type { CommercialPlanId } from '../config/planConfig';
import {
  DISTRIBUTION_CONFIG,
  shouldAllowExternalWebCheckout,
  type DistributionChannel,
} from '../config/distributionConfig';
import type { TranslationDictionary } from '../utils/i18n';

interface PlusLimitModalProps {
  open: boolean;
  onClose: () => void;
  activePlan?: CommercialPlanId;
  highlightedFeature?: CommercialFeatureId | null;
  distributionChannel?: DistributionChannel;
  isDesktopDevice?: boolean;
  customBannerText?: string | null;
  onOpenBetaActivation?: () => void;
  onOpenSubscriberLogin?: () => void;
  onActivateCode?: (
    rawCode: string
  ) => Promise<{ ok: boolean; status: 'activated' | 'confirm-required' | 'error'; message: string }>;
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
  onOpenBetaActivation,
  onOpenSubscriberLogin,
  onActivateCode,
}: PlusLimitModalProps) {
  const { t } = useI18n();
  const [codeInput, setCodeInput] = useState('');
  const [activatingCode, setActivatingCode] = useState(false);
  const [codeFeedback, setCodeFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const handleSubmitCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onActivateCode || !codeInput.trim() || activatingCode) return;
    setActivatingCode(true);
    setCodeFeedback(null);
    const res = await onActivateCode(codeInput);
    setActivatingCode(false);
    if (res.ok && res.status === 'activated') {
      setCodeInput('');
      setCodeFeedback({ type: 'success', message: res.message });
    } else if (res.ok && res.status === 'confirm-required') {
      setCodeFeedback(null);
    } else {
      setCodeFeedback({ type: 'error', message: res.message });
    }
  };

  const recommendedPlan = highlightedFeature
    ? getRequiredPlanForFeature(highlightedFeature)
    : 'plus';
  const featureBanner =
    customBannerText ?? (highlightedFeature ? t(FEATURE_REASON_KEY[highlightedFeature]) : null);
  const allowExternalWebFlows = shouldAllowExternalWebCheckout(distributionChannel);

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={t('plansModalTitle')}
      subtitle={t('plansModalSubtitle')}
      maxWidthClass="md:max-w-3xl"
      zIndexClass="z-[70]"
    >
      <div
        className="space-y-4"
        data-testid="plus-limit-modal"
        data-channel={distributionChannel}
        data-desktop={isDesktopDevice ? 'true' : 'false'}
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
          <RobVoxLogo size={46} className="shrink-0 rounded-xl shadow-md" />
          <div className="min-w-0 relative">
            <h4 className="text-sm font-bold text-white leading-snug">
              {t('plansHeroHeading')}
            </h4>
            <p
              className="text-xs text-[#94A3B8] mt-0.5 leading-relaxed"
              data-testid="plans-hero-banner-text"
            >
              {featureBanner ?? t('plansHeroSubheading')}
            </p>
          </div>
        </div>

        {/* 3-Plan Comparison Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {/* 1. Plano Free */}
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
                <span className="text-sm font-bold text-rv-text leading-snug">{t('planFreeName')}</span>
                {activePlan === 'free' && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-rv-accent-soft text-rv-accent whitespace-nowrap shrink-0">
                    {t('planCurrentBadge')}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-rv-muted leading-snug">{t('planFreeTagline')}</p>
              <ul className="space-y-1.5 text-[11px] text-rv-text pt-1">
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-rv-muted shrink-0 mt-0.5" />
                  <span>{t('planFreeFeat1')}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-rv-muted shrink-0 mt-0.5" />
                  <span>{t('planFreeFeat2')}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-rv-muted shrink-0 mt-0.5" />
                  <span>{t('planFreeFeat3')}</span>
                </li>
              </ul>
            </div>
          </div>

          {/* 2. Plano Básico Mensal */}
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
                  <Star className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                  <span>{t('planBasicName')}</span>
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
              <p className="text-[11px] text-rv-muted leading-snug">{t('planBasicTagline')}</p>
              <ul className="space-y-1.5 text-[11px] text-rv-text pt-1">
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-[#38BDF8] shrink-0 mt-0.5" />
                  <span>{t('planBasicFeat1')}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-[#38BDF8] shrink-0 mt-0.5" />
                  <span>{t('planBasicFeat2')}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-[#38BDF8] shrink-0 mt-0.5" />
                  <span>{t('planBasicFeat3')}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-[#38BDF8] shrink-0 mt-0.5" />
                  <span>{t('planBasicFeat4')}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-[#38BDF8] shrink-0 mt-0.5" />
                  <span>{t('planBasicFeat5')}</span>
                </li>
              </ul>
            </div>
          </div>

          {/* 3. Plano Plus Mensal */}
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
                  <Crown className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                  <span>{t('planPlusName')}</span>
                </span>
                {activePlan === 'plus' ? (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#38BDF8]/20 text-[#38BDF8] whitespace-nowrap shrink-0">
                    {t('planCurrentBadge')}
                  </span>
                ) : (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-gradient-to-r from-[#0F766E] to-[#38BDF8] text-white whitespace-nowrap shrink-0">
                    {t('planCompleteBadge')}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#94A3B8] leading-snug">{t('planPlusTagline')}</p>
              <ul className="space-y-1.5 text-[11px] text-[#E2E8F0] pt-1">
                <li className="flex items-start gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-[#38BDF8] shrink-0 mt-0.5" />
                  <span>{t('planPlusFeat1')}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-[#38BDF8] shrink-0 mt-0.5" />
                  <span>{t('planPlusFeat2')}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-[#38BDF8] shrink-0 mt-0.5" />
                  <span>{t('planPlusFeat3')}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-[#38BDF8] shrink-0 mt-0.5" />
                  <span>{t('planPlusFeat4')}</span>
                </li>
              </ul>
            </div>
          </div>
        </div>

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
                {t('plansDesktopWebDesc')}
              </p>
            </div>
          </div>
        )}

        {/* Inline License / Code Activation ("Ativar Licença / Código") */}
        {onActivateCode && (
          <div
            data-testid="plans-activate-code-section"
            className="p-3.5 rounded-2xl bg-rv-surface border border-rv-border space-y-2.5"
          >
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#38BDF8] shrink-0" aria-hidden="true" />
              <p className="text-xs font-semibold text-rv-text">Ativar Licença / Código</p>
            </div>
            <form
              onSubmit={(e) => void handleSubmitCode(e)}
              className="flex items-center gap-2"
              data-testid="plans-activate-code-form"
            >
              <input
                type="text"
                value={codeInput}
                onChange={(e) => {
                  setCodeInput(e.target.value.toUpperCase());
                  setCodeFeedback(null);
                }}
                placeholder="RVX-BAS-... / RVX-PLS-... / Código Beta"
                autoComplete="off"
                spellCheck={false}
                data-testid="plans-activate-code-input"
                className="flex-1 min-w-0 min-h-[42px] px-3.5 rounded-xl bg-rv-elevated border border-rv-border text-xs font-mono tracking-wider text-rv-text placeholder:text-rv-muted focus:border-rv-accent focus:outline-none"
              />
              <button
                type="submit"
                disabled={activatingCode || !codeInput.trim()}
                data-testid="plans-activate-code-submit"
                className="min-h-[42px] px-4 rounded-xl rv-brand-cta text-xs font-semibold active:scale-95 transition-transform cursor-pointer disabled:opacity-50 shrink-0"
              >
                {activatingCode ? 'Validando...' : 'Ativar'}
              </button>
            </form>
            {codeFeedback && (
              <p
                role={codeFeedback.type === 'error' ? 'alert' : 'status'}
                data-testid="plans-activate-code-feedback"
                className={`text-xs px-3 py-2 rounded-xl border ${
                  codeFeedback.type === 'success'
                    ? 'bg-rv-accent-soft/70 text-rv-text border-rv-accent/40'
                    : 'bg-rv-danger-soft text-rv-danger border-rv-danger/30'
                }`}
              >
                {codeFeedback.message}
              </p>
            )}
          </div>
        )}

        {/* Channel-aware primary CTA (Play Billing locked in Play Store; Web Checkout locked on Web) */}
        <div className="pt-1 space-y-2.5">
          <div
            className="w-full min-h-[48px] px-4 rounded-2xl bg-gradient-to-r from-[#0F766E]/80 to-[#38BDF8]/80 text-white text-sm font-semibold flex items-center justify-center gap-2 opacity-90 select-none"
            data-testid="plans-coming-soon-cta"
          >
            <Lock className="w-4 h-4 shrink-0" />
            {distributionChannel === 'play_store'
              ? t('plansPlayBillingSoonCta')
              : t('plansComingSoonCta')}
          </div>

          {/* Discreet footer actions: Already a subscriber + Beta Tester activation */}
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

            {onOpenBetaActivation && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenBetaActivation();
                }}
                data-testid="plans-activate-beta-btn"
                className="inline-flex items-center gap-1.5 min-h-[36px] px-2 text-xs font-semibold text-rv-muted hover:text-rv-text hover:underline cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{t('betaOpenBtn')}</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            data-testid="plus-limit-close-btn"
            className="w-full min-h-[44px] rounded-2xl bg-rv-surface border border-rv-border text-sm font-semibold text-rv-text hover:bg-rv-bg active:scale-[0.98] transition-all cursor-pointer"
          >
            {t('commonBack')}
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
