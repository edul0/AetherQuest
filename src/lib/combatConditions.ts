// Estado de combate guardado nas tags do token (coluna tokens.conditions):
//   "usou:<acao>"     acao ja gasta neste turno (zera quando a vez do token comeca)
//   "<nome>@<n>"      condicao que dura n rodadas (desce 1 quando a vez do token termina)
//   "<nome>"          condicao sem prazo (o mestre tira na mao)
// Tags de sistema (luz:, visual:, cutout:) ficam de fora de tudo aqui.

export type TurnAction = { key: string; label: string };

const SYSTEM_TAG = /^(luz|visual|cutout|usou):/;

export function actionsForSystem(sistema: string | null | undefined): TurnAction[] {
  if (sistema === "dnd" || sistema === "dnd5e") {
    return [
      { key: "acao", label: "Ação" },
      { key: "bonus", label: "Bônus" },
      { key: "movimento", label: "Movimento" },
      { key: "reacao", label: "Reação" },
    ];
  }
  if (sistema === "ordem_paranormal") {
    return [
      { key: "padrao", label: "Padrão" },
      { key: "movimento", label: "Movimento" },
      { key: "reacao", label: "Reação" },
    ];
  }
  return [
    { key: "acao", label: "Ação" },
    { key: "movimento", label: "Movimento" },
    { key: "reacao", label: "Reação" },
  ];
}

export type ConditionPreset = { key: string; label: string; tone: string };

// "caido" casa com a lista de derrubado do tabuleiro (o boneco deita)
export const CONDITION_PRESETS: ConditionPreset[] = [
  { key: "caido", label: "Caído", tone: "#8e7c5d" },
  { key: "atordoado", label: "Atordoado", tone: "#c9a227" },
  { key: "sangrando", label: "Sangrando", tone: "#b3261e" },
  { key: "cego", label: "Cego", tone: "#5b5b6e" },
  { key: "enredado", label: "Enredado", tone: "#4f7a3a" },
  { key: "abalado", label: "Abalado", tone: "#6d4fa1" },
  { key: "envenenado", label: "Envenenado", tone: "#3f8f5f" },
  { key: "inconsciente", label: "Inconsciente", tone: "#3a3a44" },
];

export type ParsedCondition = { raw: string; name: string; rounds: number | null };

export function conditionTags(conditions: string[] | null | undefined): string[] {
  return Array.isArray(conditions) ? conditions : [];
}

export function parseCondition(raw: string): ParsedCondition {
  const at = raw.lastIndexOf("@");
  if (at > 0) {
    const rounds = Number(raw.slice(at + 1));
    if (Number.isFinite(rounds)) return { raw, name: raw.slice(0, at), rounds: Math.max(0, Math.round(rounds)) };
  }
  return { raw, name: raw, rounds: null };
}

/** Condicoes de jogo (sem tags de sistema), com o prazo separado do nome. */
export function gameConditions(conditions: string[] | null | undefined): ParsedCondition[] {
  return conditionTags(conditions)
    .filter((c) => !SYSTEM_TAG.test(c))
    .map(parseCondition);
}

/** Nome sem prazo, para comparar com listas como a de derrubado. */
export function conditionName(raw: string) {
  return parseCondition(raw).name.toLowerCase();
}

export function conditionLabel(name: string) {
  return CONDITION_PRESETS.find((p) => p.key === name.toLowerCase())?.label ?? name;
}

export function conditionTone(name: string) {
  return CONDITION_PRESETS.find((p) => p.key === name.toLowerCase())?.tone ?? "#8e7c5d";
}

export function usedActions(conditions: string[] | null | undefined): Set<string> {
  return new Set(conditionTags(conditions).filter((c) => c.startsWith("usou:")).map((c) => c.slice(5)));
}

export function toggleAction(conditions: string[] | null | undefined, key: string): string[] {
  const tags = conditionTags(conditions);
  const tag = `usou:${key}`;
  return tags.includes(tag) ? tags.filter((c) => c !== tag) : [...tags, tag];
}

/** Coloca (ou troca) uma condicao; rounds null = sem prazo. */
export function setCondition(conditions: string[] | null | undefined, name: string, rounds: number | null): string[] {
  const key = name.trim().toLowerCase();
  const rest = conditionTags(conditions).filter((c) => SYSTEM_TAG.test(c) || conditionName(c) !== key);
  return [...rest, rounds && rounds > 0 ? `${key}@${rounds}` : key];
}

export function removeCondition(conditions: string[] | null | undefined, raw: string): string[] {
  return conditionTags(conditions).filter((c) => c !== raw);
}

/** Inicio da vez: as acoes voltam a ficar livres. */
export function startTurnTags(conditions: string[] | null | undefined): string[] {
  return conditionTags(conditions).filter((c) => !c.startsWith("usou:"));
}

/** Fim da vez: cada condicao com prazo perde uma rodada; a que chega a 0 sai. */
export function endTurnTags(conditions: string[] | null | undefined): { next: string[]; expired: string[] } {
  const expired: string[] = [];
  const next: string[] = [];
  for (const raw of conditionTags(conditions)) {
    if (SYSTEM_TAG.test(raw)) {
      next.push(raw);
      continue;
    }
    const parsed = parseCondition(raw);
    if (parsed.rounds === null) next.push(raw);
    else if (parsed.rounds - 1 > 0) next.push(`${parsed.name}@${parsed.rounds - 1}`);
    else expired.push(parsed.name);
  }
  return { next, expired };
}

export function sameTags(a: string[] | null | undefined, b: string[]) {
  const left = conditionTags(a);
  return left.length === b.length && left.every((c, i) => c === b[i]);
}

// ---- alcance: distancia no mapa contra o alcance da arma ----
// 1 quadrado = 1,5 m (Ordem e D&D); diagonal conta como 1 quadrado.
export const METERS_PER_CELL = 1.5;

const NAMED_RANGES: Array<[RegExp, number]> = [
  [/adjacente|corpo a corpo|toque|melee/i, 1.5],
  [/curto|curta/i, 9],
  [/m[eé]dio|m[eé]dia/i, 18],
  [/longo|longa/i, 36],
  [/extremo|extrema/i, 90],
];

/** Alcance em metros a partir do texto da arma ("Curto", "9m", "Adjacente"). null = desconhecido. */
export function rangeMeters(alcance: string | null | undefined): number | null {
  const text = String(alcance ?? "").trim();
  if (!text) return null;
  const metric = text.match(/(\d+(?:[.,]\d+)?)\s*m\b/i);
  if (metric) return Number(metric[1].replace(",", "."));
  for (const [re, m] of NAMED_RANGES) if (re.test(text)) return m;
  return null;
}

/** Alcance de uma cura escrito no texto ("alcance curto", "alcance 9 m"); sem isso, e por toque. */
export function healRangeMeters(texto: string | null | undefined): number {
  return rangeMeters(String(texto ?? "").match(/alcance[^.;\n]{0,24}/i)?.[0]) ?? METERS_PER_CELL;
}

export function tokenDistanceMeters(a: { x?: number | null; y?: number | null }, b: { x?: number | null; y?: number | null }, gridSize: number) {
  const g = gridSize > 0 ? gridSize : 80;
  const cells = Math.max(Math.abs((a.x ?? 0) - (b.x ?? 0)), Math.abs((a.y ?? 0) - (b.y ?? 0))) / g;
  return Math.max(METERS_PER_CELL, Math.round(cells) * METERS_PER_CELL);
}
