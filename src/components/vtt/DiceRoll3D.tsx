"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { playSfx } from "@/src/lib/sfx";

// ─────────────────────────────────────────────────────────────────────────
// Dados 3D em CSS puro: poliedros reais (d4, d6, d8, d12, d20) montados
// face a face com matrix3d. Cada face recebe luz calculada pelo normal a
// cada quadro, e o dado tomba ate parar exatamente na face do resultado.
// Sem WebGL, sem biblioteca: leve no celular.
// ─────────────────────────────────────────────────────────────────────────

export type RolledDie = { sides: number; value: number };

export type DiceRollEvent = {
  id: string;
  author: string;
  formula: string;
  total: number;
  natural: number | null;
  dice?: RolledDie[]; // cada dado rolado (mistura livre: 2d6 + 1d8 + 1d20...)
  rolls?: number[]; // legado: varios dados do mesmo tipo
  sides?: number;
  pick?: "sum" | "max" | "min";
  // sistemas com regra propria (ex.: Ordem 2): conta e veredito ja calculados
  note?: string;
  verdict?: "success" | "fail" | "crit" | "fumble";
};

// tipo visual de cada dado na tela (o d100 vira um par: dezena + unidade)
type DieKind = 4 | 6 | 8 | 10 | 12 | 20 | "pct" | "unit";

type V3 = [number, number, number];
type Face = { verts: V3[]; c: V3; n: V3; r: V3; d: V3; poly: [number, number][]; R: number; value: number };
type Shape = { faces: Face[]; label: (v: number) => string };

const PHI = (1 + Math.sqrt(5)) / 2;
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));

function buildFace(chosen: V3[]): Face {
  const c = mul(chosen.reduce((acc, v) => add(acc, v), [0, 0, 0] as V3), 1 / chosen.length);
  const e1 = sub(chosen[1], chosen[0]);
  const e2 = sub(chosen[2], chosen[0]);
  let n = norm(cross(e1, e2));
  if (dot(n, c) < 0) n = mul(n, -1);
  const u = norm(sub(chosen[0], c)); // "cima" da face aponta para o 1o vertice
  const d = mul(u, -1);
  const r = cross(d, n);
  const local = chosen.map((v) => [dot(sub(v, c), r), dot(sub(v, c), d)] as [number, number]);
  const order = local.map((p, i) => ({ i, a: Math.atan2(p[1], p[0]) })).sort((x, y) => x.a - y.a).map((x) => x.i);
  const poly = order.map((i) => local[i]);
  const R = Math.max(...poly.map(([x, y]) => Math.hypot(x, y)));
  return { verts: order.map((i) => chosen[i]), c, n, r, d, poly, R, value: 0 };
}

function numberFaces(faces: Face[], sides: number) {
  let next = 1;
  for (const face of faces) {
    if (face.value) continue;
    face.value = next;
    const opposite = faces.find((other) => !other.value && dot(other.n, face.n) < -0.98);
    if (opposite) opposite.value = sides + 1 - next;
    next += 1;
    while (faces.some((f) => f.value === next)) next += 1;
  }
  return faces;
}

// d10 de verdade: trapezoedro pentagonal (10 pipas)
function d10Faces(): Face[] {
  const h = 1.08;
  const k = (h * (1 - Math.cos(Math.PI / 5))) / (1 + Math.cos(Math.PI / 5));
  const ring = (deg: number, z: number): V3 => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180), z];
  const top: V3 = [0, 0, h];
  const bottom: V3 = [0, 0, -h];
  const faces: Face[] = [];
  for (let j = 0; j < 5; j += 1) {
    faces.push(buildFace([top, ring(72 * j, k), ring(72 * j + 36, -k), ring(72 * j + 72, k)]));
    faces.push(buildFace([bottom, ring(72 * j + 36, -k), ring(72 * j + 72, k), ring(72 * j + 108, -k)]));
  }
  const scale = 1 / h;
  faces.forEach((f) => {
    f.c = mul(f.c, scale);
    f.poly = f.poly.map(([x, y]) => [x * scale, y * scale]);
    f.R *= scale;
  });
  // numeracao alternada (topo par / base impar) como no dado fisico
  faces.forEach((f, i) => (f.value = i + 1));
  return faces;
}

