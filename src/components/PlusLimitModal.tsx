/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import { Check, Crown, Lock, Sparkles, Star } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { RobVoxLogo } from './RobVoxLogo';
import { useI18n } from '../contexts/I18nContext';
import { getRequiredPlanForFeature, type CommercialFeatureId } from '../services/planManager';
import type { CommercialPlanId } from '../config/planConfig';
import type { TranslationDictionary } from '../utils/i18n';

interface PlusLimitModalProps {
  open: boolean;
  onClose: () => void;
  activePlan?: CommercialPlanId;
  highlightedFeature?: CommercialFeatureId | null;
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
}: PlusLimitModalProps) {
  const { t } = useI18n();
  const recommendedPlan = highlightedFeature
    ? getRequiredPlanForFeature(highlightedFeature)
    : 'plus';
  const featureBanner = highlightedFeature ? t(FEATURE_REASON_KEY[highlightedFeature]) : null;

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={t('plansModalTitle')}
      subtitle={t('plansModalSubtitle')}
      maxWidthClass="md:max-w-3xl"
      zIndexClass="z-[70]"
    >
      <div className="space-y-4" data-testid="plus-limit-modal">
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
            <p className="text-xs text-[#94A3B8] mt-0.5 leading-relaxed">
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

        {/* Coming-soon subscription footer & Back CTA */}
        <div className="pt-1 space-y-2.5">
          <div
            className="w-full min-h-[48px] px-4 rounded-2xl bg-gradient-to-r from-[#0F766E]/80 to-[#38BDF8]/80 text-white text-sm font-semibold flex items-center justify-center gap-2 opacity-90 select-none"
            data-testid="plans-coming-soon-cta"
          >
            <Lock className="w-4 h-4 shrink-0" />
            {t('plansComingSoonCta')}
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
