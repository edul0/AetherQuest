"use client";

import { useEffect, useState } from "react";
import { Eye, Send } from "lucide-react";
import type { useSegredos } from "@/src/hooks/useSegredos";

type Pessoa = { userId: string; nome: string };
type Props = {
  api: ReturnType<typeof useSegredos>;
  userId: string;
  mestre: boolean;
  /** mestre: jogadores com personagem na cena; jogador: so o mestre */
  pessoas: Pessoa[];
};

/** Aba do chat: conversa que so duas pessoas veem. */
export default function SegredosTab({ api, userId, mestre, pessoas }: Props) {
  const [para, setPara] = useState("");
  const [texto, setTexto] = useState("");
  const [visao, setVisao] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const destino = pessoas.find((p) => p.userId === para) ?? pessoas[0] ?? null;
  const nomeDe = (id: string) => (id === userId ? "Você" : pessoas.find((p) => p.userId === id)?.nome ?? (mestre ? "Jogador" : "Mestre"));

  // aba aberta: o que chegou aqui ja foi visto (o jogador ve antes, no papel que cobre a tela)
  const { recebidosNovos, marcarLido } = api;
  useEffect(() => {
    if (mestre && recebidosNovos.length) marcarLido(recebidosNovos.map((s) => s.id));
  }, [marcarLido, mestre, recebidosNovos]);

  const enviar = async () => {
    if (!destino || !texto.trim() || enviando) return;
    setEnviando(true);
    if (await api.enviar(destino.userId, texto, mestre && visao ? "visao" : "sussurro")) setTexto("");
    setEnviando(false);
  };

  return (
    <div className="aq-seg">
      {mestre && pessoas.length > 1 ? (
        <div className="aq-seg-who" role="group" aria-label="Para quem">
          {pessoas.map((p) => (
            <button key={p.userId} type="button" className="aq-seg-chip" data-on={destino?.userId === p.userId || undefined} aria-pressed={destino?.userId === p.userId} onClick={() => setPara(p.userId)}>{p.nome}</button>
          ))}
        </div>
      ) : null}
      {destino ? (
        <>
          <textarea className="aq-seg-text" value={texto} maxLength={500} rows={3} onChange={(e) => setTexto(e.target.value)} placeholder={mestre ? `Só ${destino.nome} vai ler…` : "Só o mestre vai ler. Ex.: escondo a chave no bolso."} aria-label={`Segredo para ${destino.nome}`} />
          <div className="aq-seg-row">
            {mestre ? (
              <label className="aq-seg-vis" title="Cobre a tela de quem recebe"><input type="checkbox" checked={visao} onChange={(e) => setVisao(e.target.checked)} /><Eye size={14} /> Visão</label>
            ) : <span />}
            <button type="button" className="aq-seg-send" onClick={() => void enviar()} disabled={!texto.trim() || enviando}><Send size={13} /> {enviando ? "Enviando…" : "Sussurrar"}</button>
          </div>
        </>
      ) : (
        <p className="aq-seg-empty">{mestre ? "Nenhum personagem de jogador na cena ainda." : "O mestre ainda não abriu esta mesa."}</p>
      )}
      {api.erro ? <p className="aq-seg-err" role="alert">{api.erro}</p> : null}
      <ul className="aq-scrollbar">
        {api.segredos.map((s) => (
          <li key={s.id} data-mine={s.autor_id === userId || undefined}>
            <b>{s.autor_id === userId ? `Você para ${nomeDe(s.para_id)}` : nomeDe(s.autor_id)}{s.tipo === "visao" ? " · visão" : ""}</b>
            <p>{s.texto}</p>
            {s.autor_id === userId ? <em>{s.lido_em ? "leu" : "ainda não leu"}</em> : null}
          </li>
        ))}
        {!api.segredos.length ? <li className="aq-seg-empty">Nenhum segredo por enquanto.</li> : null}
      </ul>
    </div>
  );
}
