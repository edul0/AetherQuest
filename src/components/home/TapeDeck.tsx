"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Crown, Play, Users } from "lucide-react";
import { Sigil } from "@/src/components/ui/Sigil";
import { getSessionWithTimeout, supabase } from "@/src/lib/supabase";
import { humanizeAuthError } from "@/src/components/auth/LoginScreen";

type DeckState = "idle" | "inserting" | "loading" | "booting" | "on";

type TapeDeckProps = {
  titleClass: string;
  osdClass: string;
  going: string | null;
  onGo: (path: string) => void;
};

const MENU = [
  { key: "mestre", label: "Mestre", hint: "Abrir e conduzir a mesa", path: "/mesa?papel=mestre", icon: Crown },
  { key: "jogador", label: "Jogador", hint: "Entrar com o código do mestre", path: "/mesa?papel=jogador", icon: Users },
] as const;

const STORAGE_KEY = "aq:tape-in";

function readInserted() {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeInserted(value: boolean) {
  try {
    if (value) window.sessionStorage.setItem(STORAGE_KEY, "1");
    else window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* sem storage: a fita so nao fica lembrada */
  }
}

/**
 * Tela inicial: uma TV de tubo sobre um videocassete e uma fita solta.
 * Arraste a fita ate a entrada (ou toque nela) para ligar a TV e abrir o menu.
 */
export default function TapeDeck({ titleClass, osdClass, going, onGo }: TapeDeckProps) {
  const [state, setState] = useState<DeckState>("idle");
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const [nearSlot, setNearSlot] = useState(false);
  const [flight, setFlight] = useState<{ x: number; y: number } | null>(null);
  const [selected, setSelected] = useState(0);
  // login dentro da TV: quem nao entrou ve o formulario na tela depois de colocar a fita
  const [auth, setAuth] = useState<"checking" | "out" | "in">("checking");
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  // link do APK so no navegador do Android (dentro do app ele ja esta instalado)
  const [showApk, setShowApk] = useState(false);
  useEffect(() => {
    const ua = navigator.userAgent;
    setShowApk(/Android/i.test(ua) && !/AetherQuestApp/.test(ua));
  }, []);
  const [authMsg, setAuthMsg] = useState("");
  const emailRef = useRef<HTMLInputElement>(null);
  const tapeRef = useRef<HTMLButtonElement>(null);
  const slotRef = useRef<HTMLDivElement>(null);
  const noiseRef = useRef<HTMLCanvasElement>(null);
  const menuRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const pointer = useRef<{ id: number; sx: number; sy: number; moved: boolean } | null>(null);
  const timers = useRef<number[]>([]);
  const stageRef = useRef<HTMLElement>(null);

  const reducedMotion = () =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // a fita ja colocada nesta sessao continua no aparelho
  useEffect(() => {
    if (readInserted()) setState("on");
    return () => timers.current.forEach((t) => window.clearTimeout(t));
  }, []);

  // camera na mao: a cena inclina levemente seguindo o ponteiro
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || reducedMotion()) return;
    let raf = 0;
    let tx = 0, ty = 0, cx = 0, cy = 0;
    const onMove = (event: PointerEvent) => {
      tx = (event.clientX / window.innerWidth) * 2 - 1;
      ty = (event.clientY / window.innerHeight) * 2 - 1;
    };
    const tick = () => {
      cx += (tx - cx) * 0.06;
      cy += (ty - cy) * 0.06;
      stage.style.setProperty("--px", cx.toFixed(3));
      stage.style.setProperty("--py", cy.toFixed(3));
      raf = window.requestAnimationFrame(tick);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    raf = window.requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.cancelAnimationFrame(raf);
    };
  }, []);

  // sessao: decide se a TV mostra o login ou o menu
  useEffect(() => {
    let alive = true;
    void getSessionWithTimeout(3500).then(({ session, timedOut }) => {
      // sem resposta do servidor: mostra o menu, e a pagina de destino cuida do login
      if (alive) setAuth(session || timedOut ? "in" : "out");
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (alive) setAuth(session ? "in" : "out");
    });
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (state === "on" && auth === "out") emailRef.current?.focus({ preventScroll: true });
  }, [state, auth]);

  const submitAuth = async (event: React.FormEvent) => {
    event.preventDefault();
    if (authBusy) return;
    const mail = email.trim();
    if (!mail || !password) {
      setAuthMsg("Preencha email e senha.");
      return;
    }
    if (authMode === "signup") {
      if (password.length < 6) return setAuthMsg("Use uma senha com pelo menos 6 caracteres.");
      if (password !== confirm) return setAuthMsg("A confirmação da senha não bate.");
    }
    setAuthBusy(true);
    setAuthMsg("");
    try {
      if (authMode === "signin") {
        const { data, error } = await supabase.auth.signInWithPassword({ email: mail, password });
        if (error) return setAuthMsg(humanizeAuthError(error.message));
        if (!data.session) return setAuthMsg("O login foi aceito, mas nenhuma sessão voltou. Tente de novo.");
        setPassword("");
        setAuth("in");
      } else {
        const { error } = await supabase.auth.signUp({
          email: mail,
          password,
          options: { emailRedirectTo: `${window.location.origin}/login?next=${encodeURIComponent("/")}` },
        });
        if (error) return setAuthMsg(humanizeAuthError(error.message));
        setAuthMode("signin");
        setPassword("");
        setConfirm("");
        setAuthMsg("Conta criada. Se pedir confirmação, confira seu email e depois entre.");
      }
    } catch (error) {
      console.error("[tv] erro no login", error);
      setAuthMsg("Não foi possível falar com o servidor agora.");
    } finally {
      setAuthBusy(false);
    }
  };

  const sendMagicLink = async () => {
    const mail = email.trim();
    if (!mail) return setAuthMsg("Digite seu email para receber o link.");
    setAuthBusy(true);
    setAuthMsg("");
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: mail,
        options: { emailRedirectTo: `${window.location.origin}/login?next=${encodeURIComponent("/")}` },
      });
      setAuthMsg(error ? humanizeAuthError(error.message) : "Link enviado. Confira a caixa de entrada e o spam.");
    } catch {
      setAuthMsg("Não foi possível enviar o link agora.");
    } finally {
      setAuthBusy(false);
    }
  };

  // chiado na tela enquanto nao ha imagem
  useEffect(() => {
    const canvas = noiseRef.current;
    if (!canvas || state === "on") return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = (canvas.width = 120);
    const h = (canvas.height = 90);
    const image = ctx.createImageData(w, h);
    let raf = 0;
    let last = 0;
    let band = 0;
    const still = reducedMotion();
    const draw = (time: number) => {
      raf = window.requestAnimationFrame(draw);
      if (time - last < 55) return;
      last = time;
      band = (band + 3) % h;
      for (let y = 0; y < h; y++) {
        const lift = Math.abs(y - band) < 6 ? 40 : 0;
        for (let x = 0; x < w; x++) {
          const v = Math.min(255, Math.random() * 150 + lift);
          const i = (y * w + x) * 4;
          image.data[i] = v;
          image.data[i + 1] = v * 0.94;
          image.data[i + 2] = v * 1.05;
          image.data[i + 3] = 255;
        }
      }
      ctx.putImageData(image, 0, 0);
      if (still) window.cancelAnimationFrame(raf);
    };
    raf = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(raf);
  }, [state]);

  // menu: foco no item escolhido quando a TV liga
  useEffect(() => {
    if (state === "on") menuRefs.current[selected]?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  const insert = useCallback(() => {
    if (state !== "idle") return;
    const tape = tapeRef.current?.getBoundingClientRect();
    const slot = slotRef.current?.getBoundingClientRect();
    setDrag(null);
    setNearSlot(false);
    writeInserted(true);
    if (reducedMotion() || !tape || !slot) {
      setState("on");
      return;
    }
    // voo da fita ate a boca do videocassete
    setFlight({
      x: slot.left + slot.width / 2 - (tape.left + tape.width / 2) + (drag?.x ?? 0),
      y: slot.top + slot.height / 2 - (tape.top + tape.height / 2) + (drag?.y ?? 0),
    });
    setState("inserting");
    later(() => setState("loading"), 650);
    later(() => setState("booting"), 650 + 520);
    later(() => setState("on"), 650 + 520 + 1300);
  }, [state, drag]);

  const eject = () => {
    writeInserted(false);
    setFlight(null);
    setSelected(0);
    setState("idle");
  };

  const isNearSlot = (dx: number, dy: number) => {
    const tape = tapeRef.current?.getBoundingClientRect();
    const slot = slotRef.current?.getBoundingClientRect();
    if (!tape || !slot) return false;
    // posicao da fita sem o arrasto aplicado + arrasto atual
    const cx = tape.left + tape.width / 2 - (drag?.x ?? 0) + dx;
    const cy = tape.top + tape.height / 2 - (drag?.y ?? 0) + dy;
    return cx > slot.left - 70 && cx < slot.right + 70 && cy > slot.top - 90 && cy < slot.bottom + 70;
  };

  const onPointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (state !== "idle") return;
    pointer.current = { id: event.pointerId, sx: event.clientX, sy: event.clientY, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const p = pointer.current;
    if (!p || p.id !== event.pointerId) return;
    const dx = event.clientX - p.sx;
    const dy = event.clientY - p.sy;
    if (!p.moved && Math.hypot(dx, dy) < 6) return;
    p.moved = true;
    setNearSlot(isNearSlot(dx, dy));
    setDrag({ x: dx, y: dy });
  };

  const onPointerUp = (event: React.PointerEvent<HTMLButtonElement>) => {
    const p = pointer.current;
    if (!p || p.id !== event.pointerId) return;
    pointer.current = null;
    if (!p.moved) {
      insert(); // toque simples tambem coloca a fita
      return;
    }
    if (nearSlot) insert();
    else {
      setDrag(null);
      setNearSlot(false);
    }
  };

  const onMenuKey = (event: React.KeyboardEvent) => {
    if (state !== "on" || auth !== "in") return;
    if ((event.target as HTMLElement).tagName === "INPUT") return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = (selected + (event.key === "ArrowDown" ? 1 : MENU.length - 1)) % MENU.length;
      setSelected(next);
      menuRefs.current[next]?.focus();
    }
  };

  // a fita e um objeto 3D: deitada no chao, levantada ao arrastar, de frente para a boca ao entrar
  const tapeVars = (vars: Record<string, string>) => vars as unknown as React.CSSProperties;
  const tapeStyle: React.CSSProperties =
    state === "inserting" || state === "loading" || state === "booting" || state === "on"
      ? tapeVars({ "--tx": `${flight?.x ?? 0}px`, "--ty": `${flight?.y ?? 0}px`, "--tz": state === "inserting" ? "40px" : "-90px", "--trx": "0deg", "--trz": "0deg", "--ts": "0.6" })
      : drag
        ? { ...tapeVars({ "--tx": `${drag.x}px`, "--ty": `${drag.y}px`, "--tz": "90px", "--trx": "14deg", "--trz": `${Math.max(-10, Math.min(10, drag.x / 28))}deg`, "--ts": "1.02" }), transition: "none" }
        : {};

  return (
    <section ref={stageRef} className="aq-deck" data-state={state} data-auth={auth} data-near={nearSlot} onKeyDown={onMenuKey}>
      <div className="aq-deck-glow" aria-hidden="true" />

      <div className="aq-deck-cam">
      <div className="aq-deck-rig">
      <div className="aq-deck-floor" aria-hidden="true" />

      <div className="aq-tv">
        <div className="aq-tv-screen">
          <canvas ref={noiseRef} className="aq-tv-noise" aria-hidden="true" />
          <div className="aq-tv-idle" aria-hidden={state === "on"}>
            <Sigil detail="simple" className="aq-tv-idle-sigil" />
            <p className={`${osdClass} aq-tv-nosignal`}>Sem sinal</p>
            <p className={`${osdClass} aq-tv-insert`}>Insira a fita</p>
          </div>

          <div className="aq-tv-menu" aria-hidden={state !== "on"}>
            <div className={`${osdClass} aq-tv-osd`}>
              <span>CH 03</span>
              <span className="aq-tv-osd-play"><Play size={11} className="fill-current" /> PLAY</span>
            </div>
            <Sigil className="aq-tv-menu-sigil" />
            <h1 className={`${titleClass} aq-tv-title`}>
              <span className="aq-title-glow">Aether</span>
              <span className="aq-shimmer-text">Quest</span>
            </h1>
            <p className="aq-tv-sub">{auth === "out" ? "Entre para abrir a mesa." : "Terror, mistério e aventura na mesma mesa."}</p>
            {auth === "out" ? (
              <form className="aq-tv-login" onSubmit={(event) => void submitAuth(event)} noValidate>
                <div className="aq-tv-login-tabs" role="tablist" aria-label="Entrar ou criar conta">
                  <button type="button" role="tab" aria-selected={authMode === "signin"} tabIndex={state === "on" ? 0 : -1} onClick={() => { setAuthMode("signin"); setAuthMsg(""); }}>Entrar</button>
                  <button type="button" role="tab" aria-selected={authMode === "signup"} tabIndex={state === "on" ? 0 : -1} onClick={() => { setAuthMode("signup"); setAuthMsg(""); }}>Criar conta</button>
                </div>
                <input ref={emailRef} className={`${osdClass} aq-tv-input`} type="email" autoComplete="email" placeholder="email" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} tabIndex={state === "on" ? 0 : -1} />
                <input className={`${osdClass} aq-tv-input`} type="password" autoComplete={authMode === "signin" ? "current-password" : "new-password"} placeholder="senha" aria-label="Senha" value={password} onChange={(e) => setPassword(e.target.value)} tabIndex={state === "on" ? 0 : -1} />
                {authMode === "signup" ? (
                  <input className={`${osdClass} aq-tv-input`} type="password" autoComplete="new-password" placeholder="confirmar senha" aria-label="Confirmar senha" value={confirm} onChange={(e) => setConfirm(e.target.value)} tabIndex={state === "on" ? 0 : -1} />
                ) : null}
                <button type="submit" className="aq-tv-login-submit" disabled={authBusy} tabIndex={state === "on" ? 0 : -1}>
                  <Play size={12} className="fill-current" />
                  {authBusy ? "Aguarde..." : authMode === "signin" ? "Entrar" : "Criar conta"}
                </button>
                <div className="aq-tv-login-links">
                  <button type="button" onClick={() => void sendMagicLink()} disabled={authBusy} tabIndex={state === "on" ? 0 : -1}>Link por email</button>
                  <a href="/login" tabIndex={state === "on" ? 0 : -1}>Esqueci a senha</a>
                </div>
                <p className={`${osdClass} aq-tv-login-msg`} role="status" aria-live="polite">{authMsg}</p>
              </form>
            ) : (
            <nav className="aq-tv-options" aria-label="Menu da fita">
                {MENU.map((item, index) => {
                  const Icon = item.icon;
                  const busy = going === item.path;
                  return (
                    <button
                      key={item.key}
                      ref={(node) => {
                        menuRefs.current[index] = node;
                      }}
                      type="button"
                      tabIndex={state === "on" ? 0 : -1}
                      className="aq-tv-option"
                      data-selected={selected === index}
                      disabled={Boolean(going)}
                      onMouseEnter={() => setSelected(index)}
                      onFocus={() => setSelected(index)}
                      onClick={() => onGo(item.path)}
                    >
                      <span className="aq-tv-option-cursor" aria-hidden="true"><Play size={12} className="fill-current" /></span>
                      <Icon size={16} strokeWidth={1.8} />
                      <span className="aq-tv-option-label">{busy ? "Abrindo..." : item.label}</span>
                      <span className="aq-tv-option-hint">{item.hint}</span>
                    </button>
                  );
                })}
                {showApk ? (
                  <a className="aq-tv-apk" href="/download/aetherquest.apk" download tabIndex={state === "on" ? 0 : -1}>
                    Baixar o app para Android
                  </a>
                ) : null}
              </nav>
            )}
          </div>

          <div className="aq-tv-glass" aria-hidden="true" />
          <div className="aq-tv-poweron" aria-hidden="true" />
        </div>
        {/* gabinete renderizado no Blender; a tela e um recorte transparente por cima do menu */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="aq-tv-shell" src="/home/tv.webp" alt="" draggable={false} />
        <span className="aq-tv-power-led" aria-hidden="true" />
        <div className="aq-tv-side" aria-hidden="true">
          <span className="aq-tv-knob" />
          <span className="aq-tv-knob aq-tv-knob-small" />
          <span className="aq-tv-grille" />
          <span className="aq-tv-led" />
        </div>
      </div>

      <div className="aq-vcr">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="aq-vcr-shell" src="/home/vcr.webp" alt="" draggable={false} />
        <span className={`${osdClass} aq-vcr-clock`}>{state === "idle" ? "--:--" : state === "on" ? "PLAY" : "LOAD"}</span>
        <div ref={slotRef} className="aq-vcr-slot" aria-hidden="true"><span /></div>
        <button type="button" className={`${osdClass} aq-vcr-eject`} onClick={eject} disabled={state !== "on"}>
          Ejetar
        </button>
        <span className="aq-vcr-led" aria-hidden="true" />
      </div>

      <button
        ref={tapeRef}
        type="button"
        className="aq-tape"
        style={tapeStyle}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          pointer.current = null;
          setDrag(null);
          setNearSlot(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            insert();
          }
        }}
        tabIndex={state === "idle" ? 0 : -1}
        aria-label="Fita AetherQuest: coloque no videocassete para abrir o menu"
        data-label={state === "idle" ? "Fita VHS: colocar no aparelho" : undefined}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="aq-tape-shell" src="/home/tape.webp" alt="" draggable={false} />
        <span className="aq-tape-label">
          <Sigil detail="simple" className="aq-tape-label-sigil" />
          <span className={`${titleClass} aq-tape-label-title`}>AetherQuest</span>
          <span className="aq-tape-label-note">fita 01 · não rebobinar</span>
        </span>
        <span className="aq-tape-window" aria-hidden="true">
          <i className="aq-tape-reel" />
          <i className="aq-tape-reel" />
        </span>
      </button>

      </div>
      </div>

      <p className={`${osdClass} aq-deck-hint`} aria-hidden={state !== "idle"}>
        Arraste a fita até o videocassete ou toque nela
      </p>
    </section>
  );
}
