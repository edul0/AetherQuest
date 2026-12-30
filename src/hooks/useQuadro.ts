import { useCallback, useEffect, useState } from "react";
import { onResync } from "@/src/lib/resync";
import { supabase, withFreshSession } from "@/src/lib/supabase";

export type QuadroItem = { id: string; sala_id: string; autor_id: string | null; tipo: "nota" | "pista"; texto: string; handout_id: string | null; x: number; y: number; created_at: string };
export type QuadroFio = { id: string; sala_id: string; de_id: string; para_id: string };

export const QUADRO = { width: 1400, height: 900 };
export const PAPEL = { width: 180, height: 120 };

const porId = <T extends { id: string }>(lista: T[], novo: T) => (lista.some((i) => i.id === novo.id) ? lista.map((i) => (i.id === novo.id ? novo : i)) : [...lista, novo]);

/** Quadro do caso: todos na mesa mexem no mesmo. So carrega com o quadro aberto. */
export function useQuadro(salaId: string | null) {
  const [itens, setItens] = useState<QuadroItem[]>([]);
  const [fios, setFios] = useState<QuadroFio[]>([]);
  const [erro, setErro] = useState("");
  const [carregado, setCarregado] = useState(false);

  useEffect(() => {
    setItens([]);
    setFios([]);
    setCarregado(false);
    setErro("");
    if (!salaId) return;
    let alive = true;
    const load = async () => {
      const [a, b] = await Promise.all([
        supabase.from("quadro_itens").select("*").eq("sala_id", salaId).order("created_at"),
        supabase.from("quadro_fios").select("*").eq("sala_id", salaId),
      ]);
      if (!alive) return;
      if (a.error || b.error) {
        const msg = (a.error ?? b.error)!.message;
        setErro(/quadro_/.test(msg) ? "Falta rodar o SQL do quadro no Supabase." : `Não deu para abrir o quadro: ${msg}.`);
        return;
      }
      setItens((a.data ?? []) as QuadroItem[]);
      setFios((b.data ?? []) as QuadroFio[]);
      setCarregado(true);
    };
    void load();
    const off = onResync(() => void load());
    const channel = supabase
      .channel(`quadro_${salaId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "quadro_itens", filter: `sala_id=eq.${salaId}` }, (p) => {
        if (p.eventType === "DELETE") {
          const id = (p.old as { id: string }).id;
          setItens((cur) => cur.filter((i) => i.id !== id));
          setFios((cur) => cur.filter((f) => f.de_id !== id && f.para_id !== id));
        } else setItens((cur) => porId(cur, p.new as QuadroItem));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "quadro_fios", filter: `sala_id=eq.${salaId}` }, (p) => {
        if (p.eventType === "DELETE") setFios((cur) => cur.filter((f) => f.id !== (p.old as { id: string }).id));
        else setFios((cur) => porId(cur, p.new as QuadroFio));
      })
      .subscribe();
    return () => {
      alive = false;
      off();
      supabase.removeChannel(channel);
    };
  }, [salaId]);

  const falhou = (acao: string, error: { message: string } | null) => {
    setErro(error ? `Não deu para ${acao}: ${error.message}.` : "");
    return !error;
  };

  const prender = useCallback(
    async (novo: { tipo: QuadroItem["tipo"]; texto?: string; handout_id?: string; x: number; y: number }) => {
      if (!salaId) return null;
      const { data, error } = await withFreshSession(() => supabase.from("quadro_itens").insert([{ sala_id: salaId, texto: "", ...novo }]).select().single());
      if (!falhou("prender o papel", error) || !data) return null;
      setItens((cur) => porId(cur, data as QuadroItem));
      return data as QuadroItem;
    },
    [salaId],
  );
  /** so na tela, durante o arrasto */
  const mover = (id: string, x: number, y: number) => setItens((cur) => cur.map((i) => (i.id === id ? { ...i, x, y } : i)));
  const gravar = async (id: string, patch: Partial<Pick<QuadroItem, "x" | "y" | "texto">>) => {
    setItens((cur) => cur.map((i) => (i.id === id ? { ...i, ...patch } : i)));
    const { error } = await withFreshSession(() => supabase.from("quadro_itens").update(patch).eq("id", id));
    return falhou("gravar", error);
  };
  const soltar = async (id: string) => {
    const { error } = await withFreshSession(() => supabase.from("quadro_itens").delete().eq("id", id));
    if (falhou("tirar o papel", error)) {
      setItens((cur) => cur.filter((i) => i.id !== id));
      setFios((cur) => cur.filter((f) => f.de_id !== id && f.para_id !== id));
    }
  };
  /** liga os dois papeis; se ja estavam ligados, corta o fio */
  const ligar = async (de: string, para: string) => {
    if (!salaId || de === para) return;
    const ja = fios.find((f) => (f.de_id === de && f.para_id === para) || (f.de_id === para && f.para_id === de));
    if (ja) {
      const { error } = await withFreshSession(() => supabase.from("quadro_fios").delete().eq("id", ja.id));
      if (falhou("cortar o fio", error)) setFios((cur) => cur.filter((f) => f.id !== ja.id));
      return;
    }
    const { data, error } = await withFreshSession(() => supabase.from("quadro_fios").insert([{ sala_id: salaId, de_id: de, para_id: para }]).select().single());
    if (falhou("ligar", error) && data) setFios((cur) => porId(cur, data as QuadroFio));
  };

  return { itens, fios, erro, carregado, prender, mover, gravar, soltar, ligar };
}
