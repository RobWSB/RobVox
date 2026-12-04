/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  KeyRound,
  Lock,
  PowerOff,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import {
  evaluateOwnerLockout,
  validateNewOwnerPassword,
  type OwnerAuthRecord,
} from '../services/ownerAuth';
import type { CommercialPlanId } from '../config/planConfig';

interface OwnerAccessModalProps {
  open: boolean;
  onClose: () => void;
  ownerAuthRecord: OwnerAuthRecord | null;
  allowLocalSetup: boolean;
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
}

export function OwnerAccessModal({
  open,
  onClose,
  ownerAuthRecord,
  allowLocalSetup,
  onSetupPassword,
  onVerifyPassword,
  onSelectSimulatedPlan,
  onResetMonthlyCounters,
  onDisableOwnerMode,
  onChangePassword,
}: OwnerAccessModalProps) {
  const [unlocked, setUnlocked] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Change password sub-form
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [currentPwd, setCurrentPwd] = useState('');
  const [nextPwd, setNextPwd] = useState('');
  const [confirmNextPwd, setConfirmNextPwd] = useState('');

  // Lockout countdown ticker
  const [lockSeconds, setLockSeconds] = useState(0);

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
                      desc: '1 PDF navegador / 5 no app, amostra 2 págs narradas, recursos bloqueados.',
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
