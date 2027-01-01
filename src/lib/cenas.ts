import { supabase } from "@/src/lib/supabase";

/** O banco devolve as cenas fora de ordem depois de cada edicao: aqui a ordem e sempre a mesma (Setor 2 antes de Setor 10). */
export function ordenarCenas<T extends { id: string; nome?: string | null }>(cenas: T[]): T[] {
  return [...cenas].sort((a, b) => (a.nome ?? "").localeCompare(b.nome ?? "", "pt-BR", { numeric: true }) || a.id.localeCompare(b.id));
}

const chave = (salaId: string) => `aq:ultima-cena:${salaId}`;
export function lembrarCena(salaId: string, cenaId: string) {
  try {
    window.localStorage.setItem(chave(salaId), cenaId);
  } catch {
    /* sem storage: abre na primeira cena */
  }
}
export function cenaLembrada(salaId: string): string | null {
  try {
    return window.localStorage.getItem(chave(salaId));
  } catch {
    return null;
  }
}

export type MembroDoGrupo = { tokenId: string; fichaId: string; cenaId: string; nome: string; userId: string };

/** Onde esta cada personagem (nao monstro) da sala. null = o banco nao respondeu. */
export async function lerPersonagens(salaId: string): Promise<MembroDoGrupo[] | null> {
  const { data: tokens, error } = await supabase.from("tokens").select("id, ficha_id, cena_id, nome").eq("sala", salaId).not("ficha_id", "is", null);
  if (error || !tokens) return null;
  const linhas = tokens as Array<{ id: string; ficha_id: string; cena_id: string | null; nome: string | null }>;
  const ids = Array.from(new Set(linhas.map((t) => t.ficha_id)));
  if (!ids.length) return [];
  const { data: fichas, error: erroFichas } = await supabase.from("fichas").select("id, user_id, nome_personagem, dados").in("id", ids);
  if (erroFichas || !fichas) return null;
  const porId = new Map((fichas as Array<{ id: string; user_id: string | null; nome_personagem: string | null; dados: { tipo_entidade?: string } | null }>).map((f) => [f.id, f]));
  return linhas.flatMap((t) => {
    const f = porId.get(t.ficha_id);
    if (!t.cena_id || !f?.user_id || f.dados?.tipo_entidade === "monstro") return [];
    return [{ tokenId: t.id, fichaId: f.id, cenaId: t.cena_id, nome: f.nome_personagem || t.nome || "Personagem", userId: f.user_id }];
  });
}
