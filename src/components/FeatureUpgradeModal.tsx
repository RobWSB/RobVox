import { Crown, Lock, Sparkles } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import type { FeatureKey, LicenseTier } from '../config/features';
import {
  BASIC_TO_PLUS_UPGRADE,
  LAUNCH_BATCH_LABEL,
  PERPETUAL_LICENSE_MODEL_LABEL,
  PERPETUAL_PLANS,
  getUpgradeModalCtaLabel,
  getUpgradeModalSubtitle,
} from '../config/planPricing';
import { isAndroidNativeApp } from '../config.js';

interface FeatureMeta {
  title: string;
  description: string;
}

const FEATURE_META: Record<FeatureKey, FeatureMeta> = {
  pdf_offline: {
    title: 'Leitura de PDF Offline',
    description: 'Abra e leia seus arquivos PDF diretamente no aparelho mesmo sem internet.',
  },
  tts_sanitized: {
    title: 'Narração com Texto Limpo',
    description: 'Ouça seus PDFs com limpeza automática de hifenizações e pausas naturais.',
  },
  custom_folders: {
    title: 'Pastas e Subpastas Personalizadas',
    description:
      'Crie pastas e subpastas personalizadas na sua biblioteca e organize seus PDFs offline do seu jeito — sem limites no acervo local.',
  },
  reading_3d: {
    title: 'Modo de Leitura 3D',
    description:
      'Reorganiza automaticamente colunas, remove cabeçalhos/rodapés e oferece virada de página 3D com Leitura Fluida.',
  },
  inline_figures: {
    title: 'Extração de Figuras Inline',
    description:
      'Recorta figuras, gráficos e tabelas do PDF original sob demanda com zoom instantâneo dentro do leitor.',
  },
  custom_accent_color: {
    title: 'Cor Personalizada do Aplicativo',
    description:
      'Escolha a cor principal do RobVox em tempo real com barra de gradiente/matiz, seletor de cor e presets, preservando contraste e legibilidade.',
  },
  captures_camera: {
    title: 'Câmera e Aba "Capturas"',
    description:
      'Fotografe quadros de aula, slides e anotações de estudo em uma pasta isolada dos seus PDFs, com visualização, pastas próprias e exportação livre das fotos.',
  },
  custom_dictionary: {
    title: 'Dicionário e Glossário Personalizado',
    description:
      'Salve termos técnicos, notas de estudo e pronúncias personalizadas para cada documento.',
  },
  multi_bookmarks: {
    title: 'Múltiplos Marcadores e Notas',
    description:
      'Destaque trechos importantes, organize múltiplas anotações por página e navegue entre elas rapidamente.',
  },
  audio_export: {
    title: 'Exportação de Áudio Offline',
    description:
      'Salve capítulos e páginas narradas para ouvir offline quando quiser, sem depender da tela aberta.',
  },
  scientific_search: {
    title: 'Modo Pesquisa Científica',
    description:
      'Pesquise artigos no PubMed, Revisões Cochrane, OpenAlex, Europe PMC, SciELO e PEDro, ouça resumos com voz neural e salve PDFs em Acesso Aberto no cofre offline.',
  },
  public_library_tts: {
    title: 'Narração da Biblioteca',
    description:
      'Você pode baixar e ler os livros da Biblioteca Pública normalmente no plano Básico, mas a narração em áudio (TTS) dos acervos da biblioteca é exclusiva do Plano Plus.',
  },
};

export function getUpgradeCtaLabel(tier: LicenseTier, feature?: FeatureKey | null): string {
  return getUpgradeModalCtaLabel(tier, feature);
}

export function getUpgradeSubtitle(tier: LicenseTier, feature?: FeatureKey | null): string {
  return getUpgradeModalSubtitle(tier, feature);
}

/**
 * Discreet lock + "Plus" badge shown on controls restricted to the Plus tier
 * (e.g. Modo de Leitura 3D and Extração de Figuras Inline).
 */
