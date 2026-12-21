/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 * Copyright (c) 2026 RWSB Ecossistema de Soluções Inteligentes. Todos os direitos reservados.
 *
 * Modal de Autenticação (E-mail + Senha), Tela de Confirmação de E-mail Pós-Cadastro
 * e Reconhecimento de Licença Perpétua integrado ao Supabase Auth e tabela `public.licenses`.
 */

import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Crown,
  Eye,
  EyeOff,
  Inbox,
  KeyRound,
  Laptop,
  LogOut,
  Mail,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2,
} from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { useI18n } from '../contexts/I18nContext';
import { supabase } from '../supabaseClient.js';
import { PRIVACY_POLICY_ROUTE, handleSpaLinkClick } from '../utils/appRoutes';
import {
  cadastrarComSenha,
  entrarComSenha,
  formatarContadorDispositivos,
  listarMeusDispositivos,
  obterLicencaAtual,
  reenviarEmailConfirmacao,
  registrarDispositivoAtual,
  removerDispositivoUsuario,
  sair,
  solicitarRedefinicaoSenha,
  type DeviceRegistrationStatus,
  type LicenseDeviceRecord,
  type LicenseSnapshot,
} from '../authService.js';

interface SubscriberLoginModalProps {
  open: boolean;
  onClose: () => void;
  defaultEmail?: string;
}

type AuthMode = 'login' | 'signup' | 'forgot' | 'confirm-email' | 'device-limit';

const RESEND_COOLDOWN_SECONDS = 45;

const TIER_DISPLAY_LABEL: Record<string, string> = {
  free: 'Plano Free (1 dispositivo)',
  basic: 'Plano Basic — Licença Perpétua (1 dispositivo)',
  plus: 'Plano Plus — Licença Perpétua (3 dispositivos)',
};

