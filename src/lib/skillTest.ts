import { PRESETS } from "@/src/lib/constants";
import { ORDEM1_PRESET_KEY, rollOrdem1Skill } from "@/src/lib/ordem1";
import { OP2_PRESET_KEY, OP2_SKILLS, normalizeOp2, rollOp2Test, type Die } from "@/src/lib/op2";
import type { FichaVTTSnapshot } from "@/src/lib/types";

// Teste pedido pelo mestre: cada jogador rola a mesma pericia pela regra do
// sistema da propria ficha (Ordem 1: d20 = atributo, fica o maior; Ordem 2:
// dados do atributo + pericia, soma os 3 maiores; demais: d20 + bonus).

export type SkillOption = { nome: string };

export function skillsForSystem(sistema: string | null | undefined): SkillOption[] {
  if (sistema === OP2_PRESET_KEY) return OP2_SKILLS.map((s) => ({ nome: s.nome }));
  const preset = PRESETS[sistema ?? ""] ?? PRESETS[ORDEM1_PRESET_KEY];
  return (preset?.pericias ?? []).map((p) => ({ nome: p.nome }));
}

/** Pericias de varios sistemas juntas, sem repetir nome (mesa com fichas mistas). */
export function skillsForSystems(sistemas: string[]): SkillOption[] {
  const seen = new Set<string>();
  const out: SkillOption[] = [];
  for (const s of sistemas.length ? sistemas : [ORDEM1_PRESET_KEY]) {
    for (const k of skillsForSystem(s)) {
      const key = k.nome.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(k);
    }
  }
  return out.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

export type SkillTestResult = {
  total: number;
  /** null quando o mestre nao deu DT */
  success: boolean | null;
  crit: boolean;
  fumble: boolean;
  detail: string;
};

function sameName(a: string, b: string) {
  return a.localeCompare(b, "pt-BR", { sensitivity: "base" }) === 0;
}

export function rollSkillTest(ficha: FichaVTTSnapshot | null | undefined, skill: string, dt: number | null): SkillTestResult {
  const sistema = ficha?.sistema_preset ?? "";

  if (sistema === OP2_PRESET_KEY) {
    const data = normalizeOp2(ficha?.dados?.op2);
    const def = OP2_SKILLS.find((s) => sameName(s.nome, skill));
    const attr = def?.attr ?? "fisico";
    const skillDie = (Object.entries(data.pericias).find(([k]) => sameName(k, skill))?.[1] ?? 4) as Die;
    const r = rollOp2Test({ dice: [{ sides: data.atributos[attr] as Die, source: attr }, { sides: skillDie, source: skill }], dt: dt ?? 0 });
    const dice = r.dice.map((d) => `d${d.sides}:${d.value}${d.counted ? "" : "×"}`).join(" ");
    return { total: r.total, success: dt === null ? null : r.success, crit: r.crit, fumble: r.fumble, detail: dice };
  }

  const preset = PRESETS[sistema] ?? null;
  const def = preset?.pericias?.find((p) => sameName(p.nome, skill)) ?? null;
  const pericias = (ficha?.dados?.pericias ?? {}) as Record<string, { treino?: number; outros?: number }>;
  const key = Object.keys(pericias).find((k) => sameName(k, skill)) ?? skill;

  if (sistema === ORDEM1_PRESET_KEY) {
    const r = rollOrdem1Skill(ficha, key, String(def?.atributo ?? "agilidade"));
    return { total: r.total, success: dt === null ? null : r.total >= dt, crit: r.chosen === 20, fumble: r.chosen === 1, detail: r.summary };
  }

  // demais sistemas: d20 + atributo (+ secundario) + treino + outros, como na ficha
  const attrs = (ficha?.dados?.atributos ?? {}) as Record<string, number>;
  const bonus =
    (def ? Number(attrs[def.atributo as string]) || 0 : 0) +
    (def?.atributoSecundario ? Number(attrs[def.atributoSecundario as string]) || 0 : 0) +
    (Number(pericias[key]?.treino) || 0) +
    (Number(pericias[key]?.outros) || 0);
  const die = Math.floor(Math.random() * 20) + 1;
  const total = die + bonus;
  const bonusText = bonus ? ` ${bonus > 0 ? "+" : ""}${bonus}` : "";
  return { total, success: dt === null ? null : total >= dt, crit: die === 20, fumble: die === 1, detail: `1d20 [${die}]${bonusText}` };
}

// ---- mensagens do pedido (broadcast) ----

export type TestRequest = { id: string; skill: string; dt: number | null; fichaIds: string[] | null; note: string };
export type TestResult = { requestId: string; fichaId: string; nome: string; total: number; success: boolean | null; crit: boolean; fumble: boolean };

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export function sanitizeTestRequest(raw: unknown): TestRequest | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  const id = str(r.id, 64);
  const skill = str(r.skill, 60).trim();
  if (!id || !skill) return null;
  const dtNum = Number(r.dt);
  const dt = r.dt === null || r.dt === undefined || !Number.isFinite(dtNum) ? null : Math.max(0, Math.min(99, Math.round(dtNum)));
  const fichaIds = Array.isArray(r.fichaIds) ? r.fichaIds.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 80)).slice(0, 24) : null;
  return { id, skill, dt, fichaIds, note: str(r.note, 140) };
}

export function sanitizeTestResult(raw: unknown): TestResult | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  const requestId = str(r.requestId, 64);
  const fichaId = str(r.fichaId, 80);
  const total = Number(r.total);
  if (!requestId || !fichaId || !Number.isFinite(total)) return null;
  return {
    requestId,
    fichaId,
    nome: str(r.nome, 60) || "Personagem",
    total: Math.round(total),
    success: typeof r.success === "boolean" ? r.success : null,
    crit: r.crit === true,
    fumble: r.fumble === true,
  };
}
