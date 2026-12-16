"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, Crown, Play, Users } from "lucide-react";
import { Sigil } from "@/src/components/ui/Sigil";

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
  { key: "fichas", label: "Fichas", hint: "Seus personagens", path: "/fichas", icon: BookOpen },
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
  const tapeRef = useRef<HTMLButtonElement>(null);
  const slotRef = useRef<HTMLDivElement>(null);
  const noiseRef = useRef<HTMLCanvasElement>(null);
  const menuRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const pointer = useRef<{ id: number; sx: number; sy: number; moved: boolean } | null>(null);
  const timers = useRef<number[]>([]);
  const stageRef = useRef<HTMLElement>(null);
  const [clock, setClock] = useState({ tc: "00:00:00:00", date: "" });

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

  // timecode da gravacao (horas:min:seg:quadros desde que a pagina abriu)
  useEffect(() => {
    const start = performance.now();
    const months = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
    const d = new Date();
    const date = `${months[d.getMonth()]} ${String(d.getDate()).padStart(2, "0")} ${d.getFullYear()}`;
    const p2 = (n: number) => String(n).padStart(2, "0");
    const timer = window.setInterval(() => {
      const ms = performance.now() - start;
      const total = Math.floor(ms / 1000);
      const frames = Math.floor((ms % 1000) / (1000 / 30));
      setClock({ tc: `${p2(Math.floor(total / 3600))}:${p2(Math.floor(total / 60) % 60)}:${p2(total % 60)}:${p2(frames)}`, date });
    }, 100);
    return () => window.clearInterval(timer);
  }, []);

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
    if (state !== "on") return;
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
    <>
      <div className="aq-footage" data-state={state} aria-hidden="true">
        <span className={`${osdClass} aq-footage-rec`}><i /> REC</span>
        <span className={`${osdClass} aq-footage-tc`}>{clock.tc}</span>
        <span className={`${osdClass} aq-footage-cam`}>CAM 02 · SP</span>
        <span className={`${osdClass} aq-footage-date`}>{clock.date}</span>
        <span className="aq-footage-track" />
        <span className="aq-footage-vignette" />
      </div>

    <section ref={stageRef} className="aq-deck" data-state={state} data-near={nearSlot} onKeyDown={onMenuKey}>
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
            <p className="aq-tv-sub">Terror, mistério e aventura na mesma mesa.</p>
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
            </nav>
          </div>

          <div className="aq-tv-glass" aria-hidden="true" />
          <div className="aq-tv-poweron" aria-hidden="true" />
        </div>
        <div className="aq-tv-side" aria-hidden="true">
          <span className="aq-tv-knob" />
          <span className="aq-tv-knob aq-tv-knob-small" />
          <span className="aq-tv-grille" />
          <span className="aq-tv-led" />
        </div>
      </div>

      <div className="aq-vcr">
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
      >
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
    </>
  );
}
