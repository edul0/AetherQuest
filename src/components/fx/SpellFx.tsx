"use client";

import type React from "react";
import { useEffect } from "react";
import { playSfx } from "@/src/lib/sfx";
import { ELEMENTS, type SpellCast } from "@/src/lib/elements";

/**
 * Circulo ritual na cor do elemento: o sigilo se desenha, gira e explode em
 * particulas. Cada elemento tem um detalhe proprio (data-element no CSS).
 */
export default function SpellFx({ spell, onDone }: { spell: SpellCast; onDone?: () => void }) {
  const el = spell.element ? ELEMENTS[spell.element] : null;
  const color = el?.color ?? "#e0b15a";
  const glow = el?.glow ?? "rgba(224, 177, 90, 0.7)";
  const sparks = Array.from({ length: 18 }, (_, i) => i);
  useEffect(() => {
    playSfx("ritual", { minGapMs: 800 });
  }, [spell.id]);
  return (
    <div
      className="aq-spell"
      data-element={spell.element ?? "neutro"}
      style={{ "--spell": color, "--spell-glow": glow } as React.CSSProperties}
      onAnimationEnd={(event) => { if (event.target === event.currentTarget) onDone?.(); }}
      role="status"
      aria-label={`${spell.caster ? `${spell.caster} usou ` : ""}${spell.name}${el ? ` (${el.label})` : ""}`}
    >
      <svg className="aq-spell-circle" viewBox="-100 -100 200 200" aria-hidden="true">
        <circle r="92" className="aq-spell-ring" />
        <circle r="78" className="aq-spell-ring aq-spell-ring-thin" />
        <polygon points="0,-78 67.5,39 -67.5,39" className="aq-spell-tri" />
        <polygon points="0,78 67.5,-39 -67.5,-39" className="aq-spell-tri aq-spell-tri-b" />
        <circle r="30" className="aq-spell-ring aq-spell-core" />
        {Array.from({ length: 12 }, (_, i) => (
          <line key={i} x1="0" y1="-92" x2="0" y2="-82" className="aq-spell-tick" transform={`rotate(${i * 30})`} />
        ))}
      </svg>
      <div className="aq-spell-sparks" aria-hidden="true">
        {sparks.map((i) => (
          <i key={i} style={{ "--a": `${i * 20}deg`, "--d": `${(i % 5) * 40}ms` } as React.CSSProperties} />
        ))}
      </div>
      <div className="aq-spell-text">
        {el ? <span className="aq-spell-el">{el.label}</span> : null}
        <strong>{spell.name}</strong>
        {spell.caster ? <small>{spell.caster}</small> : null}
      </div>
    </div>
  );
}
