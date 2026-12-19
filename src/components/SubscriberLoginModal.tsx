/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 * Copyright (c) 2026 RWSB Ecossistema de Soluções Inteligentes. Todos os direitos reservados.
 *
 * Modal de Autenticação (E-mail + Senha) e Reconhecimento de Licença Perpétua
 * integrado ao Supabase Auth e tabela `public.licenses`.
 */

import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Crown,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { useI18n } from '../contexts/I18nContext';
import { supabase } from '../supabaseClient.js';
import {
  cadastrarComSenha,
  entrarComSenha,
  obterLicencaAtual,
  sair,
  solicitarRedefinicaoSenha,
  type LicenseSnapshot,
} from '../authService.js';

interface SubscriberLoginModalProps {
  open: boolean;
  onClose: () => void;
  defaultEmail?: string;
}

type AuthMode = 'login' | 'signup' | 'forgot';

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
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [signedInAccount, setSignedInAccount] = useState<{
    email: string;
    licenca: LicenseSnapshot;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;

    setMode('login');
    setEmail(defaultEmail);
    setPassword('');
    setShowPassword(false);
    setBusy(false);
    setErrorMsg(null);
    setSuccessMsg(null);

    void supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!active) return;
        const sessionUser = data?.session?.user ?? null;
        const licenca = await obterLicencaAtual();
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
        const licenca = await obterLicencaAtual();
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
        const resolvedEmail = result.licenca.email ?? result.user?.email ?? email.trim().toLowerCase();
        setSignedInAccount({ email: resolvedEmail, licenca: result.licenca });
        setPassword('');
        setSuccessMsg(
          `Acesso confirmado! ${TIER_DISPLAY_LABEL[result.licenca.tier] ?? 'Licença sincronizada'}.`
        );
      } else {
        const result = await cadastrarComSenha(email, password);
        setPassword('');
        if (result.precisaConfirmarEmail) {
          setSuccessMsg(
            'Conta criada! Verifique sua caixa de entrada (e pasta de spam) para confirmar seu e-mail e depois faça login.'
          );
          setMode('login');
        } else {
          const licenca = result.licenca ?? {
            tier: 'free' as const,
            status: 'active',
            email: result.user?.email ?? email.trim().toLowerCase(),
            upgraded_at: null,
          };
          setSignedInAccount({
            email: licenca.email ?? result.user?.email ?? email.trim().toLowerCase(),
            licenca,
          });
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
    : mode === 'signup'
      ? 'Criar conta RobVox'
      : mode === 'forgot'
        ? 'Recuperar senha'
        : 'Entrar na sua conta';

  const modalSubtitle = signedInAccount
    ? 'Licença Perpétua vinculada ao seu e-mail autenticado'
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
                    {TIER_DISPLAY_LABEL[signedInAccount.licenca.tier] ?? 'Plano Free (1 dispositivo)'}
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
                    cores e fotos da aba Capturas permanecem 100% locais no aparelho.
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
