import React from "react";
import { Sigil } from "./Sigil";

// PRNG com semente fixa: servidor e cliente geram as mesmas particulas
// (sem erro de hidratacao) e sem Math.random no render.
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const rand = seeded(1337);
const MOTES = Array.from({ length: 34 }, (_, i) => ({
  id: i,
  left: `${(rand() * 100).toFixed(2)}%`,
  size: `${(1.5 + rand() * 2.8).toFixed(2)}px`,
  duration: `${(16 + rand() * 22).toFixed(1)}s`,
  delay: `${(-rand() * 38).toFixed(1)}s`,
  drift: `${((rand() - 0.5) * 120).toFixed(0)}px`,
  opacity: (0.25 + rand() * 0.6).toFixed(2),
}));

/**
 * Fundo vivo de todas as telas: aurora lenta, sigilo ritual girando,
 * particulas arcanas subindo, granulacao e vinheta. Tudo em CSS
 * (transform/opacity) e pointer-events: none. Some durante a mesa
 * (body[data-aq-stage="table"]) para nao gastar GPU com o tabuleiro.
 */
export function ArcaneBackdrop() {
  return (
    <div className="aq-backdrop" aria-hidden="true">
      <div className="aq-aurora aq-aurora-a" />
      <div className="aq-aurora aq-aurora-b" />
      <div className="aq-aurora aq-aurora-c" />
      <Sigil className="aq-backdrop-sigil" />
      <div className="aq-motes">
        {MOTES.map((m) => (
          <span
            key={m.id}
            style={
              {
                left: m.left,
                width: m.size,
                height: m.size,
                animationDuration: m.duration,
                animationDelay: m.delay,
                "--aq-drift": m.drift,
                "--aq-mote-o": m.opacity,
              } as React.CSSProperties
            }
          />
        ))}
      </div>
      <div className="aq-grain" />
      <div className="aq-vignette" />
    </div>
  );
}
