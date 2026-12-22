// ─────────────────────────────────────────────────────────────────────────
// Linha de visao: poligono de visibilidade por lancamento de raios.
// Paredes (e portas fechadas) bloqueiam; portas abertas deixam passar.
// Coordenadas em unidades de mundo (as mesmas dos tokens).
// ─────────────────────────────────────────────────────────────────────────

export type Wall = {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  door?: boolean;
  open?: boolean;
};

export type Point = { x: number; y: number };

const MAX_WALLS = 2000;

/** Distancia de um ponto ate um segmento. */
export function distanceToSegment(p: Point, w: Pick<Wall, "x1" | "y1" | "x2" | "y2">) {
  const dx = w.x2 - w.x1;
  const dy = w.y2 - w.y1;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - w.x1) * dx + (p.y - w.y1) * dy) / len2)) : 0;
  return Math.hypot(p.x - (w.x1 + dx * t), p.y - (w.y1 + dy * t));
}

/** Valida paredes vindas do banco/realtime (dado de outro cliente: nao confiavel). */
export function sanitizeWalls(raw: unknown): Wall[] {
  if (!Array.isArray(raw)) return [];
  const out: Wall[] = [];
  for (const item of raw.slice(0, MAX_WALLS)) {
    if (!item || typeof item !== "object") continue;
    const w = item as Record<string, unknown>;
    const nums = [w.x1, w.y1, w.x2, w.y2].map(Number);
    if (nums.some((n) => !Number.isFinite(n) || Math.abs(n) > 1e6)) continue;
    out.push({
      id: typeof w.id === "string" && w.id.length <= 64 ? w.id : `w-${out.length}`,
      x1: nums[0],
      y1: nums[1],
      x2: nums[2],
      y2: nums[3],
      door: w.door === true,
      open: w.open === true,
    });
  }
  return out;
}

/**
 * Poligono do que a fonte (sx, sy) enxerga ate `radius`.
 * Raios vao para cada extremidade de parede (e um pouco para os lados),
 * e param na parede mais proxima. Resultado ordenado por angulo.
 */
export function visibilityPolygon(sx: number, sy: number, radius: number, walls: Wall[]): Point[] {
  const segs: Array<[number, number, number, number]> = [];
  for (const w of walls) {
    if (w.door && w.open) continue;
    if (distanceToSegment({ x: sx, y: sy }, w) > radius) continue;
    segs.push([w.x1, w.y1, w.x2, w.y2]);
  }
  // moldura quadrada no limite do raio (o circulo de luz recorta o resto)
  const r = radius;
  segs.push([sx - r, sy - r, sx + r, sy - r], [sx + r, sy - r, sx + r, sy + r], [sx + r, sy + r, sx - r, sy + r], [sx - r, sy + r, sx - r, sy - r]);

  const angles: number[] = [];
  for (const [x1, y1, x2, y2] of segs) {
    for (const [ex, ey] of [[x1, y1], [x2, y2]]) {
      const a = Math.atan2(ey - sy, ex - sx);
      angles.push(a - 0.0001, a, a + 0.0001);
    }
  }

  const pts: Array<{ a: number; x: number; y: number }> = [];
  for (const a of angles) {
    const rdx = Math.cos(a);
    const rdy = Math.sin(a);
    let best = Infinity;
    for (const [x1, y1, x2, y2] of segs) {
      const sdx = x2 - x1;
      const sdy = y2 - y1;
      const denom = sdx * rdy - sdy * rdx;
      if (Math.abs(denom) < 1e-9) continue;
      const t2 = (rdx * (y1 - sy) + rdy * (sx - x1)) / denom;
      if (t2 < 0 || t2 > 1) continue;
      const t1 = Math.abs(rdx) > 1e-9 ? (x1 + sdx * t2 - sx) / rdx : (y1 + sdy * t2 - sy) / rdy;
      if (t1 > 0 && t1 < best) best = t1;
    }
    if (best < Infinity) pts.push({ a, x: sx + rdx * best, y: sy + rdy * best });
  }
  pts.sort((p, q) => p.a - q.a);
  return pts.map(({ x, y }) => ({ x, y }));
}

/** Ponto dentro de poligono (par/impar por raio horizontal). */
export function pointInPolygon(p: Point, poly: Point[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y || 1e-9) + a.x) inside = !inside;
  }
  return inside;
}

// ---- movimento: o caminho nao atravessa parede (porta aberta deixa passar) ----

function cross(ax: number, ay: number, bx: number, by: number) {
  return ax * by - ay * bx;
}

/** O segmento a-b cruza alguma parede que bloqueia passagem? */
export function crossesWall(a: Point, b: Point, walls: Wall[]) {
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  for (const w of walls) {
    if (w.door && w.open) continue;
    const sx = w.x2 - w.x1;
    const sy = w.y2 - w.y1;
    const denom = cross(rx, ry, sx, sy);
    if (Math.abs(denom) < 1e-9) continue;
    const qx = w.x1 - a.x;
    const qy = w.y1 - a.y;
    const t = cross(qx, qy, sx, sy) / denom;
    const u = cross(qx, qy, rx, ry) / denom;
    if (t > 1e-6 && t < 1 - 1e-6 && u >= -1e-6 && u <= 1 + 1e-6) return true;
  }
  return false;
}

/**
 * Busca em largura por quadrados (8 direcoes) a partir de `from`, gastando
 * no maximo `maxSteps`, sem cruzar parede. Devolve o quadrado alcancavel
 * mais perto de `target` (distancia em quadrados, diagonal = 1), parando
 * assim que chega a `reach` quadrados dele. null = nao da para se mexer.
 */
export function stepTowards(
  from: Point,
  target: Point,
  grid: number,
  maxSteps: number,
  reach: number,
  walls: Wall[],
  blocked: (p: Point) => boolean = () => false,
): { point: Point; steps: number; distance: number } | null {
  const g = grid > 0 ? grid : 80;
  const cellDist = (p: Point) => Math.max(Math.abs(Math.round((target.x - p.x) / g)), Math.abs(Math.round((target.y - p.y) / g)));
  const key = (p: Point) => `${Math.round(p.x)}:${Math.round(p.y)}`;
  const seen = new Map<string, number>([[key(from), 0]]);
  let frontier: Point[] = [from];
  let best: { point: Point; steps: number; distance: number } = { point: from, steps: 0, distance: cellDist(from) };
  for (let step = 1; step <= maxSteps && frontier.length && best.distance > reach; step += 1) {
    const next: Point[] = [];
    for (const p of frontier) {
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dy = -1; dy <= 1; dy += 1) {
          if (!dx && !dy) continue;
          const q = { x: p.x + dx * g, y: p.y + dy * g };
          const k = key(q);
          if (seen.has(k) || crossesWall(p, q, walls)) continue;
          seen.set(k, step);
          if (cellDist(q) === 0) continue; // o quadrado do alvo esta ocupado por ele
          next.push(q);
          if (blocked(q)) continue; // da para passar, mas nao para parar ali
          const d = cellDist(q);
          const better =
            d < best.distance ||
            (d === best.distance && step < best.steps) ||
            (d === best.distance && step === best.steps && Math.hypot(target.x - q.x, target.y - q.y) < Math.hypot(target.x - best.point.x, target.y - best.point.y));
          if (better) best = { point: q, steps: step, distance: d };
        }
      }
    }
    frontier = next;
    if (seen.size > 20000) break;
  }
  return best.steps > 0 ? best : null;
}

