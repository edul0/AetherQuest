"use client";

import { useRef } from "react";
import { Music, Pause, Play, Swords, Trash2, Upload, X } from "lucide-react";
import type { useTrilha } from "@/src/hooks/useTrilha";

type Props = {
  som: ReturnType<typeof useTrilha>;
  mestre: boolean;
  ligado: boolean;
  onLigado: (value: boolean) => void;
  onClose: () => void;
  /** jogador: a tela reage a sanidade do personagem */
  efeitos?: { ligado: boolean; onLigado: (value: boolean) => void };
};

/** Som da mesa: volume de cada um; o mestre tambem escolhe a musica de todos. */
export default function SomPanel({ som, mestre, ligado, onLigado, onClose, efeitos }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div className="aq-som" role="dialog" aria-label="Som da mesa">
      <header>
        <h3>Som da mesa</h3>
        <button type="button" className="aq-som-x" onClick={onClose} aria-label="Fechar"><X size={16} /></button>
      </header>
      <label className="aq-som-row">
        <input type="checkbox" checked={ligado} onChange={(e) => onLigado(e.target.checked)} /> Som ligado neste aparelho
      </label>
      <label className="aq-som-row">
        <span>Volume da música</span>
        <input type="range" min={0} max={1} step={0.05} value={som.volume} onChange={(e) => som.setVolume(Number(e.target.value))} disabled={!ligado} aria-label="Volume da música" />
      </label>
      <p className="aq-som-now"><Music size={14} aria-hidden="true" /> {som.atual ? som.atual.nome : "Nenhuma música tocando"}{som.bloqueado ? <em>Toque na tela para começar a ouvir.</em> : null}</p>

      {efeitos ? (
        <label className="aq-som-row">
          <input type="checkbox" checked={efeitos.ligado} onChange={(e) => efeitos.onLigado(e.target.checked)} /> A tela reage à minha Sanidade
        </label>
      ) : null}

      {mestre ? (
        <div className="aq-som-lib">
          <h4>Trilha de todos</h4>
          {som.trilha.lista.length === 0 ? <p>Envie músicas do seu aparelho. Todos na mesa ouvem a que você tocar.</p> : null}
          <ul>
            {som.trilha.lista.map((m) => {
              const tocando = som.trilha.atual === m.id;
              return (
                <li key={m.id} data-on={tocando || undefined}>
                  <button type="button" className="aq-som-play" onClick={() => void som.tocar(tocando ? null : m.id)} aria-label={tocando ? `Parar ${m.nome}` : `Tocar ${m.nome}`}>
                    {tocando ? <Pause size={15} /> : <Play size={15} />}<span>{m.nome}</span>
                  </button>
                  <button type="button" className="aq-som-act" data-on={m.combate || undefined} aria-pressed={Boolean(m.combate)} onClick={() => void som.marcarCombate(m.id)} aria-label={`${m.nome} é a música de combate`} title="Tocar sozinha quando o combate começar"><Swords size={14} /></button>
                  <button type="button" className="aq-som-act" onClick={() => { if (window.confirm(`Apagar "${m.nome}" da mesa?`)) void som.remover(m.id); }} aria-label={`Apagar ${m.nome}`}><Trash2 size={14} /></button>
                </li>
              );
            })}
          </ul>
          <button type="button" className="aq-som-up" onClick={() => fileRef.current?.click()} disabled={som.enviando}><Upload size={15} /> {som.enviando ? "Enviando…" : "Enviar música"}</button>
          <input ref={fileRef} type="file" accept="audio/*" multiple hidden onChange={(e) => { void som.enviar(e.target.files).finally(() => { if (fileRef.current) fileRef.current.value = ""; }); }} />
          {som.trilha.lista.length ? <p className="aq-som-tip">Marque as espadas numa música: ela entra quando o combate começar e sai quando acabar.</p> : null}
          {som.erro ? <p className="aq-som-err" role="alert">{som.erro}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
