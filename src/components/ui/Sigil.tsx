import React from "react";

type SigilProps = {
  className?: string;
  /** "full" desenha todos os aneis; "simple" e mais leve (loaders, icones). */
  detail?: "full" | "simple";
};

const RUNE_TICKS = Array.from({ length: 48 }, (_, i) => i);
const RUNE_GLYPHS = Array.from({ length: 12 }, (_, i) => i);

/**
 * Circulo ritual arcano em SVG. Os aneis giram em sentidos opostos
 * (classes aq-sigil-*), so com transform: barato e suave no celular.
 */
export function Sigil({ className = "", detail = "full" }: SigilProps) {
  return (
    <svg viewBox="0 0 400 400" className={`aq-sigil ${className}`} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="aq-sigil-stroke" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#bcd6ff" />
          <stop offset="55%" stopColor="#8ab8ff" />
          <stop offset="100%" stopColor="#a78bfa" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="url(#aq-sigil-stroke)" strokeLinecap="round">
        <g className="aq-sigil-outer">
          <circle cx="200" cy="200" r="190" strokeWidth="1.2" />
          <circle cx="200" cy="200" r="176" strokeWidth="0.8" strokeDasharray="2 6" />
          {detail === "full"
            ? RUNE_TICKS.map((i) => {
                const a = (i / RUNE_TICKS.length) * Math.PI * 2;
                const long = i % 4 === 0;
                const r1 = 180;
                const r2 = long ? 166 : 172;
                return (
                  <line
                    key={i}
                    x1={200 + Math.cos(a) * r1}
                    y1={200 + Math.sin(a) * r1}
                    x2={200 + Math.cos(a) * r2}
                    y2={200 + Math.sin(a) * r2}
                    strokeWidth={long ? 1.6 : 0.8}
                  />
                );
              })
            : null}
        </g>
        <g className="aq-sigil-mid">
          <circle cx="200" cy="200" r="150" strokeWidth="1" />
          {RUNE_GLYPHS.map((i) => {
            const a = (i / RUNE_GLYPHS.length) * Math.PI * 2 - Math.PI / 2;
            const x = 200 + Math.cos(a) * 150;
            const y = 200 + Math.sin(a) * 150;
            return (
              <g key={i}>
                <circle cx={x} cy={y} r={i % 3 === 0 ? 7 : 4} strokeWidth="1" fill="#0a1326" />
                {i % 3 === 0 ? <circle cx={x} cy={y} r="2" fill="#bcd6ff" stroke="none" /> : null}
              </g>
            );
          })}
          <polygon points="200,50 330,275 70,275" strokeWidth="1" />
          <polygon points="200,350 70,125 330,125" strokeWidth="1" />
        </g>
        <g className="aq-sigil-inner">
          <circle cx="200" cy="200" r="96" strokeWidth="1" strokeDasharray="10 4 2 4" />
          <circle cx="200" cy="200" r="74" strokeWidth="0.8" />
          {detail === "full" ? <rect x="148" y="148" width="104" height="104" strokeWidth="0.8" transform="rotate(45 200 200)" /> : null}
          <circle cx="200" cy="200" r="22" strokeWidth="1.4" />
          <circle cx="200" cy="200" r="5" fill="#bcd6ff" stroke="none" />
        </g>
      </g>
    </svg>
  );
}

export function SigilLoader({ label = "Carregando", className = "" }: { label?: string; className?: string }) {
  return (
    <div className={`aq-loader ${className}`} role="status" aria-live="polite">
      <div className="aq-loader-ring">
        <Sigil detail="simple" />
      </div>
      <span className="aq-loader-label">{label}</span>
    </div>
  );
}
