"use client";

import { useState } from "react";
import { Footprints } from "lucide-react";
import type { MembroDoGrupo } from "@/src/lib/cenas";

type Props = { fora: MembroDoGrupo[]; nomeDaCena: (id: string) => string; levando: boolean; onLevar: (quem: MembroDoGrupo[]) => void };

/** Mestre olhando uma cena em que o grupo nao esta: prepara em paz e traz todos quando quiser. */
export default function GrupoBar({ fora, nomeDaCena, levando, onLevar }: Props) {
  const [escolhendo, setEscolhendo] = useState(false);
  const lugares = Array.from(new Set(fora.map((m) => nomeDaCena(m.cenaId))));
  return (
    <div className="aq-grupo" role="status">
      <p>{fora.length === 1 ? `${fora[0].nome} está` : `${fora.length} personagens estão`} em {lugares.join(" e ")}.</p>
      <div>
        <button type="button" className="aq-grupo-go" disabled={levando} onClick={() => onLevar(fora)}>
          <Footprints size={15} /> {levando ? "Trazendo…" : fora.length === 1 ? "Trazer para cá" : "Trazer todos"}
        </button>
        {fora.length > 1 ? <button type="button" className="aq-grupo-pick" aria-expanded={escolhendo} onClick={() => setEscolhendo((v) => !v)}>Só alguém</button> : null}
      </div>
      {escolhendo && fora.length > 1 ? (
        <div>
          {fora.map((m) => <button key={m.tokenId} type="button" className="aq-grupo-pick" disabled={levando} onClick={() => onLevar([m])}>{m.nome}</button>)}
        </div>
      ) : null}
    </div>
  );
}
