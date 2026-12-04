/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Lock,
  PowerOff,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import {
  evaluateOwnerLockout,
  validateNewOwnerPassword,
  type OwnerAuthRecord,
} from '../services/ownerAuth';
import {
  BETA_DURATION_OPTIONS,
  formatShortDate,
  type BetaDurationDays,
  type GeneratedBetaKeyHistoryEntry,
} from '../services/betaAccessService';
import { isValidSerialNumber, normalizeSerialNumber } from '../services/deviceIdentity';
import type { CommercialPlanId } from '../config/planConfig';
import type { DistributionChannel } from '../config/distributionConfig';

interface OwnerAccessModalProps {
  open: boolean;
  onClose: () => void;
  ownerAuthRecord: OwnerAuthRecord | null;
  allowLocalSetup: boolean;
  deviceSerialNumber: string;
  betaHistory: GeneratedBetaKeyHistoryEntry[];
  simulatedChannel: DistributionChannel | null;
  simulateOfficialAppInstalled: boolean;
  detectedEnvironmentLabel: string;
  browserTrialImportsUsed: number;
  onSetupPassword: (password: string) => Promise<{ ok: boolean; error?: string }>;
  onVerifyPassword: (password: string) => Promise<{
    ok: boolean;
    error?: string;
    lockedSeconds?: number;
  }>;
  onSelectSimulatedPlan: (plan: CommercialPlanId) => Promise<void>;
  onResetMonthlyCounters: () => Promise<void>;
  onDisableOwnerMode: () => Promise<void>;
  onChangePassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onGenerateBetaKey: (params: {
    targetSerial: string;
    testerLabel: string;
    durationDays: BetaDurationDays;
  }) => Promise<{ ok: boolean; entry?: GeneratedBetaKeyHistoryEntry; error?: string }>;
  onChangeSimulatedChannel: (channel: DistributionChannel | null) => Promise<void>;
  onToggleSimulateOfficialAppInstalled: (enabled: boolean) => Promise<void>;
}

