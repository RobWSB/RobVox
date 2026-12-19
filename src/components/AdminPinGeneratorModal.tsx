/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 RWSB Ecossistema de Soluções Inteligentes. Todos os direitos reservados.
 *
 * Secret Admin Mini-Generator (triggered by 7 consecutive taps on app version in Profile,
 * protected by PBKDF2-SHA256 Owner credentials stored in the local encrypted vault — zero hardcoded PINs):
 * - Tab 1: "Licenças Online (3 Dispositivos)" -> delegates to server-verified Supabase RPC (`admin_create_license`)
 * - Tab 2: "Códigos Beta Offline" -> generates RVX-B15-XXXX, RVX-B30-XXXX, RVX-VIP-XXXX, RVX-DEV-XXXX
 */

import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Laptop,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tablet,
} from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import {
  generateOfflineBetaCode,
  type LicenseRecordRow,
  type OfflineBetaKind,
  type OnlineLicensePlan,
} from '../utils/licenseLogic';
import {
  createOnlineLicenseInSupabase,
  listOnlineLicensesFromSupabase,
  verifyServerAdminAccess,
} from '../services/licenseService';
import { PLAN_CONFIG } from '../config/planConfig';

interface AdminPinGeneratorModalProps {
  open: boolean;
  onClose: () => void;
  currentDeviceSerial: string;
}

type AdminTab = 'online' | 'offline';

interface GeneratedOfflineItem {
  id: string;
  code: string;
  label: string;
  targetSerial?: string;
}

