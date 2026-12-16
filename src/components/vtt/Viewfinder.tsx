"use client";

import { useEffect, useRef, useState } from "react";

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Visor da camera sobre o tabuleiro: cantos, REC e o contador da sessao.
 * `glitchKey` muda a cada golpe; `glitch` pede o tranco de imagem (critico/dano).
 * Nao recebe ponteiro: o tabuleiro continua clicavel por baixo.
 */
export default function Viewfinder({ recording, label, glitchKey, glitch }: { recording: boolean; label: string; glitchKey?: string | null; glitch?: boolean }) {
  const startRef = useRef(Date.now());
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - startRef.current) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // tranco de imagem curto nos momentos fortes (respeita reduzir movimento)
  useEffect(() => {
    if (!glitchKey || !glitch) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    document.body.classList.add("aq-glitch");
    const timer = window.setTimeout(() => document.body.classList.remove("aq-glitch"), 420);
    return () => {
      window.clearTimeout(timer);
      document.body.classList.remove("aq-glitch");
    };
  }, [glitch, glitchKey]);

  const h = Math.floor(elapsed / 3600);
  const m = Math.floor((elapsed % 3600) / 60);
  const s = elapsed % 60;

  return (
    <div className="aq-viewfinder" aria-hidden="true" data-recording={recording}>
      <span className="aq-vf-corner" data-pos="tl" />
      <span className="aq-vf-corner" data-pos="tr" />
      <span className="aq-vf-corner" data-pos="bl" />
      <span className="aq-vf-corner" data-pos="br" />
      <div className="aq-vf-timecode">
        <i />
        <span>{recording ? "REC" : "PLAY"}</span>
        <b>{pad(h)}:{pad(m)}:{pad(s)}</b>
      </div>
      <div className="aq-vf-label">{label}</div>
    </div>
  );
}
