import { Crown, Sparkles } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import type { FeatureKey, LicenseTier } from '../config/features';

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
  reading_3d: {
    title: 'Modo Leitura 3D',
    description:
      'Reorganiza automaticamente colunas, remove cabeçalhos/rodapés e oferece virada de página 3D com Leitura Limpa.',
  },
  inline_figures: {
    title: 'Figuras e Tabelas na Leitura',
    description:
      'Recorta figuras, gráficos e tabelas do PDF original sob demanda com zoom instantâneo dentro do leitor.',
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
};

export function getUpgradeCtaLabel(tier: LicenseTier): string {
  return tier === 'basic'
    ? 'Fazer upgrade para o Plus pagando a diferença'
    : 'Conhecer planos Básico e Plus';
}

export function getUpgradeSubtitle(tier: LicenseTier): string {
  return tier === 'basic'
    ? 'Você já está no plano Básico — atualize para o Plus pagando apenas a diferença.'
    : 'Recurso exclusivo do plano RobVox Plus. Conheça os planos Básico e Plus para desbloquear.';
}

/**
 * Discreet "Plus" badge shown on controls restricted to the Plus tier.
 */
export function PlusBadge({ className = '' }: { className?: string }) {
  return (
    <span
      data-testid="plus-feature-badge"
      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-[#38BDF8]/15 border border-[#38BDF8]/35 text-[#38BDF8] text-[9px] font-bold uppercase tracking-wide leading-none shrink-0 ${className}`}
    >
      <Crown className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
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
  const ctaLabel = getUpgradeCtaLabel(tier);
  const subtitle = getUpgradeSubtitle(tier);

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={meta.title}
      subtitle="Recurso exclusivo RobVox Plus"
      maxWidthClass="md:max-w-md"
      zIndexClass="z-[72]"
    >
      <div className="space-y-4" data-testid="feature-upgrade-modal" data-tier={tier}>
        <div className="rounded-2xl bg-rv-surface border border-rv-border p-4 space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-rv-accent">
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Plano atual: {tier === 'basic' ? 'Básico' : tier === 'plus' ? 'Plus' : 'Free'}</span>
          </div>
          <p className="text-sm text-rv-text leading-relaxed">{meta.description}</p>
          <p className="text-xs text-rv-muted leading-relaxed">{subtitle}</p>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            data-testid="feature-upgrade-cta"
            onClick={() => {
              onClose();
              onProceedToPlans();
            }}
            className="w-full min-h-[44px] px-4 rounded-2xl rv-brand-cta text-sm font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer"
          >
            <Crown className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{ctaLabel}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[42px] px-4 rounded-2xl bg-rv-surface border border-rv-border text-xs font-semibold text-rv-muted hover:text-rv-text hover:bg-rv-hover transition-colors cursor-pointer"
          >
            Agora não
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
