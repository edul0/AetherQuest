"use client";

import { useEffect, useMemo, useState } from "react";
import { Copy, X } from "lucide-react";
import { supabase } from "@/src/lib/supabase";

type Msg = { id?: number | string; content: string; author_name?: string | null; created_at?: string | null };

type Kind = "ataque" | "queda" | "teste" | "ritual" | "rolagem" | "fala";

const KIND_LABEL: Record<Kind, string> = {
  ataque: "Confronto",
  queda: "Baixa",
  teste: "Teste",
  ritual: "Ritual",
  rolagem: "Rolagem",
  fala: "Registro",
};

function classify(content: string): Kind {
  if (/caiu a 0|chegou a 0/i.test(content)) return "queda";
  if (/ atacou /i.test(content)) return "ataque";
  if (/^Teste pedido|^Teste Ordem 2/i.test(content)) return "teste";
  if (/ usou /i.test(content)) return "ritual";
  if (/^Rolou |^Iniciativa:/i.test(content)) return "rolagem";
  return "fala";
}

function hhmm(iso?: string | null) {
  if (!iso) return "--:--";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "--:--" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

/**
 * Relatorio do caso: a sessao contada como um documento datilografado, a
 * partir do chat da mesa (ataques, quedas, testes pedidos, rituais).
 */
export default function SessionReport({ salaId, salaNome, cenaNome, onClose }: { salaId: string; salaNome: string; cenaNome?: string | null; onClose: () => void }) {
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [erro, setErro] = useState("");
  const [copiado, setCopiado] = useState(false);
  const [soEventos, setSoEventos] = useState(true);

  useEffect(() => {
    let vivo = true;
    void (async () => {
      const { data, error } = await supabase
        .from("messages")
        .select("id, content, author_name, created_at")
        .eq("sala_id", salaId)
        .order("id", { ascending: false })
        .limit(300);
      if (!vivo) return;
      if (error) setErro(error.message);
      setMsgs(((data ?? []) as Msg[]).reverse());
    })();
    return () => {
      vivo = false;
    };
  }, [salaId]);

  const linhas = useMemo(() => {
    const all = (msgs ?? []).map((m) => ({ ...m, kind: classify(m.content) }));
    return soEventos ? all.filter((m) => m.kind !== "fala") : all;
  }, [msgs, soEventos]);

  const resumo = useMemo(() => {
    // um ataque que derruba conta como confronto e como baixa
    const c = { ataque: 0, queda: 0, teste: 0, ritual: 0 };
    for (const l of linhas) {
      if (/ atacou /i.test(l.content)) c.ataque += 1;
      if (/caiu a 0|chegou a 0/i.test(l.content)) c.queda += 1;
      if (l.kind === "teste") c.teste += 1;
      if (l.kind === "ritual") c.ritual += 1;
    }
    return c;
  }, [linhas]);

  const texto = useMemo(() => {
    const head = `RELATÓRIO DO CASO — ${salaNome}${cenaNome ? ` (${cenaNome})` : ""}\n${new Date().toLocaleDateString("pt-BR")}\n`;
    const corpo = linhas.map((l) => `[${hhmm(l.created_at)}] ${KIND_LABEL[l.kind].toUpperCase()} — ${l.author_name ? `${l.author_name}: ` : ""}${l.content}`).join("\n");
    return `${head}\nConfrontos ${resumo.ataque} · Baixas ${resumo.queda} · Testes ${resumo.teste} · Rituais ${resumo.ritual}\n\n${corpo}`;
  }, [cenaNome, linhas, resumo, salaNome]);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 1600);
    } catch {
      setErro("Não deu para copiar; selecione o texto à mão.");
    }
  };

  return (
    <div className="aq-report-scrim" role="dialog" aria-modal="true" aria-label="Relatório do caso" onClick={onClose}>
      <article className="aq-report" onClick={(event) => event.stopPropagation()}>
        <header className="aq-report-head">
          <span className="aq-report-stamp" aria-hidden="true">Arquivo</span>
          <p className="aq-report-doc">Relatório do caso · {new Date().toLocaleDateString("pt-BR")}</p>
          <h2>{salaNome}</h2>
          {cenaNome ? <p className="aq-report-sub">Local: {cenaNome}</p> : null}
          <button type="button" className="aq-report-close" onClick={onClose} aria-label="Fechar"><X size={16} /></button>
        </header>

        <dl className="aq-report-tally">
          <div><dt>Confrontos</dt><dd>{resumo.ataque}</dd></div>
          <div><dt>Baixas</dt><dd>{resumo.queda}</dd></div>
          <div><dt>Testes</dt><dd>{resumo.teste}</dd></div>
          <div><dt>Rituais</dt><dd>{resumo.ritual}</dd></div>
        </dl>

        <div className="aq-report-tools">
          <label>
            <input type="checkbox" checked={soEventos} onChange={(event) => setSoEventos(event.target.checked)} /> Só os acontecimentos
          </label>
          <button type="button" onClick={() => void copiar()}><Copy size={13} /> {copiado ? "Copiado" : "Copiar relatório"}</button>
        </div>

        {erro ? <p className="aq-report-erro" role="alert">{erro}</p> : null}
        {msgs === null ? <p className="aq-report-vazio">Abrindo o arquivo…</p> : null}
        {msgs !== null && linhas.length === 0 ? <p className="aq-report-vazio">Nada registrado ainda nesta sessão.</p> : null}

        <ol className="aq-report-log">
          {linhas.map((l, i) => (
            <li key={`${l.id ?? i}`} data-kind={l.kind}>
              <time>{hhmm(l.created_at)}</time>
              <span className="aq-report-kind">{KIND_LABEL[l.kind]}</span>
              <p>{l.author_name && l.kind === "fala" ? <b>{l.author_name}: </b> : null}{l.content}</p>
            </li>
          ))}
        </ol>
      </article>
    </div>
  );
}