function solid(vertsRaw: V3[], faceDirs: V3[], perFace: number, sides: number): Face[] {
  const verts = vertsRaw.map(norm);
  const faces: Face[] = faceDirs.map((dirRaw) => {
    const dir = norm(dirRaw);
    const chosen = [...verts].sort((a, b) => dot(b, dir) - dot(a, dir)).slice(0, perFace);
    const c = mul(chosen.reduce((acc, v) => add(acc, v), [0, 0, 0] as V3), 1 / perFace);
    const n = norm(c);
    const u = norm(sub(chosen[0], c)); // "cima" da face aponta para o 1o vertice
    const d = mul(u, -1);
    const r = cross(d, n);
    const local = chosen.map((v) => [dot(sub(v, c), r), dot(sub(v, c), d)] as [number, number]);
    const order = local.map((p, i) => ({ i, a: Math.atan2(p[1], p[0]) })).sort((x, y) => x.a - y.a).map((x) => x.i);
    const poly = order.map((i) => local[i]);
    if (perFace === 4) {
      const ordered = order.map((i) => chosen[i]);
      const mid = mul(add(ordered[0], ordered[1]), 0.5);
      const u2 = norm(sub(mid, c));
      const d2 = mul(u2, -1);
      const r2 = cross(d2, n);
      const poly2 = ordered.map((v) => [dot(sub(v, c), r2), dot(sub(v, c), d2)] as [number, number]);
      const R2 = Math.max(...poly2.map(([x, y]) => Math.hypot(x, y)));
      return { verts: ordered, c, n, r: r2, d: d2, poly: poly2, R: R2, value: 0 };
    }
    const R = Math.max(...poly.map(([x, y]) => Math.hypot(x, y)));
    return { verts: order.map((i) => chosen[i]), c, n, r, d, poly, R, value: 0 };
  });
  // numeracao: faces opostas somam (lados + 1), como num dado de verdade
  return numberFaces(faces, sides);
}

const cube: V3[] = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => [x, y, z] as V3)));
const octa: V3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const icosa: V3[] = [-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [[0, a, b * PHI], [a, b * PHI, 0], [b * PHI, 0, a]] as V3[]));
const dodeca: V3[] = [...cube, ...[-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [[0, a / PHI, b * PHI], [a / PHI, b * PHI, 0], [b * PHI, 0, a / PHI]] as V3[]))];
const tetra: V3[] = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]];

const shapeCache = new Map<string, Shape>();
const plainLabel = (v: number) => String(v);
const dottedLabel = (v: number) => (v === 6 || v === 9 ? `${v}.` : String(v));
function shapeFor(kind: DieKind): Shape {
  const key = String(kind);
  const cached = shapeCache.get(key);
  if (cached) return cached;
  let shape: Shape;
  if (kind === 4) shape = { faces: solid(tetra, tetra.map((v) => mul(v, -1)), 3, 4), label: plainLabel };
  else if (kind === 6) shape = { faces: solid(cube, octa, 4, 6), label: plainLabel };
  else if (kind === 8) shape = { faces: solid(octa, cube, 3, 8), label: plainLabel };
  else if (kind === 12) shape = { faces: solid(dodeca, icosa, 5, 12), label: dottedLabel };
  else if (kind === 20) shape = { faces: solid(icosa, dodeca, 3, 20), label: dottedLabel };
  else if (kind === "pct") shape = { faces: d10Faces(), label: (v) => `${(v - 1) * 10}`.padStart(2, "0") };
  else if (kind === "unit") shape = { faces: d10Faces(), label: (v) => String(v - 1) };
  else shape = { faces: d10Faces(), label: (v) => (v === 10 ? "0" : dottedLabel(v)) };
  shapeCache.set(key, shape);
  return shape;
}

const SUPPORTED = [4, 6, 8, 10, 12, 20];

