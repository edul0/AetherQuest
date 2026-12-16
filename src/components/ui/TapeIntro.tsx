"use client";

import { useEffect, useRef, useState } from "react";
import { Play } from "lucide-react";

const KEY = "aq:intro-seen";

/**
 * Abertura de fita: PLAY, estatica, o titulo resolvendo no meio do chiado e a
 * pagina se revelando. Uma vez por sessao do navegador; clique, toque ou
 * qualquer tecla pula. Com "reduzir movimento" nao aparece.
 */
export default function TapeIntro() {
  const [phase, setPhase] = useState<"off" | "static" | "title" | "out">("off");
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let seen = false;
    try {
      seen = window.sessionStorage.getItem(KEY) === "1";
      window.sessionStorage.setItem(KEY, "1");
    } catch {
      /* sem armazenamento: mostra a abertura */
    }
    if (seen || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    setPhase("static");
    const t1 = window.setTimeout(() => setPhase("title"), 1100);
    const t2 = window.setTimeout(() => setPhase("out"), 3000);
    const t3 = window.setTimeout(() => setPhase("off"), 3700);
    const skip = () => setPhase((current) => (current === "off" ? current : "out"));
    const skipKey = () => skip();
    window.addEventListener("keydown", skipKey);
    return () => {
      [t1, t2, t3].forEach((t) => window.clearTimeout(t));
      window.removeEventListener("keydown", skipKey);
    };
  }, []);

  // depois de "out", remove a camada
  useEffect(() => {
    if (phase !== "out") return;
    const t = window.setTimeout(() => setPhase("off"), 650);
    return () => window.clearTimeout(t);
  }, [phase]);

  // chiado: ruido em baixa resolucao esticado (barato e com cara de fita)
  useEffect(() => {
    if (phase === "off") return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const w = 160;
    const h = 90;
    canvas.width = w;
    canvas.height = h;
    const image = ctx.createImageData(w, h);
    let raf = 0;
    let frame = 0;
    const draw = () => {
      frame += 1;
      if (frame % 2 === 0) {
        const band = (frame * 1.7) % (h + 30) - 15;
        for (let y = 0; y < h; y++) {
          const inBand = Math.abs(y - band) < 6;
          for (let x = 0; x < w; x++) {
            const v = (Math.random() * (inBand ? 255 : 150)) | 0;
            const i = (y * w + x) * 4;
            image.data[i] = v;
            image.data[i + 1] = v * 0.96;
            image.data[i + 2] = v * 0.9;
            image.data[i + 3] = 255;
          }
        }
        ctx.putImageData(image, 0, 0);
      }
      raf = window.requestAnimationFrame(draw);
    };
    raf = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(raf);
  }, [phase]);

  if (phase === "off") return null;

  return (
    <div className="aq-intro" data-phase={phase} onPointerDown={() => setPhase("out")} role="presentation">
      <canvas ref={canvasRef} className="aq-intro-noise" aria-hidden="true" />
      <div className="aq-intro-osd aq-intro-osd-tl"><Play size={13} className="fill-current" /> PLAY</div>
      <div className="aq-intro-osd aq-intro-osd-br">SP 00:00:0{phase === "static" ? "0" : "3"}</div>
      <h1 className="aq-intro-title">AETHERQUEST</h1>
      <p className="aq-intro-sub">fita 01 · o que foi gravado não pode ser desvisto</p>
      <span className="aq-intro-skip">toque para pular</span>
    </div>
  );
}
