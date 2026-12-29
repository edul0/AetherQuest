"use client";

import { HeartPulse, Plus, Trash2 } from "lucide-react";
import type { CombatResourceKey } from "@/src/lib/combat";
import { healOf, type CarriedItem } from "@/src/lib/healing";

type Props = {
  itens: CarriedItem[];
  onChange: (next: CarriedItem[]) => void;
  onUse: (item: CarriedItem) => void;
  /** recursos que este sistema tem, com o nome usado nele */
  recursos: Array<{ key: CombatResourceKey; label: string }>;
  newId: () => string;
};

/** Itens carregados. O coracao marca o item como de cura: aparece quanto cura e o botao Usar. */
export default function ItemList({ itens, onChange, onUse, recursos, newId }: Props) {
  const update = (id: string, p: Partial<CarriedItem>) => onChange(itens.map((it) => (it.id === id ? { ...it, ...p } : it)));
  const toggleHeal = (it: CarriedItem) => {
    const heal = healOf(it);
    if (it.cura === undefined) return update(it.id, { cura: heal?.formula ?? "", recurso: heal?.recurso ?? "vida" });
    onChange(itens.map((x) => (x.id === it.id ? { id: x.id, nome: x.nome, qtd: x.qtd, desc: x.desc } : x)));
  };

  return (
    <>
      {itens.length === 0 ? <p className="op2-empty">Nada carregado. Anote aqui o que o personagem leva consigo.</p> : null}
      <div className="op2-list">
        {itens.map((it) => {
          const heal = healOf(it);
          const nome = it.nome || "item";
          return (
            <div key={it.id} className="aq-item">
              <div className="op2-gear-row op2-gear-item aq-item-row">
                <input value={it.nome} onChange={(e) => update(it.id, { nome: e.target.value })} placeholder="Item" aria-label="Nome do item" className="op2-gear-name" maxLength={60} />
                <input type="number" min={0} value={it.qtd} onChange={(e) => update(it.id, { qtd: Math.max(0, Number(e.target.value) || 0) })} aria-label={`Quantidade de ${nome}`} className="op2-gear-qtd" />
                <input value={it.desc} onChange={(e) => update(it.id, { desc: e.target.value })} placeholder="Nota (efeito, onde está...)" aria-label={`Nota de ${nome}`} maxLength={300} />
                <button type="button" className="op2-gear-roll" aria-pressed={it.cura !== undefined} data-on={Boolean(heal) || undefined} onClick={() => toggleHeal(it)} aria-label={`${nome} é item de cura`} title="Item de cura"><HeartPulse size={14} /></button>
                <button type="button" className="op2-gear-del" onClick={() => onChange(itens.filter((x) => x.id !== it.id))} aria-label={`Remover ${nome}`}><Trash2 size={13} /></button>
              </div>
              {heal ? (
                <div className="aq-item-heal">
                  <span>Cura</span>
                  <input value={it.cura ?? heal.formula ?? ""} onChange={(e) => update(it.id, { cura: e.target.value, recurso: heal.recurso })} placeholder="2d8+2" aria-label={`Quanto ${nome} cura`} maxLength={24} data-invalid={!heal.formula || undefined} />
                  <select value={heal.recurso} onChange={(e) => update(it.id, { cura: it.cura ?? heal.formula ?? "", recurso: e.target.value as CombatResourceKey })} aria-label={`O que ${nome} cura`}>
                    {recursos.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
                  </select>
                  <button type="button" className="aq-hab-use" disabled={it.qtd < 1} onClick={() => onUse(it)}>{it.qtd < 1 ? "Acabou" : "Usar"}</button>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      <button type="button" className="op2-ghost op2-gear-add" onClick={() => onChange([...itens, { id: newId(), nome: "", qtd: 1, desc: "" }])}>
        <Plus size={12} /> Item
      </button>
    </>
  );
}