// rotacao (eixo-angulo) como matriz 3x3, linhas
function axisAngle(axis: V3, angle: number): number[] {
  const [x, y, z] = norm(axis);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const t = 1 - c;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
}
function mat3mul(a: number[], b: number[]) {
  const o = new Array(9).fill(0);
  for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) for (let k = 0; k < 3; k += 1) o[i * 3 + j] += a[i * 3 + k] * b[k * 3 + j];
  return o;
}
const apply = (m: number[], v: V3): V3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const toCss = (m: number[]) => `matrix3d(${m[0]},${m[3]},${m[6]},0,${m[1]},${m[4]},${m[7]},0,${m[2]},${m[5]},${m[8]},0,0,0,0,1)`;

// d6 com pontos (pips), como o dado fisico: evita confundir 6 com 9
const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [2, 0], [0, 2], [2, 2]],
  5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
  6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};

const LIGHT = norm([-0.45, -0.7, 0.85]);
// raio do nucleo (fracao do tamanho) ~ esfera inscrita de cada solido
const CORE: Record<string, number> = { "4": 0.34, "6": 0.62, "8": 0.6, "10": 0.62, pct: 0.62, unit: 0.62, "12": 0.78, "20": 0.8 };
const REST_TILT = mat3mul(axisAngle([1, 0, 0], -0.36), axisAngle([0, 1, 0], 0.42));
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

type DieProps = {
  kind: DieKind;
  value: number;
  size: number;
  delay: number;
  slotX: number;
  chosen: boolean;
  dimmed: boolean;
  tone: "normal" | "crit" | "fumble";
  seed: number;
  label?: string | null; // valor mostrado sob o dado ao pousar
  onLanded?: () => void;
};

