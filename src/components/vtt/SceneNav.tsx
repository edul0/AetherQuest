"use client";

import React, { useEffect, useState } from "react";
import { bodyFont as inter } from "@/src/lib/fonts";
import { Map, Plus } from "lucide-react";
import { supabase } from "@/src/lib/supabase";
import { onResync } from "@/src/lib/resync";
import { ordenarCenas } from "@/src/lib/cenas";


export default function SceneNav({ salaId, onSelectCena, cenaAtivaId, canEdit = true }: any) {
  const [cenas, setCenas] = useState<any[]>([]);

  useEffect(() => {
    const carregarCenas = async () => {
      const { data } = await supabase.from("cenas").select("*").eq("sala_id", salaId);
      if (data && data.length > 0) {
        setCenas(ordenarCenas(data as Array<{ id: string; nome?: string | null }>));
      } else {
        setCenas([]);
      }
    };

    carregarCenas();
    const offResync = onResync(() => void carregarCenas());

    const channel = supabase
      .channel(`cenas_realtime_${salaId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "cenas", filter: `sala_id=eq.${salaId}` },
        () => carregarCenas(),
      )
      .subscribe();

    return () => {
      offResync();
      supabase.removeChannel(channel);
    };
  }, [salaId]);

  const criarNovaCena = async () => {
    const usados = new Set(cenas.map((cena) => cena.nome));
    let numero = cenas.length + 1;
    while (usados.has(`Setor ${numero}`)) numero += 1;
    await supabase.from("cenas").insert([{ sala_id: salaId, nome: `Setor ${numero}` }]);
  };

  return (
    <div data-readonly={!canEdit} className="aq-hud-fade aq-vtt-strip fixed left-3 right-3 top-[72px] z-40 flex items-center gap-2 overflow-x-auto px-3 py-2.5 lg:left-5 lg:right-auto lg:top-[4.6rem] lg:max-w-[min(46vw,640px)]">
      <div className="flex h-10 shrink-0 items-center gap-2 border-r border-white/10 pr-3 text-[9px] font-semibold uppercase tracking-[0.18em] text-[var(--aq-accent)]">
        <Map size={14} />
        <span className="hidden sm:inline">Locais</span>
      </div>

      <div className={`aq-scrollbar flex items-center gap-2 overflow-x-auto px-1 ${inter.className}`}>
        {/* jogador ve so onde esta: o nome das outras cenas entregaria a historia */}
        {cenas.filter((cena) => canEdit || cena.id === cenaAtivaId).map((cena) => (
          <button
            key={cena.id}
            onClick={() => canEdit && onSelectCena(cena)}
            data-active={cenaAtivaId === cena.id}
            className="aq-vtt-chip h-10 whitespace-nowrap px-4 py-0"
          >
            {cena.nome}
          </button>
        ))}
      </div>

      {canEdit ? <button
        onClick={criarNovaCena}
        className="ml-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-[16px] border border-[var(--aq-border)] bg-[rgba(245,242,235,0.055)] text-[var(--aq-accent)] transition-colors hover:border-[var(--aq-border-strong)] hover:bg-[rgba(224,177,90,0.12)]"
        title="Criar Novo Local"
      >
        <Plus size={14} />
      </button> : null}
    </div>
  );
}
