"use client";

import React from "react";
import { Minus, Plus } from "lucide-react";

type Attr = { id: string; label: string; nome: string; value: number; bonus?: number };

// cor de cada classe do Ordem 1 (o resto da ficha herda via --op2)
export function classColor(classe?: string | null) {
  const c = (classe ?? "").toLowerCase();
  if (c.startsWith("combat")) return "#c0392b";
  if (c.startsWith("especial")) return "#2f80ed";
  if (c.startsWith("ocult")) return "#8e44ad";
  return "#e8a33d";
}

/**
 * Atributos no pentagrama, como na ficha classica do Ordem: cinco nos
 * ligados por uma estrela. Tocar num atributo rola o teste dele.
 */
export default function AttributePentagram({
  attrs,
  editing,
  onChange,
  onRoll,
}: {
  attrs: Attr[];
  editing: boolean;
  onChange: (id: string, value: number) => void;
  onRoll: (attr: Attr) => void;
}) {
  const S = 320;
  const R = 118;
  const c = S / 2;
  const pts = attrs.map((_, i) => {
    const a = -Math.PI / 2 + (i / attrs.length) * Math.PI * 2;
    return { x: c + Math.cos(a) * R, y: c + Math.sin(a) * R };
  });
  // estrela: liga cada no ao segundo seguinte
  const star = pts.map((_, i) => pts[(i * 2) % pts.length]);
  return (
    <div className="op1-penta" style={{ maxWidth: S }}>
      <svg viewBox={`0 0 ${S} ${S}`} className="op1-penta-svg" aria-hidden="true">
        <circle cx={c} cy={c} r={R + 26} className="op1-penta-ring" />
        <circle cx={c} cy={c} r={R} className="op1-penta-ring op1-penta-ring-in" />
        <polygon points={star.map((p) => `${p.x},${p.y}`).join(" ")} className="op1-penta-star" />
      </svg>
      {attrs.map((attr, i) => (
        <div key={attr.id} className="op1-penta-node" style={{ left: `${(pts[i].x / S) * 100}%`, top: `${(pts[i].y / S) * 100}%` }}>
          <button type="button" className="op1-penta-value" onClick={() => onRoll(attr)} title={`Rolar ${attr.nome}`} aria-label={`Rolar ${attr.nome} (${attr.value})`}>
            {attr.value}
            {attr.bonus ? <small>+{attr.bonus}</small> : null}
          </button>
          <span className="op1-penta-label">{attr.label}</span>
          {editing ? (
            <span className="op1-penta-edit">
              <button type="button" className="op2-mini" aria-label={`Diminuir ${attr.nome}`} onClick={() => onChange(attr.id, Math.max(0, attr.value - 1))}><Minus size={11} /></button>
              <button type="button" className="op2-mini" aria-label={`Aumentar ${attr.nome}`} onClick={() => onChange(attr.id, Math.min(9, attr.value + 1))}><Plus size={11} /></button>
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
}