function Die({ kind, value, size, delay, slotX, chosen, dimmed, tone, seed, label, onLanded }: DieProps) {
  const shape = useMemo(() => shapeFor(kind), [kind]);
  const sides = kind === "pct" || kind === "unit" ? 10 : kind;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const shadowRef = useRef<HTMLDivElement | null>(null);
  const fillRefs = useRef<(HTMLDivElement | null)[]>([]);
  const landedRef = useRef(false);
  const onLandedRef = useRef(onLanded);
  onLandedRef.current = onLanded;

  const target = useMemo(() => shape.faces.find((f) => f.value === value) ?? shape.faces[0], [shape, value]);
  // orientacao final: a face do resultado olha para a camera, de pe
  const finalRot = useMemo(() => [...target.r, ...target.d, ...target.n], [target]);

  useEffect(() => {
    let raf = 0;
    const rnd = (k: number) => {
      const x = Math.sin(seed * 9301 + k * 49297) * 233280;
      return x - Math.floor(x);
    };
    const axis: V3 = [rnd(1) - 0.5, rnd(2) - 0.5, rnd(3) - 0.5];
    const spins = Math.PI * (5 + rnd(4) * 3);
    const fromX = -window.innerWidth * (0.55 + rnd(5) * 0.2);
    const fromY = window.innerHeight * (0.35 + rnd(6) * 0.15);
    const start = performance.now() + delay;
    const travel = 1250;
    const tick = (now: number) => {
      const el = bodyRef.current;
      const root = rootRef.current;
      if (!el || !root) return;
      const t = Math.max(0, Math.min(1, (now - start) / travel));
      const e = easeOut(t);
      // trajetoria: arremesso com dois quiques decrescentes
      const x = fromX + (slotX - fromX) * e;
      const bounce = Math.abs(Math.sin(t * Math.PI * 2.6)) * (1 - t) * (1 - t) * size * 1.6;
      const y = fromY * (1 - e) - bounce;
      const settle = t >= 1 ? Math.sin(Math.min(1, (now - start - travel) / 260) * Math.PI) * 0.06 : 0;
      const rot = mat3mul(REST_TILT, mat3mul(axisAngle(axis, spins * (1 - e) + settle), finalRot));
      root.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
      root.style.opacity = now < start ? "0" : "1";
      el.style.transform = toCss(rot);
      const sh = shadowRef.current;
      if (sh) {
        const h = Math.max(0, -(y - fromY * (1 - e))) / (size * 1.6);
        sh.style.transform = `translate3d(-50%,0,0) scale(${(1 - h * 0.45).toFixed(3)})`;
        sh.style.opacity = (0.55 - h * 0.3).toFixed(2);
      }
      // luz por face: o lado virado pra luz brilha, o resto afunda no escuro
      shape.faces.forEach((face, i) => {
        const fill = fillRefs.current[i];
        if (!fill) return;
        const lit = Math.max(0, dot(apply(rot, face.n), LIGHT));
        fill.style.setProperty("--lit", (0.5 + lit * 0.7).toFixed(3));
      });
      if (t >= 1 && !landedRef.current) {
        landedRef.current = true;
        onLandedRef.current?.();
      }
      if (now - start < travel + 400) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [delay, finalRot, seed, shape, size, slotX]);

  const S = size / 2; // raio do dado em px (vertices normalizados no raio 1)
  return (
    <div ref={rootRef} className="aq-die-root" style={{ opacity: 0 }} data-chosen={chosen} data-dimmed={dimmed} data-tone={tone} data-kind={String(kind)}>
      <div ref={shadowRef} className="aq-die-shadow" style={{ width: size * 1.1, top: size * 0.62 }} />
      {label ? <div className="aq-die-value" style={{ top: size * 0.78 }}>{label}</div> : null}
      <div className="aq-die-stage" style={{ width: size, height: size }}>
        {/* nucleo: tapa frestas entre faces para o dado nunca parecer oco */}
        <div className="aq-die-core" style={{ width: size * CORE[String(kind)], height: size * CORE[String(kind)] }} />
        <div ref={bodyRef} className="aq-die-body">
          {shape.faces.map((face, i) => {
            const w = face.R * 2 * S;
            const clip = `polygon(${face.poly.map(([x, y]) => `${(((x / face.R) + 1) / 2 * 100).toFixed(2)}% ${(((y / face.R) + 1) / 2 * 100).toFixed(2)}%`).join(",")})`;
            const m = `matrix3d(${face.r[0]},${face.r[1]},${face.r[2]},0,${face.d[0]},${face.d[1]},${face.d[2]},0,${face.n[0]},${face.n[1]},${face.n[2]},0,${(face.c[0] * S).toFixed(2)},${(face.c[1] * S).toFixed(2)},${(face.c[2] * S).toFixed(2)},1)`;
            const fontSize = Math.max(9, w * (kind === "pct" ? 0.22 : sides === 10 ? 0.3 : sides <= 6 ? 0.46 : sides >= 20 ? 0.3 : 0.36));
            return (
              <div key={i} className="aq-die-face" style={{ width: w, height: w, left: -w / 2, top: -w / 2, transform: m, clipPath: clip, WebkitClipPath: clip }}>
                <div ref={(el) => { fillRefs.current[i] = el; }} className="aq-die-fill" style={{ clipPath: clip, WebkitClipPath: clip }}>
                  {kind === 6 ? (
                    <div className="aq-die-pips">
                      {(PIPS[face.value] ?? []).map(([col, row], k) => (
                        <i key={k} style={{ left: `${24 + col * 26}%`, top: `${24 + row * 26}%` }} />
                      ))}
                    </div>
                  ) : (
                    <span style={{ fontSize, transform: `translateY(${sides === 4 ? -w * 0.08 : sides === 20 || sides === 8 ? w * 0.06 : 0}px)` }}>{shape.label(face.value)}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

type RenderDie = { kind: DieKind; face: number; group: number; value: number };

const MAX_DICE = 8;
const toInt = (value: unknown, min: number, max: number, fallback: number) => {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};

/**
 * O evento chega por broadcast de outros jogadores: nada nele e confiavel.
 * Valida tipos, corta arrays ANTES de percorrer e limita lados/valores.
 * Retorna null para descartar eventos malformados.
 */
export function sanitizeDiceEvent(raw: unknown): DiceRollEvent | null {
  if (!raw || typeof raw !== "object") return null;
  const e = raw as Record<string, unknown>;
  if (typeof e.id !== "string" || !e.id || e.id.length > 80) return null;
  const total = Number(e.total);
  if (!Number.isFinite(total)) return null;
  const dice = Array.isArray(e.dice)
    ? e.dice.slice(0, MAX_DICE).map((d) => {
        const die = (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
        const sides = toInt(die.sides, 2, 1000, 20);
        return { sides, value: toInt(die.value, 1, sides, 1) };
      })
    : undefined;
  const sides = e.sides === undefined ? undefined : toInt(e.sides, 2, 1000, 20);
  const rolls = Array.isArray(e.rolls) ? e.rolls.slice(0, MAX_DICE).map((v) => toInt(v, 1, sides ?? 1000, 1)) : undefined;
  const natural = e.natural === null || e.natural === undefined ? null : toInt(e.natural, 1, 1000, 1);
  const pick = e.pick === "max" || e.pick === "min" || e.pick === "sum" ? e.pick : undefined;
  const note = typeof e.note === "string" ? e.note.slice(0, 140) : undefined;
  const verdict = e.verdict === "success" || e.verdict === "fail" || e.verdict === "crit" || e.verdict === "fumble" ? e.verdict : undefined;
  return {
    id: e.id,
    author: String(e.author ?? "Aventureiro").slice(0, 60),
    formula: String(e.formula ?? "").slice(0, 80),
    total: Math.max(-99999, Math.min(99999, Math.trunc(total))),
    natural,
    dice,
    rolls,
    sides,
    pick,
    note,
    verdict,
  };
}

function expandDice(event: DiceRollEvent): { list: RolledDie[]; render: RenderDie[] } {
  let list: RolledDie[] = event.dice?.length
    ? event.dice.slice(0, MAX_DICE)
    : event.rolls?.length
      ? event.rolls.slice(0, MAX_DICE).map((value) => ({ sides: event.sides ?? 20, value }))
      : [{ sides: Number(/d(\d+)/i.exec(event.formula)?.[1] ?? 20), value: event.natural ?? Math.max(1, event.total) }];
  list = list.slice(0, MAX_DICE);
  const render: RenderDie[] = [];
  list.forEach((die, group) => {
    if (die.sides === 100) {
      const v = ((die.value - 1) % 100) + 1;
      const tens = Math.floor((v % 100) / 10);
      render.push({ kind: "pct", face: tens + 1, group, value: die.value });
      render.push({ kind: "unit", face: (v % 10) + 1, group, value: die.value });
    } else if (SUPPORTED.includes(die.sides)) {
      render.push({ kind: die.sides as DieKind, face: Math.max(1, Math.min(die.sides, die.value)), group, value: die.value });
    } else {
      // dado exotico (d3, d30...): corpo de d20 mostrando o valor
      render.push({ kind: 20, face: Math.max(1, Math.min(20, die.value)), group, value: die.value });
    }
  });
  return { list, render };
}

export function DiceRoll3D({ event }: { event: DiceRollEvent | null }) {
  const [landed, setLanded] = useState(0);
  const [vw, setVw] = useState(1024);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    setLanded(0);
    if (typeof window !== "undefined") setVw(window.innerWidth);
    if (event?.id) playSfx("diceThrow");
  }, [event?.id]);

  const verdictRef = useRef<string | null>(null);
  const expanded = useMemo(() => (event ? expandDice(event) : null), [event]);
  if (!event || !expanded || !mounted) return null;
  const { list, render } = expanded;
  const totalDice = event.dice?.length ?? event.rolls?.length ?? 1;
  const extra = totalDice - list.length;
  const pick = event.pick ?? "sum";
  const values = list.map((d) => d.value);
  const chosenGroup = pick === "max" ? values.indexOf(Math.max(...values)) : pick === "min" ? values.indexOf(Math.min(...values)) : -1;
  const chosenDie = chosenGroup >= 0 ? list[chosenGroup] : list.length === 1 ? list[0] : null;
  const isCrit = event.verdict ? event.verdict === "crit" : chosenDie?.sides === 20 && chosenDie.value === 20;
  const isFumble = event.verdict ? event.verdict === "fumble" : chosenDie?.sides === 20 && chosenDie.value === 1;
  const tone = isCrit ? "crit" : isFumble ? "fumble" : "normal";
  const per = render.length;
  const size = Math.round(Math.min(per > 4 ? 84 : per > 2 ? 104 : 128, (vw * 0.86) / per / 1.2));
  const gap = size * 1.2;
  const allLanded = landed >= per;

  if (allLanded && verdictRef.current !== event.id) {
    verdictRef.current = event.id;
    // efeito sonoro fora do render
    window.setTimeout(() => playSfx(isCrit ? "crit" : isFumble ? "fumble" : "diceLand"), 0);
  }

  // a conta por extenso: deixa claro como o total saiu
  const base = pick === "max" ? Math.max(...values) : pick === "min" ? Math.min(...values) : values.reduce((sum, v) => sum + v, 0);
  const mod = event.total - base;
  const modText = mod ? ` ${mod > 0 ? "+" : "−"} ${Math.abs(mod)}` : "";
  const breakdown = event.note
    ? event.note
    : pick === "sum"
      ? list.length > 1 || mod
        ? `${values.join(" + ")}${modText} = ${event.total}`
        : null
      : `${pick === "max" ? "maior" : "menor"} de ${values.join(", ")}: ${base}${modText ? `${modText} = ${event.total}` : ""}`;

  return createPortal(
    <div className="aq-dice3d" data-tone={tone} data-done={allLanded} aria-live="polite">
      <div className="aq-dice3d-veil" />
      <div className="aq-dice3d-tray">
        {render.map((die, i) => {
          const firstOfGroup = render.findIndex((other) => other.group === die.group) === i;
          return (
            <Die
              key={`${event.id}-${i}`}
              kind={die.kind}
              value={die.face}
              size={size}
              delay={i * 80}
              slotX={(i - (per - 1) / 2) * gap}
              chosen={allLanded && (chosenGroup === die.group || chosenGroup < 0)}
              dimmed={allLanded && chosenGroup >= 0 && chosenGroup !== die.group}
              tone={chosenGroup === die.group || list.length === 1 ? tone : "normal"}
              seed={i + 1 + event.id.length}
              label={allLanded && firstOfGroup && list.length > 1 ? `d${list[die.group].sides} · ${die.value}` : null}
              onLanded={() => setLanded((n) => n + 1)}
            />
          );
        })}
      </div>
      <div className="aq-dice3d-result">
        <div className="aq-dice3d-total">{event.total}</div>
        {breakdown ? <div className="aq-dice3d-sum">{breakdown}</div> : null}
        <div className="aq-dice3d-meta">
          {event.author} · {event.formula}
          {extra > 0 ? ` · +${extra} dados` : ""}
        </div>
        {isCrit ? <div className="aq-dice3d-verdict" data-tone="crit">{event.verdict ? "Sucesso crítico" : "Sucesso extremo"}</div> : null}
        {isFumble ? <div className="aq-dice3d-verdict" data-tone="fumble">{event.verdict ? "Falha crítica" : "Desastre"}</div> : null}
        {event.verdict === "success" ? <div className="aq-dice3d-verdict" data-tone="success">Sucesso</div> : null}
        {event.verdict === "fail" ? <div className="aq-dice3d-verdict" data-tone="fail">Falha</div> : null}
      </div>
      {allLanded && tone !== "normal" ? (
        <div className="aq-dice3d-burst" data-tone={tone}>
          {Array.from({ length: 14 }, (_, i) => (
            <span key={i} style={{ "--a": `${(i / 14) * 360}deg`, "--d": `${80 + (i % 3) * 40}px` } as React.CSSProperties} />
          ))}
        </div>
      ) : null}
    </div>,
    document.body,
  );
}
