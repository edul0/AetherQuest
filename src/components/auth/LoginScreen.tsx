"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Dices, KeyRound, Mail, Map, Shield, Sparkles, Swords } from "lucide-react";
import { supabase } from "@/src/lib/supabase";
import { Button, Input, Alert } from "@/src/components/ui";
import { Sigil } from "@/src/components/ui/Sigil";
import { osdFont } from "@/src/lib/fonts";

type AuthMode = "signin" | "signup" | "recovery";

const ERROR_FEEDBACK = /não foi possível|inválid|não bate|expirou|erro|muitos emails|não foi confirmado|já existe|falh/i;
const SUCCESS_FEEDBACK = /sucesso|realizado|enviado|reenviamos|criada|validado|salva/i;

const BRAND_POINTS = [
  { icon: Map, text: "Mesa em perspectiva com personagens em pé" },
  { icon: Dices, text: "Dados na tela para a mesa inteira" },
  { icon: Swords, text: "Combate e névoa direto no tabuleiro" },
];

type LoginScreenProps = {
  nextPath?: string;
  recoveryType?: string;
};

const AUTH_HANDOFF_KEY = "aq-auth-handoff";
const DEFAULT_AFTER_LOGIN_PATH = "/fichas";

export function humanizeAuthError(message: string) {
  const lower = message.toLowerCase();

  if (lower.includes("email rate limit exceeded") || lower.includes("rate limit")) {
    return "Muitos emails foram enviados em pouco tempo. Espere alguns minutos antes de tentar de novo.";
  }

  if (lower.includes("invalid login credentials")) {
    return "Email ou senha inválidos.";
  }

  if (lower.includes("email not confirmed")) {
    return "Seu email ainda não foi confirmado. Confira sua caixa de entrada.";
  }

  if (lower.includes("user already registered")) {
    return "Já existe uma conta com esse email.";
  }

  if (lower.includes("password should be at least")) {
    return "Use uma senha com pelo menos 6 caracteres.";
  }

  if (lower.includes("jwt expired") || lower.includes("refresh token")) {
    return "Sua sessão antiga expirou. Entre novamente para continuar.";
  }

  return message;
}

function setAuthHandoff() {
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem(AUTH_HANDOFF_KEY, String(Date.now()));
}

function clearAuthHandoff() {
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(AUTH_HANDOFF_KEY);
}

function getSafeNextPath(nextPath?: string) {
  if (!nextPath || !nextPath.startsWith("/")) return DEFAULT_AFTER_LOGIN_PATH;
  if (nextPath.startsWith("/login")) return DEFAULT_AFTER_LOGIN_PATH;
  return nextPath;
}