export function OwnerAccessModal({
  open,
  onClose,
  ownerAuthRecord,
  allowLocalSetup,
  deviceSerialNumber,
  betaHistory,
  simulatedChannel,
  simulateOfficialAppInstalled,
  detectedEnvironmentLabel,
  browserTrialImportsUsed,
  onSetupPassword,
  onVerifyPassword,
  onSelectSimulatedPlan,
  onResetMonthlyCounters,
  onDisableOwnerMode,
  onChangePassword,
  onGenerateBetaKey,
  onChangeSimulatedChannel,
  onToggleSimulateOfficialAppInstalled,
}: OwnerAccessModalProps) {
  const [unlocked, setUnlocked] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Beta Tester key generator sub-form
  const [betaSerialInput, setBetaSerialInput] = useState('');
  const [betaTesterLabel, setBetaTesterLabel] = useState('');
  const [betaDurationDays, setBetaDurationDays] = useState<BetaDurationDays>(30);
  const [latestGeneratedKey, setLatestGeneratedKey] = useState<GeneratedBetaKeyHistoryEntry | null>(
    null
  );
  const [copiedBetaKeyId, setCopiedBetaKeyId] = useState<string | null>(null);

  // Change password sub-form
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [currentPwd, setCurrentPwd] = useState('');
  const [nextPwd, setNextPwd] = useState('');
  const [confirmNextPwd, setConfirmNextPwd] = useState('');

  // Lockout countdown ticker
  const [lockSeconds, setLockSeconds] = useState(0);

  const handleCopyBetaKey = async (keyText: string, id: string) => {
    try {
      await navigator.clipboard.writeText(keyText);
      setCopiedBetaKeyId(id);
      window.setTimeout(() => setCopiedBetaKeyId(null), 2000);
    } catch {
      // Ignore restricted clipboard
    }
  };

  const handleGenerateBetaSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const normalized = normalizeSerialNumber(betaSerialInput);
    if (!isValidSerialNumber(normalized)) {
      setErrorMsg('Número de série inválido. Use o formato RVX-XXXX-XXXX.');
      return;
    }

    setBusy(true);
    try {
      const res = await onGenerateBetaKey({
        targetSerial: normalized,
        testerLabel: betaTesterLabel.trim(),
        durationDays: betaDurationDays,
      });
      if (!res.ok || !res.entry) {
        setErrorMsg(res.error || 'Não foi possível gerar a Chave Beta.');
        return;
      }
      setLatestGeneratedKey(res.entry);
      setBetaSerialInput('');
      setBetaTesterLabel('');
      setSuccessMsg(`Chave Beta gerada com sucesso para ${res.entry.targetSerial}.`);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!open) {
      setPassword('');
      setConfirmPassword('');
      setCurrentPwd('');
      setNextPwd('');
      setConfirmNextPwd('');
      setErrorMsg(null);
      setSuccessMsg(null);
      setShowChangePassword(false);
      // Require fresh password entry on every modal open when not currently active
      setUnlocked(Boolean(ownerAuthRecord?.ownerModeEnabled));
      return;
    }

    setUnlocked(Boolean(ownerAuthRecord?.ownerModeEnabled));
  }, [open, ownerAuthRecord?.ownerModeEnabled]);

  useEffect(() => {
    if (!open || !ownerAuthRecord) {
      setLockSeconds(0);
      return;
    }
    const updateLock = () => {
      const status = evaluateOwnerLockout(ownerAuthRecord, Date.now());
      setLockSeconds(status.isLocked ? status.remainingSeconds : 0);
    };
    updateLock();
    const timer = window.setInterval(updateLock, 1000);
    return () => window.clearInterval(timer);
  }, [open, ownerAuthRecord]);

  const isFirstSetup = !ownerAuthRecord;
  const activeSimPlan: CommercialPlanId = ownerAuthRecord?.simulatedPlan ?? 'plus';

  const handleSetupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const check = validateNewOwnerPassword(password, confirmPassword);
    if (!check.valid) {
      setErrorMsg(
        check.errorCode === 'too-short'
          ? 'A senha precisa ter pelo menos 6 caracteres.'
          : 'As senhas informadas não coincidem.'
      );
      return;
    }

    setBusy(true);
    try {
      const res = await onSetupPassword(password);
      if (!res.ok) {
        setErrorMsg(res.error || 'Não foi possível registrar a senha local.');
        return;
      }
      setPassword('');
      setConfirmPassword('');
      setUnlocked(true);
      setSuccessMsg('Modo Proprietário configurado e ativado com segurança.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!password) {
      setErrorMsg('Digite sua senha do proprietário.');
      return;
    }

    setBusy(true);
    try {
      const res = await onVerifyPassword(password);
      if (!res.ok) {
        if (res.lockedSeconds && res.lockedSeconds > 0) {
          setLockSeconds(res.lockedSeconds);
        }
        setErrorMsg(res.error || 'Senha incorreta.');
        return;
      }
      setPassword('');
      setUnlocked(true);
      setSuccessMsg('Acesso do Proprietário liberado.');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const check = validateNewOwnerPassword(nextPwd, confirmNextPwd);
    if (!check.valid) {
      setErrorMsg(
        check.errorCode === 'too-short'
          ? 'A nova senha precisa ter pelo menos 6 caracteres.'
          : 'A confirmação da nova senha não coincide.'
      );
      return;
    }

    setBusy(true);
    try {
      const res = await onChangePassword(currentPwd, nextPwd);
      if (!res.ok) {
        setErrorMsg(res.error || 'Senha atual incorreta.');
        return;
      }
      setCurrentPwd('');
      setNextPwd('');
      setConfirmNextPwd('');
      setShowChangePassword(false);
      setSuccessMsg('Senha do proprietário atualizada com sucesso.');
    } finally {
      setBusy(false);
    }
  };

  const modalTitle = isFirstSetup
    ? 'Acesso do Proprietário • Configurar senha'
    : unlocked
      ? 'Painel do Proprietário'
      : 'Acesso do Proprietário';

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={modalTitle}
      subtitle={
        isFirstSetup
          ? 'Protegido no cofre criptografado local do dispositivo.'
          : unlocked
            ? 'Simulador interno de planos e controle de testes.'
            : 'Digite a senha cadastrada neste aparelho.'
      }
      maxWidthClass="md:max-w-md"
      zIndexClass="z-[75]"
    >
      <div className="space-y-4" data-testid="owner-access-modal">
        {errorMsg && (
          <div
            className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-300"
            role="alert"
            data-testid="owner-error-msg"
          >
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div
            className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-300"
            data-testid="owner-success-msg"
          >
            {successMsg}
          </div>
        )}

        {/* Mode 1: First local setup */}
        {isFirstSetup ? (
          allowLocalSetup ? (
            <form onSubmit={handleSetupSubmit} className="space-y-3.5" data-testid="owner-setup-form">
              <div className="p-3.5 rounded-2xl bg-[#0E1117] border border-white/10 flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-[#38BDF8] shrink-0 mt-0.5" />
                <p className="text-xs text-[#CBD5E1] leading-relaxed">
                  Defina uma senha local (mínimo de 6 caracteres). Ela será protegida com
                  hash criptográfico no cofre interno do aparelho e nunca salva em texto puro.
                </p>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-rv-muted">Criar senha</span>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={6}
                  autoComplete="new-password"
                  required
                  data-testid="owner-setup-password"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-rv-surface border border-rv-border text-sm text-rv-text focus:outline-none focus:border-[#38BDF8]"
                  placeholder="Mínimo 6 caracteres"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-rv-muted">Confirmar senha</span>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  minLength={6}
                  autoComplete="new-password"
                  required
                  data-testid="owner-setup-confirm"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-rv-surface border border-rv-border text-sm text-rv-text focus:outline-none focus:border-[#38BDF8]"
                  placeholder="Repita a senha"
                />
              </label>

              <button
                type="submit"
                disabled={busy}
                data-testid="owner-setup-submit"
                className="w-full min-h-[46px] rounded-2xl bg-gradient-to-r from-[#0F766E] to-[#38BDF8] text-white text-sm font-semibold shadow-md active:scale-[0.98] transition-transform disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Salvando no cofre...' : 'Registrar senha e ativar'}
              </button>
            </form>
          ) : (
            <p className="text-xs text-rv-muted">
              A configuração local do proprietário está desativada nesta compilação.
            </p>
          )
        ) : !unlocked ? (
          /* Mode 2: Password unlock with 5-attempt 30s lockout */
          <form onSubmit={handleLoginSubmit} className="space-y-3.5" data-testid="owner-login-form">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-rv-muted">Senha do proprietário</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={lockSeconds > 0 || busy}
                autoComplete="current-password"
                required
                data-testid="owner-login-password"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-rv-surface border border-rv-border text-sm text-rv-text focus:outline-none focus:border-[#38BDF8] disabled:opacity-50"
                placeholder="Digite sua senha"
              />
            </label>

            {lockSeconds > 0 && (
              <p
                className="text-xs text-amber-300 flex items-center gap-1.5"
                data-testid="owner-lockout-notice"
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                Muitas tentativas. Aguarde {lockSeconds}s para tentar novamente.
              </p>
            )}

            <button
              type="submit"
              disabled={busy || lockSeconds > 0}
              data-testid="owner-login-submit"
              className="w-full min-h-[46px] rounded-2xl bg-gradient-to-r from-[#0F766E] to-[#38BDF8] text-white text-sm font-semibold shadow-md active:scale-[0.98] transition-transform disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Verificando...' : 'Desbloquear painel'}
            </button>
          </form>
        ) : (
          /* Mode 3: Active Owner Panel & Plan Simulator */
          <div className="space-y-4" data-testid="owner-panel">
            {/* Internal Detected Environment & Browser Trial Counter Diagnostic */}
            <div
              data-testid="owner-env-diagnostic"
              className="p-3 rounded-2xl bg-[#0E1117] border border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px]"
            >
              <span className="text-[#94A3B8]">
                Ambiente:{' '}
                <strong className="text-white font-semibold">{detectedEnvironmentLabel}</strong>
              </span>
              <span className="text-[#94A3B8] tabular-nums" data-testid="owner-browser-trial-count">
                Teste navegador:{' '}
                <strong className="text-[#38BDF8] font-semibold">
                  {browserTrialImportsUsed}/2
                </strong>
              </span>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#0E1117] border border-[#38BDF8]/30 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#38BDF8]" />
                  <span className="text-xs font-bold text-white uppercase tracking-wider">
                    Simulador de Planos
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-emerald-300">
                  Modo Proprietário ativo
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2">
                {(
                  [
                    {
                      id: 'plus' as CommercialPlanId,
                      label: 'Plus — Acesso Total',
                      desc: 'PDFs, vozes Dora/Alex, tradução, câmera e offline ilimitados.',
                    },
                    {
                      id: 'basic' as CommercialPlanId,
                      label: 'Simular Básico',
                      desc: '10 vagas (2 trocas/mês), Faber, 20 offline, 10 fotos, 20 traduções.',
                    },
                    {
                      id: 'free' as CommercialPlanId,
                      label: 'Simular Free',
                      desc: '1 PDF por vez no navegador (máx. 2 / 1 troca) · 5 no app instalado, amostra 2 págs.',
                    },
                  ] as const
                ).map((item) => {
                  const selected = activeSimPlan === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={async () => {
                        setErrorMsg(null);
                        await onSelectSimulatedPlan(item.id);
                        setSuccessMsg(`Plano simulado alterado para: ${item.label}.`);
                      }}
                      data-testid={`owner-sim-${item.id}`}
                      aria-pressed={selected}
                      className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                        selected
                          ? 'bg-[#0F766E]/25 border-[#38BDF8] text-white'
                          : 'bg-white/[0.03] border-white/10 text-[#CBD5E1] hover:border-white/25'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold">{item.label}</p>
                        <p className="text-[11px] text-[#94A3B8] mt-0.5 leading-snug">{item.desc}</p>
                      </div>
                      {selected && (
                        <span className="w-6 h-6 rounded-full bg-[#38BDF8]/20 text-[#38BDF8] flex items-center justify-center shrink-0">
                          <Check className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Liberar Beta Tester (Device-Bound HMAC-SHA256 Key Generator) */}
            <div
              className="p-3.5 rounded-2xl bg-[#0E1117] border border-white/10 space-y-3"
              data-testid="owner-beta-generator-section"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-[#38BDF8]" />
                  <span className="text-xs font-bold text-white uppercase tracking-wider">
                    Liberar Beta Tester
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setBetaSerialInput(deviceSerialNumber)}
                  data-testid="owner-beta-fill-own-serial"
                  className="text-[11px] font-semibold text-[#38BDF8] hover:underline cursor-pointer"
                >
                  Usar série deste aparelho
                </button>
              </div>

              <form onSubmit={handleGenerateBetaSubmit} className="space-y-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-[#94A3B8]">
                    Número de série do testador
                  </label>
                  <input
                    type="text"
                    value={betaSerialInput}
                    onChange={(e) => setBetaSerialInput(normalizeSerialNumber(e.target.value))}
                    placeholder="RVX-XXXX-XXXX"
                    maxLength={13}
                    required
                    spellCheck={false}
                    data-testid="owner-beta-serial-input"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-white/[0.04] border border-white/15 font-mono text-xs text-white tracking-wider focus:outline-none focus:border-[#38BDF8]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-[#94A3B8]">
                      Nome do testador (controle local)
                    </label>
                    <input
                      type="text"
                      value={betaTesterLabel}
                      onChange={(e) => setBetaTesterLabel(e.target.value)}
                      placeholder="Opcional"
                      maxLength={40}
                      data-testid="owner-beta-label-input"
                      className="w-full min-h-[40px] px-3 rounded-xl bg-white/[0.04] border border-white/15 text-xs text-white focus:outline-none focus:border-[#38BDF8]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-[#94A3B8]">
                      Validade
                    </label>
                    <select
                      value={betaDurationDays}
                      onChange={(e) =>
                        setBetaDurationDays(Number(e.target.value) as BetaDurationDays)
                      }
                      data-testid="owner-beta-duration-select"
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[#0E1117] border border-white/15 text-xs font-semibold text-white focus:outline-none focus:border-[#38BDF8] cursor-pointer"
                    >
                      {BETA_DURATION_OPTIONS.map((days) => (
                        <option key={days} value={days}>
                          {days} dias
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  data-testid="owner-generate-beta-btn"
                  className="w-full min-h-[42px] rounded-xl bg-gradient-to-r from-[#0F766E] to-[#38BDF8] text-white text-xs font-semibold active:scale-[0.98] transition-transform cursor-pointer disabled:opacity-60"
                >
                  Gerar Chave Beta
                </button>
              </form>

              {latestGeneratedKey && (
                <div
                  data-testid="owner-generated-beta-output"
                  className="p-3 rounded-xl bg-[#0F766E]/20 border border-[#38BDF8]/40 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold text-[#BAE6FD]">
                      Chave exclusiva ({latestGeneratedKey.targetSerial}) • até{' '}
                      {formatShortDate(latestGeneratedKey.expiresAt)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyBetaKey(latestGeneratedKey.betaKey, latestGeneratedKey.id)
                      }
                      data-testid="owner-copy-generated-beta-btn"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white cursor-pointer"
                    >
                      {copiedBetaKeyId === latestGeneratedKey.id ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-300" />
                          <span>Copiada</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copiar</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p
                    data-testid="owner-generated-beta-key-text"
                    className="font-mono text-xs font-bold text-white tracking-wider select-all break-all"
                  >
                    {latestGeneratedKey.betaKey}
                  </p>
                </div>
              )}

              {betaHistory.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-white/10">
                  <p className="text-[11px] font-semibold text-[#94A3B8]">
                    Histórico local ({betaHistory.length})
                  </p>
                  <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                    {betaHistory.slice(0, 6).map((item) => (
                      <div
                        key={item.id}
                        className="p-2 rounded-lg bg-white/[0.03] border border-white/10 flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <p className="font-mono text-white truncate">{item.betaKey}</p>
                          <p className="text-[10px] text-[#94A3B8] truncate">
                            {item.testerLabel ? `${item.testerLabel} · ` : ''}
                            {item.targetSerial} · até {formatShortDate(item.expiresAt)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopyBetaKey(item.betaKey, item.id)}
                          aria-label={`Copiar chave ${item.betaKey}`}
                          className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg bg-white/5 hover:bg-white/15 text-[#38BDF8] shrink-0 cursor-pointer"
                        >
                          {copiedBetaKeyId === item.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-300" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Play Store & Distribution Channel Test Controls */}
            <div
              className="p-3.5 rounded-2xl bg-[#0E1117] border border-white/10 space-y-3"
              data-testid="owner-distribution-sim-section"
            >
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-[#38BDF8]" />
                <span className="text-xs font-bold text-white uppercase tracking-wider">
                  Simulação Web / Play Store
                </span>
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-[#94A3B8]">
                  Simular canal de distribuição
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'web' as DistributionChannel, label: 'Web / PWA' },
                      { id: 'play_store' as DistributionChannel, label: 'Play Store' },
                    ] as const
                  ).map((opt) => {
                    const active = (simulatedChannel ?? 'web') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`owner-channel-${opt.id}`}
                        aria-pressed={active}
                        onClick={async () => {
                          await onChangeSimulatedChannel(opt.id);
                          setSuccessMsg(`Canal simulado: ${opt.label}.`);
                        }}
                        className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#0F766E]/25 border-[#38BDF8] text-white'
                            : 'bg-white/[0.03] border-white/10 text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1 border-t border-white/10">
                <span className="text-[11px] text-[#CBD5E1] leading-snug">
                  Simular app oficial da Play Store já instalado
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={simulateOfficialAppInstalled}
                  data-testid="owner-sim-official-app-toggle"
                  onClick={async () => {
                    const next = !simulateOfficialAppInstalled;
                    await onToggleSimulateOfficialAppInstalled(next);
                    setSuccessMsg(
                      next
                        ? 'Simulação ativada: aviso de app oficial da Play Store exibido no canal Web.'
                        : 'Simulação do app oficial desativada.'
                    );
                  }}
                  className={`min-h-[34px] px-3 rounded-xl border text-[11px] font-semibold shrink-0 cursor-pointer transition-colors ${
                    simulateOfficialAppInstalled
                      ? 'bg-[#38BDF8] border-[#38BDF8] text-[#0E1117]'
                      : 'bg-white/[0.04] border-white/15 text-[#CBD5E1]'
                  }`}
                >
                  {simulateOfficialAppInstalled ? 'Ligado' : 'Desligado'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={async () => {
                  setErrorMsg(null);
                  await onResetMonthlyCounters();
                  setSuccessMsg('Contadores mensais, trocas de vagas e amostras zerados.');
                }}
                data-testid="owner-reset-counters"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-rv-surface border border-rv-border text-xs font-semibold text-rv-text hover:bg-rv-bg flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 text-[#38BDF8]" />
                Zerar contadores de teste do mês
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowChangePassword((v) => !v);
                  setErrorMsg(null);
                  setSuccessMsg(null);
                }}
                data-testid="owner-toggle-change-password"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-rv-surface border border-rv-border text-xs font-semibold text-rv-text hover:bg-rv-bg flex items-center justify-center gap-2 cursor-pointer"
              >
                <KeyRound className="w-4 h-4 text-rv-accent" />
                Alterar senha
              </button>

              {showChangePassword && (
                <form
                  onSubmit={handleChangePasswordSubmit}
                  className="p-3.5 rounded-2xl bg-rv-surface border border-rv-border space-y-2.5"
                  data-testid="owner-change-password-form"
                >
                  <input
                    type="password"
                    value={currentPwd}
                    onChange={(e) => setCurrentPwd(e.target.value)}
                    placeholder="Senha atual"
                    required
                    data-testid="owner-current-password"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-rv-bg border border-rv-border text-xs text-rv-text"
                  />
                  <input
                    type="password"
                    value={nextPwd}
                    onChange={(e) => setNextPwd(e.target.value)}
                    placeholder="Nova senha (mín. 6 caracteres)"
                    minLength={6}
                    required
                    data-testid="owner-new-password"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-rv-bg border border-rv-border text-xs text-rv-text"
                  />
                  <input
                    type="password"
                    value={confirmNextPwd}
                    onChange={(e) => setConfirmNextPwd(e.target.value)}
                    placeholder="Confirmar nova senha"
                    minLength={6}
                    required
                    data-testid="owner-confirm-new-password"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-rv-bg border border-rv-border text-xs text-rv-text"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    data-testid="owner-save-new-password"
                    className="w-full min-h-[42px] rounded-xl bg-rv-accent text-white text-xs font-semibold cursor-pointer"
                  >
                    Salvar nova senha
                  </button>
                </form>
              )}

              <button
                type="button"
                onClick={async () => {
                  await onDisableOwnerMode();
                  setUnlocked(false);
                  onClose();
                }}
                data-testid="owner-disable-btn"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 flex items-center justify-center gap-2 cursor-pointer"
              >
                <PowerOff className="w-4 h-4" />
                Desativar Modo Proprietário
              </button>
            </div>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
