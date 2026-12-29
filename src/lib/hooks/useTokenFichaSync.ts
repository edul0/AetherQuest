"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../supabase";
import { FichaVTTSnapshot } from "../types";
import { onResync } from "@/src/lib/resync";

export function useTokenFichaSync(fichaIds: string[]): Record<string, FichaVTTSnapshot> {
  const [fichasMap, setFichasMap] = useState<Record<string, FichaVTTSnapshot>>({});
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const idsKey = useMemo(() => Array.from(new Set(fichaIds.filter(Boolean))).sort().join(","), [fichaIds]);
  const validIds = useMemo(() => (idsKey ? idsKey.split(",") : []), [idsKey]);

  useEffect(() => {
    if (validIds.length === 0) {
      setFichasMap({});
      return;
    }

    let active = true;

    const fetchFichas = async () => {
      const { data, error } = await supabase
        .from("fichas")
        .select("id, user_id, nome_personagem, sistema_preset, avatar_url, dados")
        .in("id", validIds);

      if (!active) return;

      if (error) {
        console.error("[useTokenFichaSync] Fetch error:", error);
        // releitura que falhou nao apaga o que ja esta na tela
        return;
      }

      const nextMap: Record<string, FichaVTTSnapshot> = {};
      (data ?? []).forEach((ficha) => {
        nextMap[ficha.id] = ficha as FichaVTTSnapshot;
      });
      setFichasMap(nextMap);
    };

    void fetchFichas();
    const offResync = onResync(() => void fetchFichas());

    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }

    channelRef.current = supabase
      .channel(`fichas_vtt_sync_${idsKey.slice(0, 60)}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "fichas" },
        (payload) => {
          const updated = payload.new as FichaVTTSnapshot;
          if (!validIds.includes(updated.id)) return;
          setFichasMap((prev) => ({ ...prev, [updated.id]: updated }));
        },
      )
      .subscribe();

    return () => {
      active = false;
      offResync();
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, [idsKey, validIds]);

  // mudanca feita neste aparelho aparece na hora, sem esperar o tempo real devolver
  useEffect(() => {
    const onLocal = (event: Event) => {
      const { id, dados } = (event as CustomEvent<{ id: string; dados: FichaVTTSnapshot["dados"] }>).detail;
      setFichasMap((prev) => (prev[id] ? { ...prev, [id]: { ...prev[id], dados } } : prev));
    };
    window.addEventListener("aq:ficha-local", onLocal);
    return () => window.removeEventListener("aq:ficha-local", onLocal);
  }, []);

  return fichasMap;
}
