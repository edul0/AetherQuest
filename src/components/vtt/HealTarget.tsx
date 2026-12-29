"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";

export type HealOption = { tokenId: string | null; nome: string; avatar: string | null; atual: number; max: number; self: boolean; bloqueio?: string };

/** "Curar quem?": quem esta na cena, com a vida de cada um. */
export default function HealTarget({ title, note, resource, options, onPick, onClose }: { title: string; note?: string; resource: string; options: HealOption[]; onPick: (option: HealOption) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>(".aq-heal-opt:not(:disabled)")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="aq-heal-back" onClick={onClose}>
      <div ref={ref} className="aq-heal" role="dialog" aria-modal="true" aria-label={`${title}: curar quem?`} onClick={(event) => event.stopPropagation()}>
        <header>
          <div><small>{title}</small><h3>Curar quem?</h3>{note ? <p>{note}</p> : null}</div>
          <button type="button" onClick={onClose} aria-label="Cancelar"><X size={16} /></button>
        </header>
        {options.map((o) => {
          const full = o.max > 0 && o.atual >= o.max;
          return (
            <button key={o.tokenId ?? "self"} type="button" className="aq-heal-opt" disabled={full || o.max <= 0 || Boolean(o.bloqueio)} onClick={() => onPick(o)}>
              <span className="aq-heal-face">{o.avatar ? <img src={o.avatar} alt="" /> : o.nome.slice(0, 2).toUpperCase()}</span>
              <span className="aq-heal-name">{o.nome}{o.self ? <em>quem está usando</em> : null}</span>
              <span className="aq-heal-hp">{o.max > 0 ? `${o.atual}/${o.max} ${resource}` : `sem ${resource}`}{full ? <em>cheio</em> : o.bloqueio ? <em>{o.bloqueio}</em> : null}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
