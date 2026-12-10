"use client";

import { useEffect, useRef } from "react";
import type { AmbiancePreset } from "@/src/lib/types";

/**
 * Paisagem sonora ambiente sintetizada por Web Audio (sem arquivos).
 * Casa com o preset visual da cena: chuva, vento (neve/poeira), brasas, arcano.
 * Opt-in (precisa de gesto do usuario para destravar o audio no mobile).
 */
export function useAmbientAudio(preset: AmbiancePreset, enabled: boolean) {
  const ctxRef = useRef<AudioContext | null>(null);
  const masterRef = useRef<GainNode | null>(null);
  const voicesRef = useRef<any[]>([]);
  const noiseBufRef = useRef<AudioBuffer | null>(null);

  const ensureCtx = () => {
    if (ctxRef.current) return ctxRef.current;
    const Ctx = (window.AudioContext || (window as any).webkitAudioContext) as typeof AudioContext | undefined;
    if (!Ctx) return null;
    const ctx = new Ctx();
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    ctxRef.current = ctx;
    masterRef.current = master;
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    noiseBufRef.current = buf;
    return ctx;
  };

  const teardown = () => {
    voicesRef.current.forEach((n) => {
      try { n.stop?.(); } catch { /* noop */ }
      try { n.disconnect?.(); } catch { /* noop */ }
    });
    voicesRef.current = [];
  };

  const build = (ctx: AudioContext, master: GainNode, p: AmbiancePreset) => {
    const out: any[] = [];
    const push = (...n: any[]) => out.push(...n);
    const noise = () => {
      const s = ctx.createBufferSource();
      s.buffer = noiseBufRef.current!;
      s.loop = true;
      return s;
    };
    const filter = (type: BiquadFilterType, freq: number, q = 0.7) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      return f;
    };
    const gain = (v: number) => {
      const g = ctx.createGain();
      g.gain.value = v;
      return g;
    };
    const lfo = (freq: number, depth: number, target: AudioParam) => {
      const o = ctx.createOscillator();
      o.frequency.value = freq;
      const g = gain(depth);
      o.connect(g);
      g.connect(target);
      o.start();
      push(o, g);
    };
    const drone = (freq: number, vol: number, type: OscillatorType = "sine") => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      const g = gain(vol);
      o.connect(g);
      g.connect(master);
      o.start();
      push(o, g);
    };

    if (p === "rain") {
      const s = noise(); const bp = filter("bandpass", 1500, 0.5); const g = gain(0.5);
      s.connect(bp); bp.connect(g); g.connect(master); s.start(); push(s, bp, g);
      const s2 = noise(); const lp = filter("lowpass", 480); const g2 = gain(0.28);
      s2.connect(lp); lp.connect(g2); g2.connect(master); s2.start(); push(s2, lp, g2);
      lfo(0.13, 0.12, g.gain);
    } else if (p === "snow" || p === "dust") {
      const s = noise(); const lp = filter("lowpass", 300); const g = gain(0.34);
      s.connect(lp); lp.connect(g); g.connect(master); s.start(); push(s, lp, g);
      lfo(0.06, 170, lp.frequency);
      lfo(0.09, 0.12, g.gain);
    } else if (p === "embers") {
      drone(70, 0.16); drone(105, 0.07);
      const s = noise(); const hp = filter("highpass", 2600); const g = gain(0.05);
      s.connect(hp); hp.connect(g); g.connect(master); s.start(); push(s, hp, g);
      lfo(6.5, 0.1, g.gain);
    } else if (p === "arcane") {
      [110, 164.81, 220].forEach((f, i) => {
        const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = f;
        const g = gain(0.05); o.connect(g); g.connect(master); o.start(); push(o, g);
        lfo(0.05 + i * 0.025, 0.03, g.gain);
      });
    }
    return out;
  };

  useEffect(() => {
    if (!enabled) {
      const ctx = ctxRef.current; const master = masterRef.current;
      if (ctx && master) {
        const now = ctx.currentTime;
        master.gain.cancelScheduledValues(now);
        master.gain.setValueAtTime(master.gain.value, now);
        master.gain.linearRampToValueAtTime(0, now + 0.6);
        window.setTimeout(() => { teardown(); void ctx.suspend(); }, 700);
      }
      return;
    }

    const ctx = ensureCtx();
    if (!ctx || !masterRef.current) return;
    if (ctx.state === "suspended") void ctx.resume();
    teardown();
    if (preset !== "none") voicesRef.current = build(ctx, masterRef.current, preset);
    const target = preset === "none" ? 0 : 0.32;
    const now = ctx.currentTime;
    masterRef.current.gain.cancelScheduledValues(now);
    masterRef.current.gain.setValueAtTime(masterRef.current.gain.value, now);
    masterRef.current.gain.linearRampToValueAtTime(target, now + 1.6);
  }, [preset, enabled]);

  // som ligado por padrao: o navegador so libera audio depois de um gesto,
  // entao retoma o contexto no primeiro toque/clique
  useEffect(() => {
    if (!enabled) return;
    const resume = () => {
      const ctx = ctxRef.current;
      if (ctx && ctx.state === "suspended") void ctx.resume();
    };
    window.addEventListener("pointerdown", resume, { passive: true });
    window.addEventListener("keydown", resume);
    return () => {
      window.removeEventListener("pointerdown", resume);
      window.removeEventListener("keydown", resume);
    };
  }, [enabled]);

  useEffect(() => () => { teardown(); try { ctxRef.current?.close(); } catch { /* noop */ } }, []);
}
