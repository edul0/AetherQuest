import type { FichaVTTSnapshot, Token } from "@/src/lib/types";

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

const d20 = () => Math.floor(Math.random() * 20) + 1;

/**
 * Rola a iniciativa de um token.
 * Ordem Paranormal 1: d20 igual a Agilidade, fica com o maior (Agilidade 0: 2d20, o pior),
 * somando treino e outros bonus da pericia Iniciativa.
 * Demais sistemas e tokens sem ficha: 1d20.
 */
export function rollInitiative(token: Token, ficha: FichaVTTSnapshot | null): { total: number; detail: string } {
  if (ficha?.sistema_preset === "ordem_paranormal") {
    const agi = Number(ficha.dados?.atributos?.agilidade ?? 1);
    const n = Number.isFinite(agi) ? Math.max(0, Math.min(10, Math.floor(agi))) : 1;
    const count = n === 0 ? 2 : n;
    const rolls = Array.from({ length: count }, d20);
    const chosen = n === 0 ? Math.min(...rolls) : Math.max(...rolls);
    const pericia = ficha.dados?.pericias?.Iniciativa ?? {};
    const bonus = (Number(pericia.treino) || 0) + (Number(pericia.outros) || 0);
    return { total: chosen + bonus, detail: `${count}d20${n === 0 ? " pior" : ""}${bonus ? ` +${bonus}` : ""} [${rolls.join(", ")}]` };
  }
  const roll = d20();
  return { total: roll, detail: `1d20 [${roll}]` };
}
