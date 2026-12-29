import { isElementKey } from "@/src/lib/elements";
// ─────────────────────────────────────────────────────────────────────────
// Eventos ao vivo (broadcast) chegam de outros clientes: nada e confiavel.
// Cada validador confere tipos, limita tamanhos/faixas e devolve null para
// descartar o evento malformado (sem travar a mesa de ninguem).
// ─────────────────────────────────────────────────────────────────────────

import type { CinematicCombatPayload } from "@/src/components/vtt/Tokenpanel";

const str = (value: unknown, max: number) => (typeof value === "string" && value.length > 0 ? value.slice(0, max) : null);
const num = (value: unknown, min: number, max: number) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : null;
};
const optNum = (value: unknown, min: number, max: number) => (value === undefined || value === null ? undefined : num(value, min, max) ?? undefined);
const imgUrl = (value: unknown) => {
  const s = str(value, 600);
  return s && /^https:\/\//i.test(s) ? s : undefined;
};

export function sanitizeCombatPayload(raw: unknown): CinematicCombatPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const e = raw as Record<string, unknown>;
  const id = str(e.id, 80);
  const attackerTokenId = str(e.attackerTokenId, 80);
  const targetTokenId = str(e.targetTokenId, 80);
  const attackTotal = num(e.attackTotal, -9999, 9999);
  const defense = num(e.defense, -9999, 9999);
  const damageTotal = num(e.damageTotal, -99999, 99999);
  const appliedDamage = num(e.appliedDamage, -99999, 99999);
  if (!id || !attackerTokenId || !targetTokenId || attackTotal === null || defense === null || damageTotal === null || appliedDamage === null) return null;
  return {
    id,
    attackerTokenId,
    targetTokenId,
    attackerName: str(e.attackerName, 60) ?? "Atacante",
    targetName: str(e.targetName, 60) ?? "Alvo",
    attackFormula: str(e.attackFormula, 80) ?? "",
    attackTotal,
    attackSummary: str(e.attackSummary, 200) ?? "",
    defense,
    hit: e.hit === true,
    damageFormula: str(e.damageFormula, 80) ?? "",
    damageTotal,
    damageSummary: str(e.damageSummary, 200) ?? "",
    appliedDamage,
    beforeHp: optNum(e.beforeHp, -99999, 99999),
    afterHp: optNum(e.afterHp, -99999, 99999),
    attackerImg: imgUrl(e.attackerImg),
    targetImg: imgUrl(e.targetImg),
    attackerHp: optNum(e.attackerHp, -99999, 99999),
    attackerMaxHp: optNum(e.attackerMaxHp, 0, 99999),
    targetMaxHp: optNum(e.targetMaxHp, 0, 99999),
    crit: e.crit === true,
    damageNote: str(e.damageNote, 80) ?? undefined,
    element: isElementKey(e.element) ? e.element : undefined,
    at: str(e.at, 40) ?? new Date().toISOString(),
  };
}

export type SafePing = { id: string; x: number; y: number; author?: string };

export function sanitizePing(raw: unknown): SafePing | null {
  if (!raw || typeof raw !== "object") return null;
  const e = raw as Record<string, unknown>;
  const id = str(e.id, 80);
  const x = num(e.x, -1e6, 1e6);
  const y = num(e.y, -1e6, 1e6);
  if (!id || x === null || y === null) return null;
  return { id, x, y, author: str(e.author, 60) ?? undefined };
}

export type SafeDamageRequest = {
  id: string;
  targetFichaId: string;
  targetTokenId: string;
  amount: number;
  mitigation: number;
  attackerName: string;
  targetName: string;
  note: string;
  resource: "vida" | "sanidade" | "pe";
  operation: "damage" | "heal";
};

// pedido de dano vindo de um jogador: so vira acao depois do clique do mestre
export function sanitizeDamageRequest(raw: unknown): SafeDamageRequest | null {
  if (!raw || typeof raw !== "object") return null;
  const e = raw as Record<string, unknown>;
  const id = str(e.id, 80);
  const targetFichaId = str(e.targetFichaId, 80);
  const targetTokenId = str(e.targetTokenId, 80);
  const amount = num(e.amount, 0, 9999);
  if (!id || !targetFichaId || !targetTokenId || amount === null) return null;
  return {
    id,
    targetFichaId,
    targetTokenId,
    amount: Math.floor(amount),
    mitigation: Math.max(0, Math.floor(num(e.mitigation, 0, 999) ?? 0)),
    attackerName: str(e.attackerName, 60) ?? "Jogador",
    targetName: str(e.targetName, 60) ?? "Alvo",
    note: str(e.note, 80) ?? "",
    resource: e.resource === "sanidade" ? "sanidade" : e.resource === "pe" && e.operation === "heal" ? "pe" : "vida",
    operation: e.operation === "heal" ? "heal" : "damage",
  };
}
