"use client";

import { useEffect, useRef, useState } from "react";
import { FileText, Link2, Minus, Pencil, Plus, StickyNote, Trash2, X } from "lucide-react";
import HandoutImg from "@/src/components/vtt/HandoutImg";
import { PAPEL, QUADRO, useQuadro, type QuadroItem } from "@/src/hooks/useQuadro";
import type { Handout } from "@/src/lib/types";

type Props = { salaId: string; handouts: Handout[]; onOpenHandout: (h: Handout) => void; onClose: () => void };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** inclinacao fixa por papel, tirada do proprio id: igual para todos na mesa */
const giro = (id: string) => ((parseInt(id.slice(0, 4), 16) % 90) - 45) / 12;

export default function QuadroCaso({ salaId, handouts, onOpenHandout, onClose }: Props) {
  const q = useQuadro(salaId);
  const viewRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [sel, setSel] = useState<string | null>(null);
  const [ligando, setLigando] = useState<string | null>(null);
  const [editando, setEditando] = useState<{ id: string; texto: string } | null>(null);
  const [escolhendo, setEscolhendo] = useState(false);
  const drag = useRef<{ id: string; px: number; py: number; x: number; y: number; moved: boolean } | null>(null);

  // comeca mostrando o quadro inteiro no PC e uma parte legivel no celular
  useEffect(() => {
    const v = viewRef.current;
    if (!v) return;
    const w = v.clientWidth / QUADRO.width;
    const h = v.clientHeight / QUADRO.height;
    // em pe, o quadro preenche a altura e rola para os lados
    const inicial = clamp(v.clientHeight > v.clientWidth ? Math.max(w, h) : Math.min(w, h), 0.62, 1.15);
    setZoom(inicial);
  }, []);
  // com o zoom pronto e os papeis carregados, centraliza no que ja existe
  const centrado = useRef(false);
  useEffect(() => {
    const v = viewRef.current;
    if (!v || !q.carregado || centrado.current) return;
    centrado.current = true;
    const cx = q.itens.length ? q.itens.reduce((s, i) => s + i.x, 0) / q.itens.length + PAPEL.width / 2 : QUADRO.width / 2;
    const cy = q.itens.length ? q.itens.reduce((s, i) => s + i.y, 0) / q.itens.length + PAPEL.height / 2 : QUADRO.height / 2;
    v.scrollTo({ left: cx * zoom - v.clientWidth / 2, top: cy * zoom - v.clientHeight / 2 });
  }, [q.carregado, q.itens, zoom]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (editando) setEditando(null);
      else if (ligando) setLigando(null);
      else if (escolhendo) setEscolhendo(false);
      else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editando, escolhendo, ligando, onClose]);

  const lugarLivre = () => {
    const v = viewRef.current!;
    const base = { x: (v.scrollLeft + v.clientWidth / 2) / zoom - PAPEL.width / 2, y: (v.scrollTop + v.clientHeight / 2) / zoom - PAPEL.height / 2 };
    for (let i = 0; i < 24; i += 1) {
      const p = { x: base.x + Math.cos(i * 1.4) * i * 26, y: base.y + Math.sin(i * 1.4) * i * 20 };
      if (!q.itens.some((o) => Math.abs(o.x - p.x) < PAPEL.width * 0.8 && Math.abs(o.y - p.y) < PAPEL.height * 0.8)) return limitar(p.x, p.y);
    }
    return limitar(base.x, base.y);
  };
  const limitar = (x: number, y: number) => ({ x: Math.round(clamp(x, 0, QUADRO.width - PAPEL.width)), y: Math.round(clamp(y, 0, QUADRO.height - PAPEL.height)) });

  const tocar = (id: string) => {
    if (ligando) {
      if (ligando !== id) void q.ligar(ligando, id);
      setLigando(null);
      return;
    }
    setSel((cur) => (cur === id ? null : id));
  };
  const novaNota = async () => {
    const item = await q.prender({ tipo: "nota", ...lugarLivre() });
    if (item) {
      setSel(item.id);
      setEditando({ id: item.id, texto: "" });
    }
  };
  const fecharEdicao = (salvar: boolean) => {
    if (!editando) return;
    const { id, texto } = editando;
    const antes = q.itens.find((i) => i.id === id);
    setEditando(null);
    const limpo = texto.trim().slice(0, 240);
    // nota nova que ficou em branco nao fica no quadro
    if (!(salvar ? limpo : antes?.texto)) void q.soltar(id);
    else if (salvar && limpo !== antes?.texto) void q.gravar(id, { texto: limpo });
  };

  const arquivo = (item: QuadroItem) => handouts.find((h) => h.id === item.handout_id) ?? null;
  const pino = (i: QuadroItem) => ({ x: i.x + PAPEL.width / 2, y: i.y + 6 });
  const selecionado = q.itens.find((i) => i.id === sel) ?? null;
  const soltos = handouts.filter((h) => h.tipo !== "roteiro" && !q.itens.some((i) => i.handout_id === h.id));

  return (
    <div className="aq-quadro" role="dialog" aria-modal="true" aria-label="Quadro do caso">
      <header>
        <h2>Quadro do caso</h2>
        <div>
          <button type="button" className="aq-quadro-btn" onClick={() => void novaNota()} disabled={!q.carregado}><StickyNote size={16} /> Nota</button>
          <button type="button" className="aq-quadro-btn" onClick={() => setEscolhendo((v) => !v)} disabled={!q.carregado} aria-expanded={escolhendo}><FileText size={16} /> Pista</button>
          <button type="button" className="aq-quadro-ico" onClick={() => setZoom((z) => clamp(z - 0.15, 0.4, 1.6))} aria-label="Afastar"><Minus size={16} /></button>
          <button type="button" className="aq-quadro-ico" onClick={() => setZoom((z) => clamp(z + 0.15, 0.4, 1.6))} aria-label="Aproximar"><Plus size={16} /></button>
          <button type="button" className="aq-quadro-ico" onClick={onClose} aria-label="Fechar quadro"><X size={18} /></button>
        </div>
      </header>
      {escolhendo ? (
        <div className="aq-quadro-pick">
          {soltos.length ? soltos.map((h) => (
            <button key={h.id} type="button" className="aq-quadro-opt" onClick={() => { setEscolhendo(false); void q.prender({ tipo: "pista", handout_id: h.id, ...lugarLivre() }); }}>{h.titulo}</button>
          )) : <p>Todos os arquivos que vocês têm já estão no quadro.</p>}
        </div>
      ) : null}
      {q.erro ? <p className="aq-quadro-err" role="alert">{q.erro}</p> : null}

      <div ref={viewRef} className="aq-quadro-view" onClick={(e) => { if (!(e.target as HTMLElement).closest(".aq-quadro-papel")) { setSel(null); setLigando(null); } }}>
        <div className="aq-quadro-size" style={{ width: QUADRO.width * zoom, height: QUADRO.height * zoom }}>
          <div className="aq-quadro-cork" style={{ width: QUADRO.width, height: QUADRO.height, transform: `scale(${zoom})` }}>
            {q.itens.map((item) => {
              const h = arquivo(item);
              return (
                <div
                  key={item.id}
                  className="aq-quadro-papel"
                  data-tipo={item.tipo}
                  data-sel={sel === item.id || undefined}
                  data-alvo={(ligando && ligando !== item.id) || undefined}
                  data-drag={drag.current?.id === item.id || undefined}
                  role="button"
                  tabIndex={0}
                  aria-label={item.tipo === "nota" ? `Nota: ${item.texto || "em branco"}` : `Pista: ${h?.titulo ?? "ainda não revelada para você"}`}
                  style={{ transform: `translate(${item.x}px, ${item.y}px) rotate(${giro(item.id)}deg)`, width: PAPEL.width, minHeight: PAPEL.height }}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tocar(item.id); } }}
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement).closest("textarea")) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    drag.current = { id: item.id, px: e.clientX, py: e.clientY, x: item.x, y: item.y, moved: false };
                  }}
                  onPointerMove={(e) => {
                    const d = drag.current;
                    if (!d || d.id !== item.id) return;
                    if (!d.moved && Math.hypot(e.clientX - d.px, e.clientY - d.py) < 6) return;
                    d.moved = true;
                    const p = limitar(d.x + (e.clientX - d.px) / zoom, d.y + (e.clientY - d.py) / zoom);
                    q.mover(item.id, p.x, p.y);
                  }}
                  onPointerUp={(e) => {
                    const d = drag.current;
                    drag.current = null;
                    if (!d || d.id !== item.id) return;
                    if (!d.moved) return tocar(item.id);
                    void q.gravar(item.id, limitar(d.x + (e.clientX - d.px) / zoom, d.y + (e.clientY - d.py) / zoom));
                  }}
                  onPointerCancel={() => { const d = drag.current; drag.current = null; if (d?.moved) q.mover(d.id, d.x, d.y); }}
                >
                  <i aria-hidden="true" />
                  {editando?.id === item.id ? (
                    <textarea autoFocus className="aq-quadro-edit" value={editando.texto} maxLength={240} rows={4} onChange={(e) => setEditando({ id: item.id, texto: e.target.value })} onBlur={() => fecharEdicao(true)} placeholder="O que vocês sabem?" aria-label="Texto da nota" />
                  ) : item.tipo === "nota" ? (
                    <p>{item.texto || "…"}</p>
                  ) : h ? (
                    <>
                      {h.image_url ? <span className="aq-quadro-foto"><HandoutImg src={h.image_url} alt="" /></span> : <p className="aq-quadro-trecho">{(h.content ?? "").slice(0, 90)}</p>}
                      <strong>{h.titulo}</strong>
                    </>
                  ) : (
                    <p className="aq-quadro-virado">Papel virado. Você ainda não viu esta pista.</p>
                  )}
                </div>
              );
            })}
            {/* fios por cima dos papeis, de alfinete a alfinete, com uma leve barriga */}
            <svg width={QUADRO.width} height={QUADRO.height} aria-hidden="true">
              {q.fios.map((f) => {
                const a = q.itens.find((i) => i.id === f.de_id);
                const b = q.itens.find((i) => i.id === f.para_id);
                if (!a || !b) return null;
                const p = pino(a);
                const r = pino(b);
                const queda = Math.min(46, Math.hypot(p.x - r.x, p.y - r.y) * 0.08);
                return <path key={f.id} d={`M ${p.x} ${p.y} Q ${(p.x + r.x) / 2} ${(p.y + r.y) / 2 + queda} ${r.x} ${r.y}`} />;
              })}
            </svg>
          </div>
        </div>
      </div>

      <footer>
        {ligando ? (
          <p>Toque em outro papel para ligar. Se já estiverem ligados, o fio é cortado. <button type="button" className="aq-quadro-btn" onClick={() => setLigando(null)}>Cancelar</button></p>
        ) : selecionado && editando?.id !== selecionado.id ? (
          <div className="aq-quadro-acts">
            <button type="button" className="aq-quadro-btn" onClick={() => setLigando(selecionado.id)}><Link2 size={16} /> Ligar</button>
            {selecionado.tipo === "nota" ? <button type="button" className="aq-quadro-btn" onClick={() => setEditando({ id: selecionado.id, texto: selecionado.texto })}><Pencil size={16} /> Editar</button> : null}
            {arquivo(selecionado) ? <button type="button" className="aq-quadro-btn" onClick={() => onOpenHandout(arquivo(selecionado)!)}><FileText size={16} /> Abrir</button> : null}
            <button type="button" className="aq-quadro-btn" onClick={() => { setSel(null); void q.soltar(selecionado.id); }}><Trash2 size={16} /> Tirar</button>
          </div>
        ) : (
          <p>{!q.carregado && !q.erro ? "Abrindo o quadro…" : q.itens.length ? "Arraste os papéis. Toque num deles para ligar, editar ou tirar." : "O quadro está vazio. Prenda a primeira nota ou pista."}</p>
        )}
      </footer>
    </div>
  );
}
