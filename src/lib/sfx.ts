"use client";

// ─────────────────────────────────────────────────────────────────────────
// Efeitos sonoros da mesa, sintetizados por Web Audio (sem arquivos).
// Um contexto so, destravado no primeiro toque/clique (regra do mobile).
// Volume baixo e curto: realca a acao sem cansar a sessao.
// ─────────────────────────────────────────────────────────────────────────

export type SfxName =
  | "diceThrow"
  | "diceLand"
  | "crit"
  | "fumble"
  | "pickup"
  | "drop"
  | "step"
  | "hit"
  | "miss"
  | "ping"
  | "turn"
  | "reveal"
  | "ritual";

const STORAGE_KEY = "aq:sound";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let enabled = true;
let unlockBound = false;
const lastPlayed = new Map<string, number>();

function readEnabled() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw === null ? true : raw === "1";
  } catch {
    return true;
  }
}

function ensure(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (ctx) return ctx;
  const Ctx = (window.AudioContext || (window as any).webkitAudioContext) as typeof AudioContext | undefined;
  if (!Ctx) return null;
  ctx = new Ctx();
  master = ctx.createGain();
  master.gain.value = 0.55;
  master.connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return ctx;
}

/** Liga o destravamento do audio no primeiro gesto do usuario. */
export function bindSfxUnlock() {
  if (unlockBound || typeof window === "undefined") return;
  unlockBound = true;
  enabled = readEnabled();
  const unlock = () => {
    const c = ensure();
    if (c && c.state === "suspended") void c.resume();
  };
  window.addEventListener("pointerdown", unlock, { passive: true });
  window.addEventListener("keydown", unlock);
}

export function isSfxEnabled() {
  return enabled;
}

export function setSfxEnabled(value: boolean) {
  enabled = value;
  try {
    window.localStorage.setItem(STORAGE_KEY, value ? "1" : "0");
  } catch {
    /* sem storage: so vale nesta aba */
  }
}

// ── blocos de sintese ────────────────────────────────────────────────────
function env(c: AudioContext, at: number, peak: number, attack: number, decay: number) {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  g.connect(master!);
  return g;
}

function tone(c: AudioContext, at: number, freq: number, type: OscillatorType, peak: number, decay: number, slideTo?: number) {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, at + decay);
  o.connect(env(c, at, peak, 0.005, decay));
  o.start(at);
  o.stop(at + decay + 0.05);
}

function burst(c: AudioContext, at: number, freq: number, q: number, peak: number, decay: number, type: BiquadFilterType = "bandpass") {
  const src = c.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  src.connect(f);
  f.connect(env(c, at, peak, 0.002, decay));
  src.start(at, Math.random() * 0.5);
  src.stop(at + decay + 0.05);
}

// clique de dado em madeira: estalo agudo + corpo curto
function click(c: AudioContext, at: number, strength: number) {
  burst(c, at, 2600 + Math.random() * 1800, 6, 0.32 * strength, 0.045);
  tone(c, at, 700 + Math.random() * 500, "triangle", 0.08 * strength, 0.05);
}