export function AdminPinGeneratorModal({
  open,
  onClose,
  currentDeviceSerial,
}: AdminPinGeneratorModalProps) {
  const [unlocked, setUnlocked] = useState(false);
  const [adminEmail, setAdminEmail] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [verifyingAuth, setVerifyingAuth] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminTab>('online');

  // Online Licenses Tab state
  const [selectedPlan, setSelectedPlan] = useState<OnlineLicensePlan>('plus');
  const [creatingOnline, setCreatingOnline] = useState(false);
  const [loadingOnlineList, setLoadingOnlineList] = useState(false);
  const [onlineLicenses, setOnlineLicenses] = useState<LicenseRecordRow[]>([]);
  const [lastCreatedKey, setLastCreatedKey] = useState<string | null>(null);
  const [onlineError, setOnlineError] = useState<string | null>(null);

  // Offline Beta Codes Tab state (DEV-only alongside server admin auth)
  const allowOfflineBetaTab = PLAN_CONFIG.allowLocalOwnerSetup;
  const [devTargetSerial, setDevTargetSerial] = useState(currentDeviceSerial);
  const [generatedOfflineCodes, setGeneratedOfflineCodes] = useState<GeneratedOfflineItem[]>([]);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const verifyAdminSession = useCallback(async () => {
    setVerifyingAuth(true);
    setAuthError(null);
    try {
      const check = await verifyServerAdminAccess();
      if (!check.ok) {
        setUnlocked(false);
        setAdminEmail(null);
        setAuthError(
          check.error ||
            'Acesso administrativo bloqueado pelo servidor. Entre com uma conta administradora autorizada.'
        );
        return;
      }
      setAdminEmail(check.email ?? null);
      setUnlocked(true);
    } finally {
      setVerifyingAuth(false);
    }
  }, []);

  useEffect(() => {
    if (!open) {
      setAuthError(null);
      setUnlocked(false);
      setAdminEmail(null);
      setOnlineError(null);
      setActiveTab('online');
      return;
    }

    setDevTargetSerial(currentDeviceSerial);
    void verifyAdminSession();
  }, [open, currentDeviceSerial, verifyAdminSession]);

  const loadLicenses = useCallback(async () => {
    setLoadingOnlineList(true);
    setOnlineError(null);
    const res = await listOnlineLicensesFromSupabase(30);
    setLoadingOnlineList(false);
    if (!res.ok) {
      setOnlineError(res.error || 'Não foi possível carregar as licenças do Supabase.');
      return;
    }
    setOnlineLicenses(res.rows);
  }, []);

  useEffect(() => {
    if (open && unlocked && activeTab === 'online') {
      void loadLicenses();
    }
  }, [open, unlocked, activeTab, loadLicenses]);

  const handleCopy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedCode(value);
      window.setTimeout(() => {
        setCopiedCode((prev) => (prev === value ? null : prev));
      }, 2000);
    } catch {
      // Ignore clipboard restriction
    }
  };

  const handleGenerateOnlineLicense = async () => {
    setCreatingOnline(true);
    setOnlineError(null);
    const res = await createOnlineLicenseInSupabase(selectedPlan);
    setCreatingOnline(false);
    if (!res.ok || !res.row) {
      setOnlineError(res.error || 'Falha ao gerar licença online.');
      return;
    }
    setLastCreatedKey(res.row.license_key);
    setOnlineLicenses((prev) => [res.row!, ...prev.filter((r) => r.license_key !== res.row!.license_key)]);
  };

  const handleGenerateOffline = (kind: OfflineBetaKind) => {
    if (!allowOfflineBetaTab) return;
    const labelMap: Record<OfflineBetaKind, string> = {
      '15d': 'Beta 15 dias (Plus)',
      '30d': 'Beta 30 dias (Plus)',
      vip: 'Beta VIP Permanente (Plus)',
      dev: `Dispositivo (${devTargetSerial.trim().toUpperCase() || currentDeviceSerial})`,
    };
    const code = generateOfflineBetaCode(
      kind,
      kind === 'dev' ? devTargetSerial.trim() || currentDeviceSerial : undefined
    );
    const entry: GeneratedOfflineItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      code,
      label: labelMap[kind],
      targetSerial: kind === 'dev' ? devTargetSerial.trim() || currentDeviceSerial : undefined,
    };
    setGeneratedOfflineCodes((prev) => [entry, ...prev].slice(0, 20));
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Gerador Admin RobVox"
      subtitle={
        unlocked
          ? adminEmail
            ? `Sessão admin verificada no servidor (${adminEmail})`
            : 'Sessão administrativa verificada no servidor'
          : 'Acesso restrito a administradores autenticados no servidor'
      }
      maxWidthClass="md:max-w-xl"
      zIndexClass="z-[86]"
    >
      <div className="space-y-4" data-testid="admin-pin-generator-modal">
        {!unlocked ? (
          <div className="space-y-3.5" data-testid="admin-pin-form">
            <div className="p-4 rounded-2xl bg-rv-surface border border-rv-border flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl bg-rv-accent-soft text-rv-accent flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-rv-text">
                  Verificação Administrativa no Servidor
                </p>
                <p className="text-xs text-rv-muted leading-relaxed">
                  {verifyingAuth
                    ? 'Validando sessão e permissões administrativas no Supabase...'
                    : 'Este painel exige uma sessão autenticada no Supabase com permissão administrativa validada diretamente pelo servidor (RPC). Nenhuma flag local libera este acesso.'}
                </p>
              </div>
            </div>

            {authError && (
              <p role="alert" data-testid="admin-pin-error" className="text-xs text-rv-danger font-medium leading-relaxed">
                {authError}
              </p>
            )}

            <button
              type="button"
              disabled={verifyingAuth}
              onClick={() => void verifyAdminSession()}
              data-testid="admin-pin-submit"
              className="w-full min-h-[46px] px-5 rounded-2xl rv-brand-cta text-sm font-semibold active:scale-95 transition-transform cursor-pointer disabled:opacity-50"
            >
              {verifyingAuth ? 'Verificando no servidor...' : 'Revalidar sessão administrativa'}
            </button>
          </div>
        ) : (
          <div className="space-y-4" data-testid="admin-generator-unlocked">
            {allowOfflineBetaTab && (
              <div
                role="tablist"
                className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-rv-surface border border-rv-border"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'online'}
                  data-testid="admin-tab-online"
                  onClick={() => setActiveTab('online')}
                  className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === 'online'
                      ? 'rv-brand-cta'
                      : 'text-rv-muted hover:text-rv-text'
                  }`}
                >
                  Licenças Online (3 Dispositivos)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'offline'}
                  data-testid="admin-tab-offline"
                  onClick={() => setActiveTab('offline')}
                  className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === 'offline'
                      ? 'rv-brand-cta'
                      : 'text-rv-muted hover:text-rv-text'
                  }`}
                >
                  Códigos Beta Offline
                </button>
              </div>
            )}

            {activeTab === 'online' || !allowOfflineBetaTab ? (
              <div className="space-y-4" data-testid="admin-online-panel">
                <div className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-rv-text">Criar Nova Licença no Supabase</p>
                    <div className="flex items-center gap-1.5">
                      {(['basic', 'plus'] as const).map((planOption) => (
                        <button
                          key={planOption}
                          type="button"
                          data-testid={`admin-plan-select-${planOption}`}
                          onClick={() => setSelectedPlan(planOption)}
                          className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                            selectedPlan === planOption
                              ? 'border-rv-accent bg-rv-accent-soft text-rv-accent'
                              : 'border-rv-border bg-rv-elevated text-rv-muted hover:text-rv-text'
                          }`}
                        >
                          {planOption === 'plus' ? 'Plano Plus' : 'Plano Básico'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={creatingOnline}
                    onClick={() => void handleGenerateOnlineLicense()}
                    data-testid="admin-generate-online-btn"
                    className="w-full min-h-[46px] px-4 rounded-2xl rv-brand-cta text-xs font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer disabled:opacity-55"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {creatingOnline
                        ? 'Salvando no Supabase...'
                        : `Gerar Licença ${selectedPlan === 'plus' ? 'Plus (RVX-PLS-...)' : 'Básico (RVX-BAS-...)'}`}
                    </span>
                  </button>

                  {lastCreatedKey && (
                    <div
                      data-testid="admin-last-created-online-key"
                      className="flex items-center justify-between gap-2 p-3 rounded-xl bg-rv-elevated border border-rv-accent/45"
                    >
                      <div className="min-w-0">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-rv-accent">
                          Nova licença criada
                        </p>
                        <p className="text-sm font-mono font-bold text-rv-text tracking-wider truncate">
                          {lastCreatedKey}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopy(lastCreatedKey)}
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-rv-border bg-rv-surface text-xs font-semibold text-rv-text hover:bg-rv-hover cursor-pointer shrink-0"
                      >
                        {copiedCode === lastCreatedKey ? (
                          <Check className="w-3.5 h-3.5 text-rv-accent" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-rv-accent" aria-hidden="true" />
                        )}
                        <span>{copiedCode === lastCreatedKey ? 'Copiado' : 'Copiar'}</span>
                      </button>
                    </div>
                  )}

                  {onlineError && (
                    <p role="alert" className="text-xs text-rv-danger leading-relaxed">
                      {onlineError}
                    </p>
                  )}
                </div>

                {/* List of Supabase Licenses & 3-Slot Status */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-rv-text">
                      Licenças Criadas ({onlineLicenses.length})
                    </p>
                    <button
                      type="button"
                      disabled={loadingOnlineList}
                      onClick={() => void loadLicenses()}
                      className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 rounded-xl border border-rv-border bg-rv-surface text-[11px] font-semibold text-rv-muted hover:text-rv-text cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${loadingOnlineList ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>Atualizar</span>
                    </button>
                  </div>

                  {loadingOnlineList && onlineLicenses.length === 0 ? (
                    <p className="text-xs text-rv-muted py-4 text-center">Carregando licenças...</p>
                  ) : onlineLicenses.length === 0 ? (
                    <p className="text-xs text-rv-muted py-4 text-center rounded-2xl border border-dashed border-rv-border">
                      Nenhuma licença listada ainda.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                      {onlineLicenses.map((lic) => (
                        <div
                          key={lic.license_key}
                          className="p-3 rounded-2xl bg-rv-surface border border-rv-border space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                                  lic.plan === 'plus'
                                    ? 'bg-rv-accent-soft text-rv-accent'
                                    : 'bg-rv-elevated text-rv-text border border-rv-border'
                                }`}
                              >
                                {lic.plan === 'plus' ? 'Plus' : 'Básico'}
                              </span>
                              <span className="text-xs font-mono font-bold text-rv-text truncate">
                                {lic.license_key}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleCopy(lic.license_key)}
                              aria-label={`Copiar ${lic.license_key}`}
                              className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg border border-rv-border bg-rv-elevated text-[11px] font-semibold text-rv-text hover:bg-rv-hover cursor-pointer shrink-0"
                            >
                              {copiedCode === lic.license_key ? (
                                <Check className="w-3 h-3 text-rv-accent" aria-hidden="true" />
                              ) : (
                                <Copy className="w-3 h-3 text-rv-accent" aria-hidden="true" />
                              )}
                              <span>{copiedCode === lic.license_key ? 'Copiado' : 'Copiar'}</span>
                            </button>
                          </div>

                          <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                            <div className="px-2 py-1.5 rounded-xl bg-rv-elevated border border-rv-border/70 flex items-center gap-1.5 min-w-0">
                              <Smartphone
                                className={`w-3 h-3 shrink-0 ${lic.phone_device_id ? 'text-rv-accent' : 'text-rv-muted'}`}
                                aria-hidden="true"
                              />
                              <span className="truncate text-rv-muted">
                                {lic.phone_device_id ? 'Vinculado' : 'Disponível'}
                              </span>
                            </div>
                            <div className="px-2 py-1.5 rounded-xl bg-rv-elevated border border-rv-border/70 flex items-center gap-1.5 min-w-0">
                              <Tablet
                                className={`w-3 h-3 shrink-0 ${lic.tablet_device_id ? 'text-rv-accent' : 'text-rv-muted'}`}
                                aria-hidden="true"
                              />
                              <span className="truncate text-rv-muted">
                                {lic.tablet_device_id ? 'Vinculado' : 'Disponível'}
                              </span>
                            </div>
                            <div className="px-2 py-1.5 rounded-xl bg-rv-elevated border border-rv-border/70 flex items-center gap-1.5 min-w-0">
                              <Laptop
                                className={`w-3 h-3 shrink-0 ${lic.desktop_device_id ? 'text-rv-accent' : 'text-rv-muted'}`}
                                aria-hidden="true"
                              />
                              <span className="truncate text-rv-muted">
                                {lic.desktop_device_id ? 'Vinculado' : 'Disponível'}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* TAB 2: Códigos Beta Offline (15d, 30d, VIP, DEV) */
              <div className="space-y-4" data-testid="admin-offline-panel">
                <div className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-3">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-rv-accent" aria-hidden="true" />
                    <p className="text-xs font-semibold text-rv-text">
                      Gerador Matemático Offline (sumASCII % 37 === 19)
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      data-testid="admin-gen-beta-15d"
                      onClick={() => handleGenerateOffline('15d')}
                      className="min-h-[44px] px-3 rounded-xl bg-rv-elevated border border-rv-border hover:border-rv-accent/60 text-xs font-semibold text-rv-text active:scale-95 transition-transform cursor-pointer"
                    >
                      15 dias
                    </button>
                    <button
                      type="button"
                      data-testid="admin-gen-beta-30d"
                      onClick={() => handleGenerateOffline('30d')}
                      className="min-h-[44px] px-3 rounded-xl bg-rv-elevated border border-rv-border hover:border-rv-accent/60 text-xs font-semibold text-rv-text active:scale-95 transition-transform cursor-pointer"
                    >
                      30 dias
                    </button>
                    <button
                      type="button"
                      data-testid="admin-gen-beta-vip"
                      onClick={() => handleGenerateOffline('vip')}
                      className="min-h-[44px] px-3 rounded-xl rv-brand-cta text-xs font-semibold active:scale-95 transition-transform cursor-pointer"
                    >
                      VIP
                    </button>
                  </div>

                  <div className="pt-2 border-t border-rv-border/70 space-y-2">
                    <label
                      htmlFor="admin-dev-serial-input"
                      className="text-[11px] font-medium text-rv-muted block"
                    >
                      Código travado ao dispositivo (RVX-DEV-XXXX)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="admin-dev-serial-input"
                        type="text"
                        value={devTargetSerial}
                        onChange={(e) => setDevTargetSerial(e.target.value.toUpperCase())}
                        placeholder="RVX-XXXX-XXXX"
                        data-testid="admin-dev-serial-input"
                        className="flex-1 min-h-[42px] px-3 rounded-xl bg-rv-elevated border border-rv-border text-xs font-mono text-rv-text focus:border-rv-accent focus:outline-none"
                      />
                      <button
                        type="button"
                        data-testid="admin-gen-beta-dev"
                        onClick={() => handleGenerateOffline('dev')}
                        className="min-h-[42px] px-3.5 rounded-xl bg-rv-accent-soft border border-rv-accent/40 text-xs font-semibold text-rv-accent hover:bg-rv-accent/20 active:scale-95 transition-transform cursor-pointer shrink-0"
                      >
                        Gerar DEV
                      </button>
                    </div>
                  </div>
                </div>

                {generatedOfflineCodes.length > 0 && (
                  <div className="space-y-2" data-testid="admin-offline-codes-list">
                    <p className="text-xs font-semibold text-rv-text">Códigos Gerados</p>
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {generatedOfflineCodes.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 p-3 rounded-2xl bg-rv-surface border border-rv-border"
                        >
                          <div className="min-w-0">
                            <p className="text-[11px] text-rv-muted flex items-center gap-1">
                              <KeyRound className="w-3 h-3 text-rv-accent shrink-0" aria-hidden="true" />
                              <span className="truncate">{item.label}</span>
                            </p>
                            <p
                              data-testid="admin-generated-offline-code"
                              className="text-sm font-mono font-bold text-rv-text tracking-wider"
                            >
                              {item.code}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleCopy(item.code)}
                            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-rv-border bg-rv-elevated text-xs font-semibold text-rv-text hover:bg-rv-hover cursor-pointer shrink-0"
                          >
                            {copiedCode === item.code ? (
                              <Check className="w-3.5 h-3.5 text-rv-accent" aria-hidden="true" />
                            ) : (
                              <Copy className="w-3.5 h-3.5 text-rv-accent" aria-hidden="true" />
                            )}
                            <span>{copiedCode === item.code ? 'Copiado' : 'Copiar'}</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2 text-[11px] text-rv-muted">
                  <ShieldCheck className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                  <span>Estes códigos funcionam 100% offline no campo &ldquo;Ativar Licença / Código&rdquo;.</span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
