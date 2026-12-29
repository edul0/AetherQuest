import { applyCombatResourceChange, type CombatOperation, type CombatResourceKey } from "@/src/lib/combat";
import { OP2_PRESET_KEY } from "@/src/lib/op2";
import { supabase, withFreshSession } from "@/src/lib/supabase";
import type { Token } from "@/src/lib/types";

export type SheetChange =
  | { ok: true; nome: string; before: number; after: number; max: number; changed: boolean; conditions: string[] | null; aviso: string }
  | { ok: false; denied: boolean; message: string };

export function resourceName(recurso: CombatResourceKey, sistema: string | null | undefined) {
  if (recurso === "pe") return "PE";
  if (sistema === OP2_PRESET_KEY) return recurso === "vida" ? "PV" : "PD";
  return recurso === "vida" ? "Vida" : "Sanidade";
}

/** Ordem 2: quem sai do zero recomeca a contagem dos testes de ferimento/trauma. */
export function resetDeathTests(dados: Record<string, any>, recurso: CombatResourceKey, sistema: string | null | undefined) {
  if (sistema !== OP2_PRESET_KEY || !dados.op2 || recurso === "pe") return dados;
  return { ...dados, op2: { ...dados.op2, [recurso === "vida" ? "testesFerimento" : "testesTrauma"]: 0 } };
}

/**
 * Dano ou cura numa ficha da mesa: parte do valor que esta no banco, confere se o
 * banco aceitou, mostra o numero no mapa e derruba ou levanta o personagem.
 */
export async function applyToSheet(
  token: Token,
  change: { recurso: CombatResourceKey; operation: CombatOperation; amount: number; reduction?: number },
): Promise<SheetChange> {
  const fichaId = token.ficha_id;
  if (!fichaId) return { ok: false, denied: false, message: "Este token não tem ficha." };
  const { recurso, operation, amount } = change;
  const heal = operation === "heal";

  const { data: atual, error: readError } = await withFreshSession(() => supabase.from("fichas").select("dados, sistema_preset").eq("id", fichaId).maybeSingle());
  if (readError || !atual) return { ok: false, denied: false, message: `Não foi possível ler a ficha: ${readError?.message ?? "ficha não encontrada"}.` };
  const { dados, sistema_preset: sistema } = atual as { dados: Record<string, any>; sistema_preset: string | null };
  const nome = resourceName(recurso, sistema);
  const result = applyCombatResourceChange(dados, { sistema, target: recurso, operation, amount, mitigation: change.reduction });
  const { before, after } = result.entry;
  const max = result.resource.max;
  if (max <= 0) return { ok: false, denied: false, message: `Esta ficha não tem ${nome} (máximo 0). Ajuste o máximo na ficha.` };
  if (heal && before >= max) return { ok: true, nome, before, after: before, max, changed: false, conditions: null, aviso: "" };

  const nextDados = heal && before === 0 && after > 0 ? resetDeathTests(result.nextDados, recurso, sistema) : result.nextDados;
  // .select() devolve as linhas alteradas: sem linha, a RLS barrou
  const { data: salvas, error } = await withFreshSession(() => supabase.from("fichas").update({ dados: nextDados }).eq("id", fichaId).select("id"));
  if (error) return { ok: false, denied: false, message: `Não foi possível aplicar: ${error.message}` };
  if (!salvas?.length) return { ok: false, denied: true, message: "O banco não deixou mudar esta ficha." };

  window.dispatchEvent(new CustomEvent("aq:ficha-local", { detail: { id: fichaId, dados: nextDados } }));
  window.dispatchEvent(new CustomEvent("aq-combat-float", { detail: { tokenId: token.id, text: `${heal ? "+" : "-"}${Math.abs(after - before)}`, tone: heal ? "heal" : "damage" } }));

  let conditions: string[] | null = null;
  let aviso = "";
  if (recurso === "vida" && (before === 0) !== (after === 0)) {
    const tags = Array.isArray(token.conditions) ? token.conditions : [];
    const up = tags.filter((c) => !/^caido(@\d+)?$/i.test(c));
    const next = after === 0 ? [...up, "caido"] : up;
    if (next.length !== tags.length) {
      const { error: tokenError } = await supabase.from("tokens").update({ conditions: next }).eq("id", token.id);
      if (tokenError) aviso = `A vida mudou, mas a condição no mapa não: ${tokenError.message}`;
      else {
        conditions = next;
        window.dispatchEvent(new CustomEvent("aq:remote-token-move", { detail: { cenaId: token.cena_id, tokenId: token.id } }));
      }
    }
  }
  return { ok: true, nome, before, after, max, changed: true, conditions, aviso };
}