const RECIPES: Record<SfxName, (c: AudioContext, t: number) => void> = {
  diceThrow: (c, t) => {
    // chacoalhar na mao + quiques que perdem forca
    for (let i = 0; i < 5; i += 1) burst(c, t + i * 0.045, 1800, 3, 0.14, 0.04);
    const hits = [0.32, 0.52, 0.68, 0.8, 0.9, 0.98, 1.05];
    hits.forEach((h, i) => click(c, t + h + Math.random() * 0.03, 1 - i * 0.12));
  },
  diceLand: (c, t) => {
    click(c, t, 0.8);
    burst(c, t, 220, 1.2, 0.12, 0.09, "lowpass");
  },
  crit: (c, t) => {
    // acorde maior brilhante, como moeda de ouro caindo
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(c, t + i * 0.06, f, "triangle", 0.12, 1.1));
    tone(c, t, 2093, "sine", 0.05, 1.4);
  },
  ritual: (c, t) => {
    // sino distante + acorde que sobe + sopro: o circulo se fechando
    tone(c, t, 196, "sine", 0.06, 1.8, 220);
    tone(c, t + 0.08, 293, "sine", 0.05, 1.6, 330);
    tone(c, t + 0.16, 440, "triangle", 0.035, 1.4, 494);
    tone(c, t + 0.9, 880, "sine", 0.04, 1.2);
    burst(c, t + 0.85, 1200, 2, 0.06, 0.9, "bandpass");
  },
  reveal: (c, t) => {
    // estalo de fita + zumbido grave que sobe e um guincho dissonante
    burst(c, t, 2400, 0.7, 0.22, 0.18, "highpass");
    tone(c, t, 55, "sawtooth", 0.12, 2.2, 49);
    tone(c, t + 0.05, 58, "sawtooth", 0.1, 2.2, 52);
    tone(c, t + 0.35, 880, "triangle", 0.035, 1.4, 940);
    tone(c, t + 0.38, 932, "triangle", 0.03, 1.4, 990);
    burst(c, t + 0.4, 400, 1, 0.08, 1.6, "lowpass");
  },
  fumble: (c, t) => {
    // descida grave e dissonante
    tone(c, t, 220, "sawtooth", 0.09, 0.9, 82);
    tone(c, t + 0.02, 233, "sawtooth", 0.07, 0.9, 87);
    burst(c, t, 160, 1, 0.12, 0.5, "lowpass");
  },
  pickup: (c, t) => {
    tone(c, t, 420, "sine", 0.06, 0.12, 620);
    burst(c, t, 3000, 4, 0.05, 0.03);
  },
  drop: (c, t) => {
    // miniatura batendo na mesa
    burst(c, t, 260, 1.4, 0.22, 0.12, "lowpass");
    tone(c, t, 180, "sine", 0.12, 0.12, 90);
    click(c, t + 0.005, 0.45);
  },
  step: (c, t) => {
    burst(c, t, 420 + Math.random() * 160, 1.8, 0.06, 0.06, "lowpass");
  },
  hit: (c, t) => {
    // pancada surda + estalo
    tone(c, t, 140, "sine", 0.3, 0.22, 55);
    burst(c, t, 1400, 0.9, 0.25, 0.12);
    burst(c, t + 0.01, 300, 1, 0.2, 0.18, "lowpass");
  },
  miss: (c, t) => {
    // lamina cortando o ar
    const src = c.createBufferSource();
    src.buffer = noise;
    const f = c.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = 2.5;
    f.frequency.setValueAtTime(600, t);
    f.frequency.exponentialRampToValueAtTime(3600, t + 0.22);
    src.connect(f);
    f.connect(env(c, t, 0.16, 0.06, 0.2));
    src.start(t);
    src.stop(t + 0.32);
  },
  ping: (c, t) => {
    tone(c, t, 1318.5, "sine", 0.1, 0.6);
    tone(c, t + 0.09, 1975.5, "sine", 0.06, 0.7);
  },
  turn: (c, t) => {
    // sino ritual grave
    tone(c, t, 196, "sine", 0.16, 1.6);
    tone(c, t, 392.4, "sine", 0.06, 1.2);
    tone(c, t, 587.3, "triangle", 0.03, 0.9);
  },
};

/**
 * Toca um efeito. `minGapMs` evita metralhar o mesmo som (passos, cliques).
 */
export function playSfx(name: SfxName, options?: { minGapMs?: number; key?: string; delayMs?: number }) {
  if (!enabled || typeof window === "undefined") return;
  const c = ensure();
  if (!c || c.state !== "running" || !master) return;
  const key = options?.key ?? name;
  const now = performance.now();
  const gap = options?.minGapMs ?? 0;
  if (gap && now - (lastPlayed.get(key) ?? 0) < gap) return;
  lastPlayed.set(key, now);
  try {
    RECIPES[name](c, c.currentTime + 0.01 + (options?.delayMs ?? 0) / 1000);
  } catch {
    /* audio indisponivel: segue sem som */
  }
}
