import { useCallback, useEffect, useRef, useState } from "react";
import { onResync } from "@/src/lib/resync";
import { supabase, withFreshSession } from "@/src/lib/supabase";

export type Segredo = { id: string; sala_id: string; autor_id: string; para_id: string; texto: string; tipo: "sussurro" | "visao"; created_at: string; lido_em: string | null };

/** Mensagens entre o mestre e um jogador so. O banco nao entrega aos outros. */
export function useSegredos(salaId: string | null, userId: string | null) {
  const [segredos, setSegredos] = useState<Segredo[]>([]);
  const [erro, setErro] = useState("");
  const lidosAqui = useRef(new Set<string>());

  useEffect(() => {
    setSegredos([]);
    if (!salaId || !userId) return;
    let alive = true;
    const juntar = (novos: Segredo[]) =>
      setSegredos((atual) => {
        const porId = new Map(atual.map((s) => [s.id, s]));
        for (const s of novos) porId.set(s.id, lidosAqui.current.has(s.id) && !s.lido_em ? { ...s, lido_em: new Date().toISOString() } : s);
        return Array.from(porId.values()).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 80);
      });
    const load = async () => {
      const { data, error } = await supabase.from("segredos").select("*").eq("sala_id", salaId).order("created_at", { ascending: false }).limit(60);
      // banco sem a tabela: o recurso so fica vazio, sem atrapalhar a mesa
      if (alive && !error) juntar((data ?? []) as Segredo[]);
    };
    void load();
    const off = onResync(() => void load());
    const channel = supabase
      .channel(`segredos_${salaId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "segredos", filter: `sala_id=eq.${salaId}` }, (payload) => {
        if (payload.eventType !== "DELETE") juntar([payload.new as Segredo]);
      })
      .subscribe();
    return () => {
      alive = false;
      off();
      supabase.removeChannel(channel);
    };
  }, [salaId, userId]);

  const enviar = useCallback(
    async (paraId: string, texto: string, tipo: Segredo["tipo"]) => {
      const limpo = texto.trim().slice(0, 500);
      if (!salaId || !userId || !limpo) return false;
      const { data, error } = await withFreshSession(() => supabase.from("segredos").insert([{ sala_id: salaId, para_id: paraId, texto: limpo, tipo }]).select().single());
      if (error || !data) {
        setErro(/segredos/.test(error?.message ?? "") && /exist|schema cache|find/i.test(error?.message ?? "") ? "Falta rodar o SQL dos segredos no Supabase." : `Não foi enviado: ${error?.message ?? "sem resposta do banco"}.`);
        return false;
      }
      setErro("");
      setSegredos((atual) => (atual.some((s) => s.id === (data as Segredo).id) ? atual : [data as Segredo, ...atual]));
      return true;
    },
    [salaId, userId],
  );

  const marcarLido = useCallback((ids: string[]) => {
    const novos = ids.filter((id) => !lidosAqui.current.has(id));
    if (!novos.length) return;
    novos.forEach((id) => lidosAqui.current.add(id));
    const agora = new Date().toISOString();
    setSegredos((atual) => atual.map((s) => (novos.includes(s.id) ? { ...s, lido_em: s.lido_em ?? agora } : s)));
    void supabase.from("segredos").update({ lido_em: agora }).in("id", novos).then(({ error }) => {
      if (error) console.warn("[segredos] marca de lido nao gravou:", error.message);
    });
  }, []);

  const recebidosNovos = segredos.filter((s) => s.para_id === userId && !s.lido_em);
  return { segredos, recebidosNovos, enviar, marcarLido, erro };
}