export default function LoginScreen({ nextPath = DEFAULT_AFTER_LOGIN_PATH, recoveryType }: LoginScreenProps) {
  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [pendingConfirmEmail, setPendingConfirmEmail] = useState<string | null>(null);
  const [hasActiveSession, setHasActiveSession] = useState(false);
  const redirectingRef = useRef(false);

  const destinationPath = useMemo(() => getSafeNextPath(nextPath), [nextPath]);

  const hasRecoveryMarker = useMemo(() => {
    if (typeof window === "undefined") return recoveryType === "recovery";
    return recoveryType === "recovery" || window.location.hash.includes("type=recovery");
  }, [recoveryType]);

  const goTo = useCallback((path: string) => {
    if (typeof window === "undefined" || redirectingRef.current) return;
    redirectingRef.current = true;
    window.location.assign(new URL(path, window.location.origin).toString());
  }, []);

  const getValidSession = useCallback(async () => {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    if (!data.session) return null;

    const expiresAt = data.session.expires_at ? data.session.expires_at * 1000 : 0;
    const mustRefresh = !expiresAt || expiresAt - Date.now() < 60_000;

    if (!mustRefresh) return data.session;

    const refreshed = await supabase.auth.refreshSession();
    if (refreshed.error || !refreshed.data.session) {
      await supabase.auth.signOut();
      clearAuthHandoff();
      return null;
    }

    return refreshed.data.session;
  }, []);

  const validateAndRedirect = useCallback(
    async (message = "Sessão encontrada. Abrindo destino...") => {
      if (hasRecoveryMarker || redirectingRef.current) return;

      try {
        const session = await getValidSession();
        if (!session) {
          setHasActiveSession(false);
          setFeedback((current) => current || "");
          return;
        }

        setHasActiveSession(true);
        clearAuthHandoff();
        setFeedback(message);
        goTo(destinationPath);
      } catch (error) {
        console.error("[login] sessao invalida", error);
        await supabase.auth.signOut();
        clearAuthHandoff();
        setHasActiveSession(false);
        setFeedback("Sua sessão antiga expirou. Entre novamente para continuar.");
      }
    },
    [destinationPath, getValidSession, goTo, hasRecoveryMarker],
  );

  useEffect(() => {
    let active = true;

    if (hasRecoveryMarker) {
      setMode("recovery");
      setFeedback("Abra o link recebido e escolha sua nova senha.");
    } else {
      void validateAndRedirect();
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;

      if (event === "PASSWORD_RECOVERY") {
        redirectingRef.current = false;
        setMode("recovery");
        setSending(false);
        setFeedback("Link de recuperação validado. Agora defina sua nova senha.");
        return;
      }

      if (event === "SIGNED_OUT" || !session) {
        redirectingRef.current = false;
        setHasActiveSession(false);
        return;
      }

      if (!hasRecoveryMarker) {
        void validateAndRedirect("Login realizado. Abrindo destino...");
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [hasRecoveryMarker, validateAndRedirect]);

  const signInWithPassword = async () => {
    if (!email.trim() || !password.trim()) {
      setFeedback("Preencha email e senha para entrar.");
      return;
    }

    setSending(true);
    setFeedback("");
    setPendingConfirmEmail(null);
    redirectingRef.current = false;

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        clearAuthHandoff();
        if (error.message.toLowerCase().includes("email not confirmed")) {
          setPendingConfirmEmail(email.trim());
        }
        setFeedback(humanizeAuthError(error.message));
        return;
      }

      if (!data.session) {
        clearAuthHandoff();
        setFeedback("O login foi aceito, mas nenhuma sessão foi retornada pelo Supabase.");
        return;
      }

      await supabase.auth.setSession({
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
      });

      setHasActiveSession(true);
      setAuthHandoff();
      setFeedback("Login realizado. Abrindo destino...");
      goTo(destinationPath);
    } catch (error) {
      console.error("[login] erro inesperado no signIn", error);
      clearAuthHandoff();
      setFeedback("Não foi possível entrar agora. Tente novamente em instantes.");
    } finally {
      setSending(false);
    }
  };

  const signUpWithPassword = async () => {
    if (!email.trim() || !password.trim()) {
      setFeedback("Preencha email e senha para criar sua conta.");
      return;
    }

    if (password.length < 6) {
      setFeedback("Use uma senha com pelo menos 6 caracteres.");
      return;
    }

    if (password !== confirmPassword) {
      setFeedback("A confirmação da senha não bate.");
      return;
    }

    setSending(true);
    setFeedback("");

    try {
      const { error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/login?next=${encodeURIComponent(destinationPath)}`,
        },
      });

      if (error) {
        setFeedback(humanizeAuthError(error.message));
        return;
      }

      setFeedback("Conta criada. Se o Supabase pedir confirmação por email, confirme e depois entre com sua senha.");
      setMode("signin");
      setPassword("");
      setConfirmPassword("");
    } catch (error) {
      console.error("[login] erro inesperado no signUp", error);
      setFeedback("Não foi possível criar a conta agora. Tente novamente em instantes.");
    } finally {
      setSending(false);
    }
  };

  const reenviarConfirmacao = async () => {
    const target = (pendingConfirmEmail ?? email).trim();
    if (!target) {
      setFeedback("Informe o email para reenviar a confirmação.");
      return;
    }

    setSending(true);
    setFeedback("");

    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: target,
        options: {
          emailRedirectTo: `${window.location.origin}/login?next=${encodeURIComponent(destinationPath)}`,
        },
      });

      if (error) {
        setFeedback(humanizeAuthError(error.message));
        return;
      }

      setFeedback("Reenviamos a confirmação. Verifique a caixa de entrada E a pasta de spam.");
    } catch (error) {
      console.error("[login] erro ao reenviar confirmacao", error);
      setFeedback("Não foi possível reenviar agora. Tente novamente em instantes.");
    } finally {
      setSending(false);
    }
  };

  const enviarLinkMagico = async () => {
    if (!email.trim()) {
      setFeedback("Informe um email para receber o link.");
      return;
    }

    setSending(true);
    setFeedback("");

    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          emailRedirectTo: `${window.location.origin}/login?next=${encodeURIComponent(destinationPath)}`,
        },
      });

      if (error) {
        setFeedback(humanizeAuthError(error.message));
        return;
      }

      setFeedback("Link magico enviado. Confira a caixa de entrada E o spam (pode demorar 1-2 min).");
    } catch (error) {
      console.error("[login] erro inesperado no magic link", error);
      setFeedback("Não foi possível enviar o link agora. Tente novamente em instantes.");
    } finally {
      setSending(false);
    }
  };

  const recuperarSenha = async () => {
    if (!email.trim()) {
      setFeedback("Informe o email da conta para recuperar a senha.");
      return;
    }

    setSending(true);
    setFeedback("");

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/login?type=recovery&next=${encodeURIComponent(destinationPath)}`,
      });

      if (error) {
        setFeedback(humanizeAuthError(error.message));
        return;
      }

      setFeedback("Email de recuperação enviado. Abra o link (confira também o spam) para redefinir a senha.");
    } catch (error) {
      console.error("[login] erro inesperado no reset", error);
      setFeedback("Não foi possível enviar o email de recuperação agora. Tente novamente em instantes.");
    } finally {
      setSending(false);
    }
  };

  const redefinirSenha = async () => {
    if (!password.trim()) {
      setFeedback("Digite a nova senha.");
      return;
    }

    if (password.length < 6) {
      setFeedback("Use uma senha com pelo menos 6 caracteres.");
      return;
    }

    if (password !== confirmPassword) {
      setFeedback("A confirmação da senha não bate.");
      return;
    }

    setSending(true);
    setFeedback("");

    try {
      const { error } = await supabase.auth.updateUser({ password });

      if (error) {
        setFeedback(humanizeAuthError(error.message));
        return;
      }

      await supabase.auth.signOut();
      clearAuthHandoff();
      redirectingRef.current = false;
      setHasActiveSession(false);
      setFeedback("Senha atualizada com sucesso. Entre novamente com a nova senha.");
      setMode("signin");
      setPassword("");
      setConfirmPassword("");
    } catch (error) {
      console.error("[login] erro inesperado ao redefinir senha", error);
      setFeedback("Não foi possível salvar a nova senha agora. Tente novamente em instantes.");
    } finally {
      setSending(false);
    }
  };

  const feedbackIsError = ERROR_FEEDBACK.test(feedback);
  const feedbackIsSuccess = !feedbackIsError && SUCCESS_FEEDBACK.test(feedback);

  return (
    <main className={`aq-login aq-login-contract ${osdFont.variable}`}>
      {/* a mesa PS1 da investigacao: o login e um termo em papel para preencher */}
      <div className="aq-login-room" aria-hidden="true" />
      <div className="aq-login-scan" aria-hidden="true" />
      <section className="aq-login-brand">
        <p className="aq-login-osd" aria-hidden="true"><span className="aq-login-rec" />REC · CANAL 3</p>
        <div className="aq-login-sigil" aria-hidden="true">
          <Sigil />
        </div>
        <div className="aq-rise" style={{ "--i": 0 } as React.CSSProperties}>
          <span className="aq-kicker">{hasActiveSession ? "Sessão validada" : "Acesso protegido"}</span>
        </div>
        <h1 className="aq-login-title aq-rise" style={{ "--i": 1 } as React.CSSProperties}>
          <span className="aq-title-glow">Aether</span>
          <span className="aq-shimmer-text">Quest</span>
        </h1>
        <p className="aq-login-lead aq-rise" style={{ "--i": 2 } as React.CSSProperties}>
          A mesa está posta. Entre para abrir suas fichas e chamar o grupo.
        </p>
        <ul className="aq-login-points">
          {BRAND_POINTS.map((point, index) => {
            const Icon = point.icon;
            return (
              <li key={point.text} className="aq-rise" style={{ "--i": 3 + index } as React.CSSProperties}>
                <span className="aq-login-point-icon">
                  <Icon size={15} />
                </span>
                {point.text}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="aq-login-card aq-surface aq-rise" style={{ "--i": 2 } as React.CSSProperties}>
        <span className="aq-login-stamp" aria-hidden="true">Confidencial</span>
        <p className="aq-login-docno" aria-hidden="true">Doc. nº 0047 · via do agente</p>
        <div className="mb-6 flex items-center gap-3">
          <span className="aq-login-badge">
            <Shield size={16} />
          </span>
          <div>
            <h2 className="aq-login-card-title">
              {mode === "recovery" ? "Nova assinatura" : mode === "signin" ? "Termo de retorno" : "Termo de admissão"}
            </h2>
            <p className="aq-login-card-sub">
              {mode === "recovery" ? "Defina a nova senha da sua conta." : mode === "signin" ? "Agente já registrado: preencha e assine." : "Preencha os campos e assine para entrar na equipe."}
            </p>
          </div>
        </div>

        {mode !== "recovery" && (
          <div className="aq-login-tabs" data-mode={mode} role="tablist">
            <span className="aq-login-tabs-indicator" aria-hidden="true" />
            <button type="button" role="tab" aria-selected={mode === "signin"} onClick={() => setMode("signin")}>
              Entrar
            </button>
            <button type="button" role="tab" aria-selected={mode === "signup"} onClick={() => setMode("signup")}>
              Criar conta
            </button>
          </div>
        )}

        {feedback && (
          <Alert
            variant={feedbackIsError ? "error" : feedbackIsSuccess ? "success" : "info"}
            title={feedbackIsError ? "Algo deu errado" : feedbackIsSuccess ? "Pronto" : "Aviso"}
            description={feedback}
            className="mb-5 aq-rise"
            onClose={() => setFeedback("")}
          />
        )}

        <form
          key={mode}
          className="aq-login-form"
          onSubmit={(event) => {
            event.preventDefault();
            void (mode === "signin" ? signInWithPassword() : mode === "signup" ? signUpWithPassword() : redefinirSenha());
          }}
        >
          {mode !== "recovery" && (
            <Input
              label="E-mail do agente"
              type="email"
              autoComplete="email"
              icon={<Mail size={17} />}
              placeholder="seu@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={sending}
            />
          )}

          <Input
            label={mode === "recovery" ? "Nova assinatura (senha)" : "Assinatura (senha)"}
            type="password"
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
            icon={<KeyRound size={17} />}
            placeholder={mode === "signin" ? "Sua senha" : "Crie uma senha"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={sending}
          />

          {mode !== "signin" && (
            <Input
              label="Repita a assinatura"
              type="password"
              autoComplete="new-password"
              icon={<KeyRound size={17} />}
              placeholder="Repita a senha"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              disabled={sending}
            />
          )}

          <Button type="submit" variant="primary" size="lg" className="mt-2 w-full" loading={sending}>
            {sending ? "Carimbando..." : mode === "signin" ? "Assinar e entrar" : mode === "signup" ? "Assinar o termo" : "Salvar assinatura"}
            {!sending ? <ChevronRight size={16} /> : null}
          </Button>
        </form>

        {mode === "signin" && (
          <div className="mt-4 grid gap-2">
            {pendingConfirmEmail && (
              <Button variant="primary" size="md" className="w-full" onClick={reenviarConfirmacao} disabled={sending}>
                Reenviar email de confirmação
              </Button>
            )}
            <div className="aq-login-divider">
              <span>ou</span>
            </div>
            <Button variant="secondary" size="md" className="w-full" icon={<Sparkles size={14} />} onClick={enviarLinkMagico} disabled={sending}>
              Entrar com link mágico
            </Button>
            <button type="button" className="aq-login-link" onClick={recuperarSenha} disabled={sending}>
              Esqueci minha senha
            </button>
          </div>
        )}

        {mode === "recovery" && (
          <button type="button" className="aq-login-link mt-4 w-full" onClick={() => setMode("signin")} disabled={sending}>
            Voltar ao login
          </button>
        )}
      </section>
    </main>
  );
}