export function SubscriberLoginModal({
  open,
  onClose,
  defaultEmail = '',
}: SubscriberLoginModalProps) {
  const { t } = useI18n();
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState(defaultEmail);
  const [pendingConfirmationEmail, setPendingConfirmationEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [signedInAccount, setSignedInAccount] = useState<{
    email: string;
    licenca: LicenseSnapshot;
  } | null>(null);
  const [deviceLimitInfo, setDeviceLimitInfo] = useState<{
    email: string;
    licenca: LicenseSnapshot;
    deviceStatus: DeviceRegistrationStatus;
  } | null>(null);
  const [linkedDevices, setLinkedDevices] = useState<LicenseDeviceRecord[]>([]);
  const [removingDeviceId, setRemovingDeviceId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;

    setMode('login');
    setEmail(defaultEmail);
    setPendingConfirmationEmail('');
    setPassword('');
    setShowPassword(false);
    setBusy(false);
    setResending(false);
    setResendCooldown(0);
    setErrorMsg(null);
    setSuccessMsg(null);
    setDeviceLimitInfo(null);
    setLinkedDevices([]);
    setRemovingDeviceId(null);

    void supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!active) return;
        const sessionUser = data?.session?.user ?? null;
        const licenca = await obterLicencaAtual(undefined, { forceRefresh: true });
        if (!active) return;
        const resolvedEmail = licenca.email ?? sessionUser?.email ?? null;
        if (!sessionUser?.id && !resolvedEmail) {
          setSignedInAccount(null);
          return;
        }
        setSignedInAccount({
          email: resolvedEmail ?? '',
          licenca,
        });
      })
      .catch(async () => {
        if (!active) return;
        const licenca = await obterLicencaAtual(undefined, { forceRefresh: true });
        if (!active) return;
        if (licenca.email) {
          setSignedInAccount({ email: licenca.email, licenca });
        } else {
          setSignedInAccount(null);
        }
      });

    return () => {
      active = false;
    };
  }, [open, defaultEmail]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleSubmitLoginOrSignup = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusy(true);

    try {
      if (mode === 'login') {
        const result = await entrarComSenha(email, password);
        const resolvedEmail =
          result.licenca.email ?? result.user?.email ?? email.trim().toLowerCase();

        if (
          result.deviceStatus &&
          !result.deviceStatus.allowed &&
          result.deviceStatus.reason === 'device_limit_reached'
        ) {
          const devices = await listarMeusDispositivos();
          setLinkedDevices(devices);
          setDeviceLimitInfo({
            email: resolvedEmail,
            licenca: result.licenca,
            deviceStatus: result.deviceStatus,
          });
          setSignedInAccount(null);
          setPassword('');
          setMode('device-limit');
          return;
        }

        setSignedInAccount({ email: resolvedEmail, licenca: result.licenca });
        setPassword('');
        window.dispatchEvent(new CustomEvent('robvox:license-updated'));
        setSuccessMsg(
          `Acesso confirmado! ${TIER_DISPLAY_LABEL[result.licenca.tier] ?? 'Licença sincronizada'}.`
        );
      } else {
        const normalizedTypedEmail = email.trim().toLowerCase();
        const result = await cadastrarComSenha(email, password);
        setPassword('');
        if (result.precisaConfirmarEmail) {
          const targetEmail = result.user?.email?.trim().toLowerCase() || normalizedTypedEmail;
          setPendingConfirmationEmail(targetEmail);
          setEmail(targetEmail);
          setResendCooldown(0);
          setMode('confirm-email');
        } else {
          const licenca = result.licenca ?? {
            tier: 'free' as const,
            status: 'active',
            email: result.user?.email ?? normalizedTypedEmail,
            upgraded_at: null,
          };
          setSignedInAccount({
            email: licenca.email ?? result.user?.email ?? normalizedTypedEmail,
            licenca,
          });
          window.dispatchEvent(new CustomEvent('robvox:license-updated'));
          setSuccessMsg(
            `Conta criada e autenticada com sucesso! ${TIER_DISPLAY_LABEL[licenca.tier] ?? 'Plano Free ativo'}.`
          );
        }
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível concluir a autenticação.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveOldDeviceAndRetry = async (deviceRowId: string, deviceName: string) => {
    if (removingDeviceId || !deviceLimitInfo) return;
    setRemovingDeviceId(deviceRowId);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      await removerDispositivoUsuario(deviceRowId);
      const retryStatus = await registrarDispositivoAtual();

      if (retryStatus.allowed) {
        const refreshedLicense = await obterLicencaAtual(undefined, { forceRefresh: true });
        window.dispatchEvent(new CustomEvent('robvox:license-updated'));
        setDeviceLimitInfo(null);
        setLinkedDevices([]);
        setMode('login');
        setSignedInAccount({
          email: deviceLimitInfo.email,
          licenca: refreshedLicense,
        });
        setSuccessMsg(
          `Dispositivo "${deviceName}" removido e vaga liberada! Este aparelho já está ativo na sua conta.`
        );
        return;
      }

      const remaining = await listarMeusDispositivos();
      setLinkedDevices(remaining);
      setDeviceLimitInfo((prev) =>
        prev ? { ...prev, deviceStatus: retryStatus } : prev
      );
      setErrorMsg(
        `Dispositivo "${deviceName}" removido, mas sua conta ainda atingiu o limite. Remova outro aparelho antigo para liberar uma vaga.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Não foi possível remover o dispositivo antigo. Tente novamente.'
      );
    } finally {
      setRemovingDeviceId(null);
    }
  };

  const handleCancelDeviceLimit = async () => {
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await sair();
    } catch {
      // ignora erro de signOut ao cancelar
    } finally {
      setDeviceLimitInfo(null);
      setLinkedDevices([]);
      setSignedInAccount(null);
      setMode('login');
      setBusy(false);
    }
  };

  const formatLastSeen = (iso: string | null) => {
    if (!iso) return 'Acesso recente';
    try {
      return new Intl.DateTimeFormat('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return 'Acesso recente';
    }
  };

  const handleResendConfirmation = async () => {
    if (resending || resendCooldown > 0 || !pendingConfirmationEmail) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setResending(true);
    try {
      const res = await reenviarEmailConfirmacao(pendingConfirmationEmail);
      setSuccessMsg(res.message);
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível reenviar o e-mail de confirmação.'
      );
    } finally {
      setResending(false);
    }
  };

  const handleBackToLoginFromConfirm = () => {
    if (pendingConfirmationEmail) {
      setEmail(pendingConfirmationEmail);
    }
    setPassword('');
    setErrorMsg(null);
    setSuccessMsg(null);
    setMode('login');
  };

  const handleSubmitForgotPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusy(true);

    try {
      const res = await solicitarRedefinicaoSenha(email);
      setSuccessMsg(res.message);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível enviar o link de redefinição.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (busy) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusy(true);
    try {
      await sair();
      setSignedInAccount(null);
      setPassword('');
      setSuccessMsg('Você saiu da sua conta neste dispositivo.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível sair da conta.');
    } finally {
      setBusy(false);
    }
  };

  const modalTitle = signedInAccount
    ? 'Minha Conta RobVox'
    : mode === 'device-limit'
      ? 'Limite de dispositivos atingido'
      : mode === 'confirm-email'
        ? 'Falta só confirmar seu e-mail'
        : mode === 'signup'
          ? 'Criar conta RobVox'
          : mode === 'forgot'
            ? 'Recuperar senha'
            : 'Entrar na sua conta';

  const modalSubtitle = signedInAccount
    ? 'Licença Perpétua vinculada ao seu e-mail autenticado'
    : mode === 'device-limit'
      ? 'Remova um aparelho antigo para liberar vaga neste dispositivo'
      : mode === 'confirm-email'
        ? 'Enviamos o link de ativação para o endereço informado'
        : mode === 'forgot'
          ? 'Enviaremos um link seguro de redefinição para o seu e-mail'
          : 'Use seu e-mail e senha para reconhecer sua Licença Perpétua automaticamente';

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={modalTitle}
      subtitle={modalSubtitle}
      maxWidthClass="md:max-w-md"
      zIndexClass="z-[76]"
    >
      <div className="space-y-4" data-testid="subscriber-login-modal">
        {errorMsg && (
          <div
            role="alert"
            data-testid="subscriber-login-error"
            className="p-3 rounded-xl bg-rv-danger-soft border border-rv-danger/35 text-xs text-rv-danger leading-relaxed"
          >
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            data-testid="subscriber-login-success"
            className="p-3.5 rounded-xl bg-rv-accent-soft/75 border border-rv-accent/40 text-xs text-rv-text flex items-start gap-2.5 leading-relaxed"
          >
            <CheckCircle2 className="w-4 h-4 text-rv-accent shrink-0 mt-0.5" aria-hidden="true" />
            <span>{successMsg}</span>
          </div>
        )}

        {signedInAccount ? (
          <div className="space-y-4" data-testid="auth-signed-in-panel">
            <div className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-2.5">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-rv-accent-soft text-rv-accent flex items-center justify-center shrink-0">
                  <Crown className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-rv-text truncate">
                    {signedInAccount.email}
                  </p>
                  <p
                    data-testid="auth-active-tier-label"
                    className="text-[11px] font-semibold text-rv-accent"
                  >
                    {TIER_DISPLAY_LABEL[signedInAccount.licenca.tier] ??
                      'Plano Free (1 dispositivo)'}
                  </p>
                </div>
              </div>
              <p className="text-[11px] text-rv-muted leading-relaxed">
                Seu e-mail e senha permanecem os mesmos em caso de upgrade entre os planos Basic e
                Plus — apenas o nível da sua licença é atualizado automaticamente.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 min-h-[46px] px-4 rounded-2xl rv-brand-cta text-sm font-semibold active:scale-[0.98] transition-transform cursor-pointer"
              >
                Continuar no RobVox
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSignOut()}
                data-testid="auth-signout-btn"
                className="min-h-[46px] px-4 rounded-2xl bg-rv-surface border border-rv-border text-sm font-semibold text-rv-text hover:bg-rv-hover inline-flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
              >
                <LogOut className="w-4 h-4 text-rv-muted" aria-hidden="true" />
                <span>Sair</span>
              </button>
            </div>
          </div>
        ) : mode === 'device-limit' && deviceLimitInfo ? (
          <div className="space-y-4" data-testid="device-limit-recovery-screen">
            <div className="p-4 rounded-2xl bg-rv-surface border border-rv-accent/40 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-400 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-rv-text">
                      Vagas ocupadas na sua licença
                    </h3>
                    <span
                      data-testid="device-limit-slots-badge"
                      className="px-2 py-0.5 rounded-md bg-rv-accent-soft border border-rv-accent/35 text-[10px] font-bold text-rv-accent tabular-nums"
                    >
                      {formatarContadorDispositivos(
                        deviceLimitInfo.deviceStatus.tier ?? deviceLimitInfo.licenca.tier,
                        deviceLimitInfo.deviceStatus.used_slots ?? linkedDevices.length,
                        deviceLimitInfo.deviceStatus.max_slots ??
                          ((deviceLimitInfo.deviceStatus.tier ?? deviceLimitInfo.licenca.tier) ===
                          'plus'
                            ? 3
                            : 1)
                      )}
                    </span>
                  </div>
                  <p className="text-xs text-rv-muted leading-relaxed">
                    Você não precisa pagar novamente. Remova um dispositivo antigo abaixo para
                    liberar uma vaga e entrar automaticamente neste aparelho.
                  </p>
                </div>
              </div>
            </div>

            {linkedDevices.length > 0 ? (
              <ul className="space-y-2" data-testid="device-limit-list">
                {linkedDevices.map((dev) => {
                  const lower = dev.device_name.toLowerCase();
                  const DeviceIcon = lower.includes('tablet')
                    ? Tablet
                    : lower.includes('android') || lower.includes('iphone')
                      ? Smartphone
                      : Laptop;
                  const isRemoving = removingDeviceId === dev.id;

                  return (
                    <li
                      key={dev.id}
                      data-testid={`device-limit-row-${dev.id}`}
                      className="p-3 rounded-xl bg-rv-surface border border-rv-border flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-8 h-8 rounded-lg bg-rv-accent-soft border border-rv-accent/30 text-rv-accent flex items-center justify-center shrink-0">
                          <DeviceIcon className="w-4 h-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-rv-text truncate">
                            {dev.device_name}
                          </p>
                          <p className="text-[10px] text-rv-muted truncate">
                            Último acesso: {formatLastSeen(dev.last_seen_at)}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={removingDeviceId !== null}
                        onClick={() => void handleRemoveOldDeviceAndRetry(dev.id, dev.device_name)}
                        data-testid={`device-limit-remove-btn-${dev.id}`}
                        aria-label={`Remover dispositivo ${dev.device_name} e entrar`}
                        className="min-h-[36px] px-3 rounded-xl rv-brand-cta text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-55"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{isRemoving ? 'Liberando...' : 'Remover e entrar'}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="p-3.5 rounded-xl bg-rv-surface border border-rv-border space-y-2">
                <p className="text-xs text-rv-muted leading-relaxed">
                  Não foi possível carregar a lista de dispositivos agora. Toque em atualizar para
                  tentar novamente.
                </p>
                <button
                  type="button"
                  onClick={() => void listarMeusDispositivos().then(setLinkedDevices)}
                  className="min-h-[38px] px-3.5 rounded-xl bg-rv-elevated border border-rv-border text-xs font-semibold text-rv-text inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Atualizar lista</span>
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={busy || removingDeviceId !== null}
              onClick={() => void handleCancelDeviceLimit()}
              data-testid="device-limit-cancel-btn"
              className="w-full min-h-[44px] px-4 rounded-2xl bg-rv-surface border border-rv-border text-xs font-semibold text-rv-muted hover:text-rv-text hover:bg-rv-hover inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-55"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Voltar para o login</span>
            </button>
          </div>
        ) : mode === 'confirm-email' ? (
          <div className="space-y-4" data-testid="email-confirmation-screen">
            <div className="p-4 rounded-2xl rv-brand-surface border border-rv-brand-accent/30 space-y-3 text-center">
              <div className="w-12 h-12 rounded-2xl bg-rv-brand-accent/15 border border-rv-brand-accent/40 text-rv-brand-accent flex items-center justify-center mx-auto">
                <MailCheck className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-white">Falta só confirmar seu e-mail</h3>
                <p className="text-xs text-[#CBD5E1]">
                  Enviamos uma mensagem de confirmação para:
                </p>
                <p
                  data-testid="confirm-email-address"
                  className="inline-block mt-1 px-3 py-1 rounded-xl bg-black/35 border border-white/10 text-xs font-semibold text-rv-brand-accent break-all"
                >
                  {pendingConfirmationEmail}
                </p>
              </div>
            </div>

            {/* Passo a passo curto de onde procurar */}
            <div className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-2.5">
              <p className="text-xs font-bold text-rv-text flex items-center gap-1.5">
                <Inbox className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                <span>Onde procurar o link de confirmação:</span>
              </p>
              <ol className="space-y-1.5 text-xs text-rv-muted list-decimal list-inside leading-relaxed">
                <li>
                  Verifique sua <strong className="text-rv-text">Caixa de entrada</strong> principal.
                </li>
                <li>
                  Confira a pasta de <strong className="text-rv-text">Spam / Lixo eletrônico</strong>.
                </li>
                <li>
                  Se você usa Gmail, olhe também na aba{' '}
                  <strong className="text-rv-text">Promoções</strong>.
                </li>
              </ol>
            </div>

            {/* Próximo passo claro */}
            <div className="p-3.5 rounded-2xl bg-rv-accent-soft/55 border border-rv-accent/35">
              <p className="text-xs text-rv-text leading-relaxed">
                Após clicar no link de confirmação, você já pode fechar a aba do navegador e voltar
                aqui para o aplicativo para entrar com seu e-mail e senha.
              </p>
            </div>

            {/* Botões de ação */}
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={handleBackToLoginFromConfirm}
                data-testid="back-to-login-from-confirm-btn"
                className="w-full min-h-[46px] px-4 rounded-2xl rv-brand-cta text-sm font-semibold active:scale-[0.98] transition-transform cursor-pointer"
              >
                Voltar para o login
              </button>

              <button
                type="button"
                disabled={resending || resendCooldown > 0}
                onClick={() => void handleResendConfirmation()}
                data-testid="resend-confirmation-btn"
                className="w-full min-h-[44px] px-4 rounded-2xl bg-rv-surface border border-rv-border text-xs font-semibold text-rv-text hover:bg-rv-hover inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-rv-accent ${resending ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>
                  {resending
                    ? 'Reenviando...'
                    : resendCooldown > 0
                      ? `Reenviar e-mail de confirmação (${resendCooldown}s)`
                      : 'Reenviar e-mail de confirmação'}
                </span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Mode Switcher: Entrar / Criar conta */}
            {mode !== 'forgot' && (
              <div
                role="tablist"
                aria-label="Modo de acesso"
                className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-rv-surface border border-rv-border"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login'}
                  data-testid="auth-tab-login"
                  onClick={() => switchMode('login')}
                  className={`min-h-[40px] rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    mode === 'login'
                      ? 'rv-brand-cta shadow-sm'
                      : 'text-rv-muted hover:text-rv-text'
                  }`}
                >
                  Entrar
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signup'}
                  data-testid="auth-tab-signup"
                  onClick={() => switchMode('signup')}
                  className={`min-h-[40px] rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    mode === 'signup'
                      ? 'rv-brand-cta shadow-sm'
                      : 'text-rv-muted hover:text-rv-text'
                  }`}
                >
                  Criar conta
                </button>
              </div>
            )}

            {mode === 'forgot' ? (
              <form
                onSubmit={(e) => void handleSubmitForgotPassword(e)}
                className="space-y-4"
                data-testid="auth-forgot-form"
                noValidate
              >
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-rv-muted flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-rv-accent" aria-hidden="true" />
                    E-mail cadastrado
                  </span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="voce@exemplo.com"
                    autoComplete="email"
                    required
                    data-testid="subscriber-login-email-input"
                    className="w-full min-h-[46px] px-3.5 rounded-xl bg-rv-surface border border-rv-border text-sm text-rv-text placeholder:text-rv-muted focus:outline-none focus:border-rv-accent"
                  />
                </label>

                <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                  <button
                    type="submit"
                    disabled={busy}
                    data-testid="auth-forgot-submit-btn"
                    className="flex-1 min-h-[46px] px-4 rounded-2xl rv-brand-cta text-sm font-semibold active:scale-[0.98] transition-transform disabled:opacity-60 cursor-pointer"
                  >
                    {busy ? 'Enviando...' : 'Enviar link de redefinição'}
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    data-testid="auth-back-to-login-btn"
                    className="min-h-[46px] px-4 rounded-2xl bg-rv-surface border border-rv-border text-sm font-semibold text-rv-text hover:bg-rv-hover inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                    <span>Voltar</span>
                  </button>
                </div>
              </form>
            ) : (
              <form
                onSubmit={(e) => void handleSubmitLoginOrSignup(e)}
                className="space-y-4"
                data-testid={mode === 'login' ? 'auth-login-form' : 'auth-signup-form'}
                noValidate
              >
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-rv-muted flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-rv-accent" aria-hidden="true" />
                    E-mail
                  </span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="voce@exemplo.com"
                    autoComplete="email"
                    required
                    data-testid="subscriber-login-email-input"
                    className="w-full min-h-[46px] px-3.5 rounded-xl bg-rv-surface border border-rv-border text-sm text-rv-text placeholder:text-rv-muted focus:outline-none focus:border-rv-accent"
                  />
                </label>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="robvox-auth-password"
                      className="text-xs font-semibold text-rv-muted flex items-center gap-1.5"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-rv-accent" aria-hidden="true" />
                      Senha
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => switchMode('forgot')}
                        data-testid="auth-forgot-password-btn"
                        className="text-[11px] font-semibold text-rv-accent hover:underline cursor-pointer"
                      >
                        Esqueci minha senha
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="robvox-auth-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      minLength={6}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      required
                      data-testid="subscriber-login-password-input"
                      className="w-full min-h-[46px] pl-3.5 pr-11 rounded-xl bg-rv-surface border border-rv-border text-sm text-rv-text placeholder:text-rv-muted focus:outline-none focus:border-rv-accent"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-rv-muted hover:text-rv-text cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  {mode === 'signup' && (
                    <p className="text-[11px] text-rv-muted">
                      Use pelo menos 6 caracteres. Sua Licença Perpétua ficará vinculada a esta
                      conta.
                    </p>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-rv-surface border border-rv-border flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-rv-accent shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="text-[11px] text-rv-muted leading-relaxed">
                    Apenas seu e-mail e status da licença são sincronizados. Seus PDFs, pastas,
                    cores e fotos da aba Capturas permanecem 100% locais no aparelho. Consulte nossa{' '}
                    <a
                      href={PRIVACY_POLICY_ROUTE}
                      onClick={(e) => handleSpaLinkClick(e, PRIVACY_POLICY_ROUTE, onClose)}
                      data-testid="login-privacy-link"
                      className="font-semibold text-rv-accent underline underline-offset-2 hover:opacity-90"
                    >
                      Política de Privacidade
                    </a>
                    .
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                  <button
                    type="submit"
                    disabled={busy}
                    data-testid="subscriber-login-submit-btn"
                    className="flex-1 min-h-[46px] px-4 rounded-2xl rv-brand-cta text-sm font-semibold active:scale-[0.98] transition-transform disabled:opacity-60 cursor-pointer"
                  >
                    {busy
                      ? mode === 'login'
                        ? 'Entrando...'
                        : 'Criando conta...'
                      : mode === 'login'
                        ? 'Entrar'
                        : 'Criar conta'}
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[46px] px-5 rounded-2xl bg-rv-surface border border-rv-border text-sm font-semibold text-rv-text hover:bg-rv-hover cursor-pointer"
                  >
                    {t('commonClose')}
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </BottomSheet>
  );
}
