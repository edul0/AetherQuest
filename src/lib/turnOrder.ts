import type { FichaVTTSnapshot, Token } from "@/src/lib/types";
import { ORDEM1_PRESET_KEY, rollOrdem1Skill } from "@/src/lib/ordem1";

// Estado do combate na mesa. O mestre e a fonte da verdade: ele grava no
// aparelho dele e transmite pelo canal da sala; jogadores so recebem.
export type CombatState = {
  active: boolean;
  round: number;
  turnTokenId: string | null;
  updatedAt: number;
};

export const IDLE_COMBAT: CombatState = { active: false, round: 1, turnTokenId: null, updatedAt: 0 };

// payload vem de outro cliente pelo broadcast: valida antes de usar
export function sanitizeCombatState(input: unknown): CombatState | null {
  if (!input || typeof input !== "object") return null;
  const e = input as Record<string, unknown>;
  if (typeof e.active !== "boolean") return null;
  const round = typeof e.round === "number" && Number.isFinite(e.round) ? Math.min(999, Math.max(1, Math.floor(e.round))) : 1;
  const turnTokenId = typeof e.turnTokenId === "string" && e.turnTokenId.length <= 80 ? e.turnTokenId : null;
  const updatedAt = typeof e.updatedAt === "number" && Number.isFinite(e.updatedAt) ? e.updatedAt : 0;
  return { active: e.active, round, turnTokenId, updatedAt };
}

export type OrderEntry = { token: Token; ficha: FichaVTTSnapshot | null; initiative: number };

// ordem do turno: maior iniciativa primeiro; empate pelo nome, depois id (estavel em todos os aparelhos)
export function initiativeOrder(tokens: Token[], fichasMap: Record<string, FichaVTTSnapshot>): OrderEntry[] {
  return tokens
    .map((token) => ({ token, ficha: token.ficha_id ? fichasMap[token.ficha_id] ?? null : null, initiative: token.initiative ?? 0 }))
    .sort((a, b) => b.initiative - a.initiative || entryName(a).localeCompare(entryName(b)) || a.token.id.localeCompare(b.token.id));
}

export function entryName(entry: { token: Token; ficha: FichaVTTSnapshot | null }) {
  return entry.ficha?.nome_personagem || entry.token.nome || "Entidade";
}

/**
 * Rola a iniciativa de um token pela regra do sistema da ficha.
 * Ordem Paranormal 1: teste de Iniciativa (Agilidade).
 * Ordem Paranormal 2: o playtest nao tem regra de iniciativa, entao nada e
 * rolado (retorna null) e o mestre define o valor.
 * Tokens sem ficha e outros sistemas: 1d20.
 */
export function rollInitiative(token: Token, ficha: FichaVTTSnapshot | null): { total: number; detail: string } | null {
  if (ficha?.sistema_preset === ORDEM1_PRESET_KEY) {
    const r = rollOrdem1Skill(ficha, "Iniciativa", "agilidade");
    return { total: r.total, detail: r.summary };
  }
  if (ficha?.sistema_preset === "ordem_paranormal_2") return null;
  const roll = Math.floor(Math.random() * 20) + 1;
  return { total: roll, detail: `1d20 [${roll}]` };
}