export function PlusBadge({ className = '' }: { className?: string }) {
  return (
    <span
      data-testid="plus-feature-badge"
      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-rv-accent-soft border border-rv-accent/35 text-rv-accent text-[9px] font-bold uppercase tracking-wide leading-none shrink-0 ${className}`}
    >
      <Lock className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
      <span>Plus</span>
    </span>
  );
}

interface FeatureUpgradeModalProps {
  open: boolean;
  feature: FeatureKey | null;
  tier: LicenseTier;
  onClose: () => void;
  onProceedToPlans: () => void;
}

export function FeatureUpgradeModal({
  open,
  feature,
  tier,
  onClose,
  onProceedToPlans,
}: FeatureUpgradeModalProps) {
  const meta = feature ? FEATURE_META[feature] : FEATURE_META.reading_3d;
  const ctaLabel = getUpgradeCtaLabel(tier, feature);
  const subtitle = getUpgradeSubtitle(tier, feature);
  const isBasicEligible = feature === 'custom_folders';
  const isAndroidApp = isAndroidNativeApp();

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={meta.title}
      subtitle={`${isBasicEligible ? 'Disponível nos planos Basic e Plus' : 'Recurso exclusivo Plus'} • ${PERPETUAL_LICENSE_MODEL_LABEL}`}
      maxWidthClass="md:max-w-md"
      zIndexClass="z-[90]"
    >
      <div className="space-y-4" data-testid="feature-upgrade-modal" data-tier={tier}>
        <div className="rounded-2xl bg-rv-surface border border-rv-border p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rv-accent">
              <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Plano atual: {tier === 'basic' ? 'Basic (1 dispositivo)' : tier === 'plus' ? 'Plus (3 dispositivos)' : 'Free (1 dispositivo)'}</span>
            </span>
            {!isAndroidApp && (
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-rv-accent-soft text-rv-accent border border-rv-accent/30">
                Pagamento único
              </span>
            )}
          </div>
          <p className="text-sm text-rv-text leading-relaxed">{meta.description}</p>

          {isAndroidApp ? (
            <div
              data-testid="android-play-license-notice"
              className="rounded-xl bg-rv-elevated border border-rv-border p-3 text-center"
            >
              <p className="text-xs font-semibold text-rv-text">
                Gerencie sua licença pelo site oficial do RobVox.
              </p>
            </div>
          ) : (
            <>
              <p className="text-xs text-rv-muted leading-relaxed">{subtitle}</p>
              <p className="text-[11px] font-semibold text-rv-accent">{LAUNCH_BATCH_LABEL}</p>

              {tier === 'basic' ? (
                <div
                  data-testid="feature-modal-basic-upgrade-box"
                  className="rounded-xl bg-rv-accent-soft border border-rv-accent/35 p-3 space-y-1"
                >
                  <p className="text-xs font-bold text-rv-text flex flex-wrap items-baseline gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-rv-accent shrink-0 self-center" aria-hidden="true" />
                    <span>{BASIC_TO_PLUS_UPGRADE.title}:</span>
                    <span className="font-normal text-rv-muted">de</span>
                    <del className="font-normal text-rv-muted line-through">
                      {BASIC_TO_PLUS_UPGRADE.officialPriceLabel}
                    </del>
                    <span className="font-normal text-rv-muted">por</span>
                    <span className="text-rv-accent font-extrabold">
                      {BASIC_TO_PLUS_UPGRADE.priceLabel}
                    </span>
                    <span className="font-semibold">— {BASIC_TO_PLUS_UPGRADE.billingLabel}</span>
                  </p>
                  <p className="text-[11px] text-rv-muted">
                    {BASIC_TO_PLUS_UPGRADE.devicesTransitionLabel} e libera todos os recursos Plus.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px]">
                  <div className="rounded-xl bg-rv-elevated border border-rv-border p-2.5 space-y-0.5">
                    <p className="font-bold text-rv-text">Basic</p>
                    <p className="flex flex-wrap items-baseline gap-1">
                      <span className="text-rv-muted">de</span>
                      <del className="text-rv-muted line-through">
                        {PERPETUAL_PLANS.basic.officialPriceLabel}
                      </del>
                      <span className="text-rv-muted">por</span>
                      <strong className="text-sm font-extrabold text-rv-text">
                        {PERPETUAL_PLANS.basic.priceLabel}
                      </strong>
                    </p>
                    <p className="text-rv-muted">Pagamento único • 1 disp. • 100 licenças</p>
                  </div>
                  <div className="rounded-xl bg-rv-accent-soft border border-rv-accent/40 p-2.5 space-y-0.5">
                    <p className="font-bold text-rv-text">Plus</p>
                    <p className="flex flex-wrap items-baseline gap-1">
                      <span className="text-rv-muted">de</span>
                      <del className="text-rv-muted line-through">
                        {PERPETUAL_PLANS.plus.officialPriceLabel}
                      </del>
                      <span className="text-rv-muted">por</span>
                      <strong className="text-sm font-extrabold text-rv-accent">
                        {PERPETUAL_PLANS.plus.priceLabel}
                      </strong>
                    </p>
                    <p className="text-rv-accent font-medium">Pagamento único • 3 disp. • 100 licenças</p>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex flex-col gap-2">
          {!isAndroidApp && (
            <button
              type="button"
              data-testid="feature-upgrade-cta"
              onClick={() => {
                onClose();
                onProceedToPlans();
              }}
              className="w-full min-h-[46px] px-4 rounded-2xl rv-brand-cta text-sm font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer touch-manipulation"
            >
              <Crown className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{ctaLabel}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[42px] px-4 rounded-2xl bg-rv-surface border border-rv-border text-xs font-semibold text-rv-muted hover:text-rv-text hover:bg-rv-hover transition-colors cursor-pointer touch-manipulation"
          >
            {isAndroidApp ? 'Fechar' : 'Agora não'}
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
