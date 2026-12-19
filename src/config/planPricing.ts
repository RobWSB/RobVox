import type { FeatureKey, LicenseTier } from './features';

export interface PerpetualPlanSpec {
  readonly id: LicenseTier;
  readonly name: string;
  readonly officialPriceLabel?: string;
  readonly priceLabel: string;
  readonly billingLabel: string;
  readonly devicesLabel: string;
  readonly launchBatchLabel?: string;
  readonly maxDevices: number;
  readonly tagline: string;
  readonly includedFeatures: readonly string[];
  readonly excludedFeatures: readonly string[];
}

export interface BasicToPlusUpgradeSpec {
  readonly fromTier: 'basic';
  readonly toTier: 'plus';
  readonly title: string;
  readonly officialPriceLabel: string;
  readonly priceLabel: string;
  readonly billingLabel: string;
  readonly devicesTransitionLabel: string;
  readonly ctaLabel: string;
  readonly summary: string;
}

export const PERPETUAL_LICENSE_MODEL_LABEL = 'Licença Perpétua (pagamento único)' as const;

export const LAUNCH_BATCH_LABEL =
  'Lote de lançamento • 100 licenças Basic e 100 Plus' as const;

export const UNLIMITED_LOCAL_LIBRARY_LABEL =
  'Acervo local ilimitado (no armazenamento do seu aparelho)' as const;

export const PERPETUAL_PLANS: Record<LicenseTier, PerpetualPlanSpec> = Object.freeze({
  free: Object.freeze({
    id: 'free',
    name: 'Free',
    priceLabel: 'R$ 0',
    billingLabel: 'Gratuito',
    devicesLabel: '1 dispositivo',
    maxDevices: 1,
    tagline: 'Para conhecer a leitura e a narração do RobVox',
    includedFeatures: Object.freeze([
      'Acervo limitado (até 3 PDFs no aparelho)',
      'Leitura TTS básica (com limite diário)',
      'Layout automático básico em múltiplas colunas',
      'Amostra rápida do Modo de Leitura 3D',
    ]),
    excludedFeatures: Object.freeze([
      'Sem omissão de citações sobrescritas',
      'Sem extração de figuras inline',
      'Sem pastas personalizadas',
      'Sem personalização de cor/tema',
      'Sem câmera/capturas',
    ]),
  }),
  basic: Object.freeze({
    id: 'basic',
    name: 'Basic',
    officialPriceLabel: 'R$ 69,90',
    priceLabel: 'R$ 49,90',
    billingLabel: 'pagamento único',
    devicesLabel: '1 dispositivo',
    launchBatchLabel: 'Primeiras 100 licenças',
    maxDevices: 1,
    tagline: 'Licença Perpétua para leitura e narração diárias',
    includedFeatures: Object.freeze([
      UNLIMITED_LOCAL_LIBRARY_LABEL,
      'Leitura TTS offline-first ilimitada',
      'Layout completo em múltiplas colunas',
      'Omissão de citações sobrescritas ativada',
      'Pastas e subpastas personalizadas para organizar arquivos',
    ]),
    excludedFeatures: Object.freeze([
      'Sem Modo de Leitura 3D',
      'Sem extração completa de figuras inline',
      'Sem personalização de cor/tema',
      'Sem câmera/capturas',
    ]),
  }),
  plus: Object.freeze({
    id: 'plus',
    name: 'Plus',
    officialPriceLabel: 'R$ 119,90',
    priceLabel: 'R$ 89,90',
    billingLabel: 'pagamento único',
    devicesLabel: '3 dispositivos',
    launchBatchLabel: 'Primeiras 100 licenças',
    maxDevices: 3,
    tagline: 'Experiência completa e definitiva em até 3 dispositivos',
    includedFeatures: Object.freeze([
      'Tudo do plano Basic incluído',
      `${UNLIMITED_LOCAL_LIBRARY_LABEL} em até 3 dispositivos`,
      'Extração completa de figuras inline',
      'Modo de Leitura 3D completo ativado',
      'Personalização completa da cor do app (gradiente/matiz e seletor)',
      'Câmera e aba exclusiva "Capturas" integrada ao RobVox',
      'Acesso a futuros recursos offline premium',
    ]),
    excludedFeatures: Object.freeze([]),
  }),
});

export const BASIC_TO_PLUS_UPGRADE: BasicToPlusUpgradeSpec = Object.freeze({
  fromTier: 'basic',
  toTier: 'plus',
  title: 'Upgrade Basic → Plus',
  officialPriceLabel: 'R$ 50,00',
  priceLabel: 'R$ 40,00',
  billingLabel: 'pagamento único',
  devicesTransitionLabel: 'Expande de 1 para 3 dispositivos',
  ctaLabel: 'Fazer upgrade para o Plus — de R$ 50,00 por R$ 40,00 (pagamento único)',
  summary:
    'Você já possui o plano Basic. No lote de lançamento, faça upgrade para o Plus de R$ 50,00 por R$ 40,00 (pagamento único), expandindo de 1 para 3 dispositivos e liberando Modo de Leitura 3D, extração de figuras inline, cor personalizada e aba Capturas.',
});

/**
 * Returns the promotional Basic → Plus upgrade offer ONLY when the user currently holds the `basic` tier.
 */
export function getAvailableUpgradeOffer(
  activeTier: LicenseTier
): BasicToPlusUpgradeSpec | null {
  return activeTier === 'basic' ? BASIC_TO_PLUS_UPGRADE : null;
}

/**
 * Returns the primary upgrade CTA copy for locked features,
 * differentiating Basic-unlockable features (`custom_folders`) and Plus-exclusive features.
 */
export function getUpgradeModalCtaLabel(tier: LicenseTier, feature?: FeatureKey | null): string {
  if (feature === 'custom_folders' && tier === 'free') {
    return 'Ver planos Basic (R$ 49,90) e Plus (R$ 89,90)';
  }
  if (tier === 'basic') {
    return 'Fazer upgrade para o Plus — R$ 40,00 (pagamento único)';
  }
  return 'Adquirir Plus (R$ 89,90) ou ver planos';
}

export function getUpgradeModalSubtitle(tier: LicenseTier, feature?: FeatureKey | null): string {
  if (feature === 'custom_folders' && tier === 'free') {
    return 'Recurso disponível nos planos Basic e Plus — Licença Perpétua (pagamento único) no lote de lançamento: Basic de R$ 69,90 por R$ 49,90 (1 disp.) ou Plus de R$ 119,90 por R$ 89,90 (3 disp.).';
  }
  if (tier === 'basic') {
    return 'Recurso exclusivo do Plus. Como você já é Basic, faça upgrade no lançamento por R$ 40,00 (valor cheio R$ 50,00 — pagamento único), expandindo de 1 para 3 dispositivos.';
  }
  return 'Recurso exclusivo do RobVox Plus — Licença Perpétua (pagamento único) no lote de lançamento: Basic de R$ 69,90 por R$ 49,90 (1 disp.) ou Plus de R$ 119,90 por R$ 89,90 (3 disp.).';
}
