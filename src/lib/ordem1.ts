import type { FichaVTTSnapshot } from "@/src/lib/types";

export const ORDEM1_PRESET_KEY = "ordem_paranormal";

/**
 * Teste de pericia do Ordem Paranormal (1a edicao): rola d20 igual ao valor
 * do atributo e fica com o maior. Atributo 0 rola 2d20 e fica com o pior.
 * Soma treino e outros bonus da pericia.
 */
export function rollOrdem1Skill(
  ficha: FichaVTTSnapshot | null | undefined,
  skill: string,
  attrKey: string,
  extraBonus = 0,
): { total: number; chosen: number; rolls: number[]; pick: "max" | "min"; bonus: number; summary: string } {
  const raw = Number(ficha?.dados?.atributos?.[attrKey] ?? 1);
  const n = Number.isFinite(raw) ? Math.max(0, Math.min(10, Math.floor(raw))) : 1;
  const count = n === 0 ? 2 : n;
  const rolls = Array.from({ length: count }, () => Math.floor(Math.random() * 20) + 1);
  const pick = n === 0 ? "min" : "max";
  const chosen = pick === "max" ? Math.max(...rolls) : Math.min(...rolls);
  const pericia = ficha?.dados?.pericias?.[skill] ?? {};
  const bonus = (Number(pericia.treino) || 0) + (Number(pericia.outros) || 0) + (Number(extraBonus) || 0);
  const bonusText = bonus ? ` ${bonus > 0 ? "+" : ""}${bonus}` : "";
  return { total: chosen + bonus, chosen, rolls, pick, bonus, summary: `${count}d20${n === 0 ? " (pior)" : ""} [${rolls.join(", ")}]${bonusText}` };
}
