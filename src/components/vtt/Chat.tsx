"use client";

import { useEffect, useRef, useState } from "react";
import { Dice5, MessageSquareText, Send, X, EyeOff } from "lucide-react";
import { supabase } from "@/src/lib/supabase";

function formatTimestamp(value?: string) {
  if (!value) {
    return "Agora";
  }

  try {
    return new Date(value).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "Agora";
  }
}

export function rollDiceFormula(input: string) {
  const normalized = input.replace(/\s+/g, "").toLowerCase();
  if (!normalized) {
    return null;
  }

  const tokens = normalized.match(/[+-]?[^+-]+/g);
  if (!tokens) {
    return null;
  }

  let total = 0;
  const details: string[] = [];
  let d20Count = 0;
  let d20Roll: number | null = null;
  const dice: RolledDie[] = [];

  for (const token of tokens) {
    const sign = token.startsWith("-") ? -1 : 1;
    const raw = token.replace(/^[+-]/, "");

    if (raw.includes("d")) {
      const [countRaw, sidesRaw] = raw.split("d");
      const count = Number(countRaw || 1);
      const sides = Number(sidesRaw || 0);

      if (!count || !sides || count > 100 || sides > 1000) {
        return null;
      }

      const rolls = Array.from({ length: count }, () => Math.floor(Math.random() * sides) + 1);
      if (sides === 20) {
        d20Count += count;
        d20Roll = rolls[0];
      }
      if (sign > 0) rolls.forEach((value) => dice.push({ sides, value }));
      const subtotal = rolls.reduce((sum, value) => sum + value, 0) * sign;
      total += subtotal;
      details.push(`${sign < 0 ? "-" : "+"}${count}d${sides} [${rolls.join(", ")}]`);
      continue;
    }

    const value = Number(raw);
    if (Number.isNaN(value)) {
      return null;
    }

    total += value * sign;
    details.push(`${sign < 0 ? "-" : "+"}${value}`);
  }

  const summary = details.join(" ").replace(/^\+/, "");
  // natural so vale quando a formula tem exatamente um d20 (criticos/desastres)
  return { total, summary, natural: d20Count === 1 ? d20Roll : null, dice };
}

export type { DiceRollEvent as DiceFxPayload } from "./DiceRoll3D";
import type { DiceRollEvent, RolledDie } from "./DiceRoll3D";
import { rollOp2Test, type Die } from "@/src/lib/op2";
import { onResync } from "@/src/lib/resync";

const DIE_TYPES = [4, 6, 8, 10, 12, 20, 100] as const;

type ChatMessage = {
  id?: string | number;
  content: string;
  author_name?: string | null;
  type?: string | null;
  created_at?: string;
  /** rolagem oculta do mestre: so existe neste aparelho, nunca vai para o banco */
  secret?: boolean;
};

type ChatProps = {
  salaId: string;
  authorName?: string;
  onCinematicRoll?: (payload: DiceRollEvent) => void;
  /** mestre: rola escondido; os dados aparecem so na tela dele */
  canRollSecret?: boolean;
  onSecretRoll?: (payload: DiceRollEvent) => void;
  /** aba de segredos (mestre com um jogador) e quantos ainda nao foram vistos */
  segredos?: React.ReactNode;
  segredosNovos?: number;
};

export default function Chat({ salaId, authorName, onCinematicRoll, canRollSecret = false, onSecretRoll, segredos, segredosNovos = 0 }: ChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [manualMessage, setManualMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [chatTab, setChatTab] = useState<"mensagens" | "dados" | "segredos">("dados");
  // a barra inferior do celular abre este painel por evento
  useEffect(() => {
    const open = (event: Event) => {
      const tab = (event as CustomEvent<{ tab?: string }>).detail?.tab;
      if (tab === "segredos") {
        setChatTab("segredos");
        setPanelOpen(true);
      } else setPanelOpen((current) => !current);
    };
    // fecha quando outro painel abre (o proprio botao alterna sozinho)
    const close = (event: Event) => { if ((event as CustomEvent<{ keep?: string }>).detail?.keep !== "chat") setPanelOpen(false); };
    window.addEventListener("aq:open-chat", open);
    window.addEventListener("aq:close-panels", close);
    return () => {
      window.removeEventListener("aq:open-chat", open);
      window.removeEventListener("aq:close-panels", close);
    };
  }, []);
  const [unseenCount, setUnseenCount] = useState(0);
  // monte de dados escolhido: { lados: quantidade } — mistura livre
  const [pool, setPool] = useState<Record<number, number>>({ 20: 1 });
  const [dieMod, setDieMod] = useState(0);
  const [dieMode, setDieMode] = useState<"sum" | "max" | "min" | "op2">("sum");
  const [op2Dt, setOp2Dt] = useState(7);
  const [secretRoll, setSecretRoll] = useState(false);
  const hidden = canRollSecret && secretRoll;
  // rolagem: publica para a mesa ou, oculta, fica so aqui
  const showRoll = (payload: DiceRollEvent) => (hidden ? onSecretRoll?.(payload) : onCinematicRoll?.(payload));
  const recordRoll = async (content: string) => {
    if (hidden) {
      setMessages((prev) => [{ id: `secret-${Date.now()}`, content, author_name: "Mestre · oculta", type: "roll", created_at: new Date().toISOString(), secret: true }, ...prev].slice(0, 40));
      return;
    }
    await publishMessage(content, "roll");
  };
  const panelOpenRef = useRef(panelOpen);
  panelOpenRef.current = panelOpen;

  useEffect(() => {
    let alive = true;
    setMessages([]);
    const carregarMensagens = async () => {
      const { data, error } = await supabase.from("messages").select("*").eq("sala_id", salaId).order("created_at", { ascending: false }).limit(30);
      if (!alive || error) return;
      const doBanco = (data ?? []) as ChatMessage[];
      // junta em vez de trocar: uma mensagem que chegou durante a leitura (ou uma
      // rolagem oculta, que so existe neste aparelho) nao pode sumir da lista
      setMessages((prev) => {
        const ids = new Set(doBanco.map((m) => m.id));
        return [...prev.filter((m) => !ids.has(m.id)), ...doBanco]
          .sort((a, b) => Date.parse(b.created_at ?? "") - Date.parse(a.created_at ?? "") || 0)
          .slice(0, 40);
      });
    };

    carregarMensagens();
    const offResync = onResync(() => void carregarMensagens());

    const channel = supabase
      .channel(`chat_rpg_${salaId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `sala_id=eq.${salaId}` },
        (payload) => {
          const nova = payload.new as ChatMessage;
          setMessages((prev) => (prev.some((m) => m.id === nova.id) ? prev : [nova, ...prev].slice(0, 40)));
          // a mesa mostra a fala num balao sobre o token de quem escreveu
          window.dispatchEvent(new CustomEvent("aq:chat-insert", { detail: payload.new }));
          if (!panelOpenRef.current) setUnseenCount((count) => Math.min(count + 1, 99));
        },
      )
      .subscribe();

    return () => {
      alive = false;
      offResync();
      supabase.removeChannel(channel);
    };
  }, [salaId]);

  useEffect(() => {
    if (panelOpen) setUnseenCount(0);
  }, [panelOpen]);

  const publishMessage = async (content: string, type: "chat" | "roll" = "chat") => {
    const value = content.trim();
    if (!value) {
      return;
    }

    setSending(true);
    const { data } = await supabase.auth.getUser();
    const user = data?.user;
    const fallbackName = user?.user_metadata?.name || user?.email?.split("@")[0] || "Aventureiro";
    const payload: Record<string, unknown> = {
      content: value,
      sala_id: salaId,
      type,
      author_name: authorName?.trim() || fallbackName,
    };
    if (user?.id) payload.user_id = user.id;

    const { error } = await supabase.from("messages").insert([payload]);
    if (error) {
      // bancos antigos sem as colunas extras ainda aceitam o formato simples
      await supabase.from("messages").insert([{ content: value, sala_id: salaId }]);
    }
    setSending(false);
  };



  const poolEntries = DIE_TYPES.filter((sides) => (pool[sides] ?? 0) > 0).map((sides) => ({ sides, qty: pool[sides] }));
  const poolCount = poolEntries.reduce((sum, entry) => sum + entry.qty, 0);
  const modLabel = dieMod ? (dieMod > 0 ? `+${dieMod}` : `${dieMod}`) : "";
  const modeLabel = dieMode === "max" ? " · maior" : dieMode === "min" ? " · menor" : dieMode === "op2" ? ` · Ordem 2 DT ${op2Dt}` : "";
  // Ordem 2: so d4 a d12, no maximo 4 dados (os 3 maiores somam)
  const op2Invalid = dieMode === "op2" && (poolCount > 4 || poolEntries.some((entry) => ![4, 6, 8, 10, 12].includes(entry.sides)));
  const poolFormula = poolEntries.map((entry) => `${entry.qty}d${entry.sides}`).join("+") + modLabel;

  const addDie = (sides: number) => setPool((current) => ({ ...current, [sides]: Math.min(12, (current[sides] ?? 0) + 1) }));
  const removeDie = (sides: number) =>
    setPool((current) => {
      const next = { ...current, [sides]: Math.max(0, (current[sides] ?? 0) - 1) };
      if (!next[sides]) delete next[sides];
      return next;
    });

  const rollOp2Pool = async () => {
    const result = rollOp2Test({ dice: poolEntries.flatMap((entry) => Array.from({ length: entry.qty }, () => ({ sides: entry.sides as Die, source: `d${entry.sides}` }))), dt: op2Dt });
    const counted = result.dice.filter((d) => d.counted).map((d) => d.value);
    const verdict = result.fumble ? "fumble" : result.crit ? "crit" : result.success ? "success" : "fail";
    setPanelOpen(false);
    showRoll({
      id: `roll-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      author: authorName?.trim() || "Aventureiro",
      formula: `${poolFormula.replace(modLabel, "")} · DT ${op2Dt}`,
      total: result.total,
      natural: null,
      dice: result.dice.map((d) => ({ sides: d.sides, value: d.value })),
      pick: "sum",
      note: `${counted.join(" + ")} = ${result.total} contra DT ${op2Dt}`,
      verdict,
    });
    const verdictText = { fumble: "FALHA CRÍTICA", crit: "SUCESSO CRÍTICO", success: "sucesso", fail: "falha" }[verdict];
    const diceText = result.dice.map((d) => `d${d.sides}:${d.value}${d.counted ? "" : "×"}`).join(" ");
    const effect = result.fumbleEffect ? ` · d8 ${result.fumbleEffect.roll}: ${result.fumbleEffect.nome}` : "";
    await recordRoll(`Teste Ordem 2 (DT ${op2Dt}): ${result.total} — ${verdictText} [${diceText}]${effect}`);
  };

  const rollStructured = async () => {
    if (!poolCount) return;
    if (dieMode === "op2") {
      if (!op2Invalid) await rollOp2Pool();
      return;
    }
    const dice: RolledDie[] = poolEntries.flatMap((entry) =>
      Array.from({ length: entry.qty }, () => ({ sides: entry.sides, value: Math.floor(Math.random() * entry.sides) + 1 })),
    );
    const values = dice.map((die) => die.value);
    const base = dieMode === "max" ? Math.max(...values) : dieMode === "min" ? Math.min(...values) : values.reduce((a, b) => a + b, 0);
    const total = base + dieMod;
    const chosen = dieMode === "max" ? dice[values.indexOf(base)] : dieMode === "min" ? dice[values.indexOf(base)] : dice.length === 1 ? dice[0] : null;
    const natural = chosen?.sides === 20 ? chosen.value : null;

    setPanelOpen(false); // abre o palco para os dados
    showRoll({
      id: `roll-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      author: authorName?.trim() || "Aventureiro",
      formula: `${poolFormula}${modeLabel}`,
      total,
      natural,
      dice,
      pick: dieMode as "sum" | "max" | "min",
    });
    const detail = poolEntries
      .map((entry) => `${entry.qty}d${entry.sides} [${dice.filter((die) => die.sides === entry.sides).map((die) => die.value).join(", ")}]`)
      .join(" + ");
    await recordRoll(`Rolou ${poolFormula}${modeLabel}: ${total} (${detail}${modLabel ? ` ${modLabel}` : ""})`);
  };

  const sendManualMessage = async () => {
    if (!manualMessage.trim()) {
      return;
    }

    await publishMessage(manualMessage);
    setManualMessage("");
  };

  return (
    <>
      <button
        onClick={() => setPanelOpen(true)}
        className="aq-hud-fade aq-chat-toggle fixed bottom-[92px] left-3 z-50 flex h-11 items-center gap-2 rounded-[0.85rem] border border-[var(--aq-border-strong)] bg-[rgba(11,7,12,0.88)] px-3 text-[9px] font-black uppercase tracking-[0.16em] text-[var(--aq-title)] shadow-[0_8px_30px_rgba(0,0,0,0.35)] backdrop-blur-md lg:bottom-4 lg:left-4"
      >
        <MessageSquareText size={15} />
        Chat
        {unseenCount > 0 ? (
          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--aq-accent)] px-1.5 text-[10px] font-black text-[#150d17]">
            {unseenCount}
          </span>
        ) : null}
      </button>

      {panelOpen ? <button className="fixed inset-0 z-40 bg-[rgba(0,0,0,0.35)]" onClick={() => setPanelOpen(false)} aria-label="Fechar chat" /> : null}

      <div className={`${panelOpen ? "block" : "hidden"} aq-vtt-surface aq-chat-panel fixed inset-x-3 bottom-[86px] z-50 p-3 shadow-[0_16px_48px_rgba(0,0,0,0.45)] backdrop-blur-md lg:inset-x-auto lg:bottom-20 lg:left-4 lg:w-[320px]`}>
        <div className="mb-3 flex items-center justify-between gap-2 text-[var(--aq-accent)]">
          <div className="flex items-center gap-2">
            <MessageSquareText size={16} />
            <span className="aq-kicker">Canal da Mesa</span>
          </div>
          <div className="aq-chat-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={chatTab === "mensagens"} data-active={chatTab === "mensagens"} onClick={() => setChatTab("mensagens")}>Mensagens</button>
            <button type="button" role="tab" aria-selected={chatTab === "dados"} data-active={chatTab === "dados"} onClick={() => setChatTab("dados")}>Dados</button>
            {segredos ? <button type="button" role="tab" aria-selected={chatTab === "segredos"} data-active={chatTab === "segredos"} onClick={() => setChatTab("segredos")}>Segredos{segredosNovos ? <b className="aq-seg-badge">{segredosNovos}</b> : null}</button> : null}
          </div>
          <button onClick={() => setPanelOpen(false)} className="rounded-[0.75rem] border border-[var(--aq-border)] p-2 text-[var(--aq-text-muted)]">
            <X size={15} />
          </button>
        </div>

        {chatTab === "dados" ? (
        <div className="mb-3 aq-dice-tray">
          {/* toque para adicionar ao monte (mistura livre de dados) */}
          <div className="aq-dice-row">
            {DIE_TYPES.map((sides) => (
              <button key={sides} onClick={() => addDie(sides)} className="aq-dice-chip" data-active={(pool[sides] ?? 0) > 0} aria-label={`Adicionar d${sides}`}>
                d{sides}
                {(pool[sides] ?? 0) > 0 ? <span className="aq-dice-chip-count">{pool[sides]}</span> : null}
              </button>
            ))}
          </div>

          {/* monte escolhido: toque no chip para tirar um dado */}
          <div className="aq-dice-pool">
            {poolEntries.length ? (
              poolEntries.map((entry) => (
                <button key={entry.sides} onClick={() => removeDie(entry.sides)} className="aq-dice-pool-chip" aria-label={`Tirar um d${entry.sides}`}>
                  {entry.qty}d{entry.sides}
                  <span aria-hidden="true">−</span>
                </button>
              ))
            ) : (
              <span className="aq-dice-pool-empty">Toque nos dados acima para montar a rolagem</span>
            )}
            {poolEntries.length ? (
              <button onClick={() => setPool({})} className="aq-dice-pool-clear">Limpar</button>
            ) : null}
          </div>

          <div className="aq-dice-steppers">
            {dieMode === "op2" ? (
              <div className="aq-dice-stepper">
                <span className="aq-dice-stepper-label">DT</span>
                <button onClick={() => setOp2Dt((v) => Math.max(1, v - 1))} aria-label="Diminuir DT">−</button>
                <span className="aq-dice-stepper-val">{op2Dt}</span>
                <button onClick={() => setOp2Dt((v) => Math.min(40, v + 1))} aria-label="Aumentar DT">+</button>
              </div>
            ) : (
              <div className="aq-dice-stepper">
                <span className="aq-dice-stepper-label">Mod</span>
                <button onClick={() => setDieMod((m) => Math.max(-20, m - 1))} aria-label="Menos modificador">−</button>
                <span className="aq-dice-stepper-val">{dieMod >= 0 ? `+${dieMod}` : dieMod}</span>
                <button onClick={() => setDieMod((m) => Math.min(20, m + 1))} aria-label="Mais modificador">+</button>
              </div>
            )}
          </div>
          {dieMode === "op2" ? (
            <p className="aq-dice-hint" data-warn={op2Invalid}>
              {op2Invalid ? "Ordem 2 usa só d4 a d12, no máximo 4 dados." : "Atributo + perícia (até 4 dados). Somam os 3 maiores contra a DT; dois dados iguais de 6+ é crítico."}
            </p>
          ) : null}

          {/* modo: somar / maior (teste OP) / menor */}
          <div className="aq-dice-modes">
            {([
              { id: "sum", label: "Somar" },
              { id: "max", label: "Maior" },
              { id: "min", label: "Menor" },
              { id: "op2", label: "Ordem 2" },
            ] as const).map((m) => (
              <button
                key={m.id}
                onClick={() => {
                  setDieMode(m.id);
                  // Ordem 2 so usa d4 a d12: tira d20/d100 do monte ao trocar
                  if (m.id === "op2") {
                    setPool((current) => Object.fromEntries(Object.entries(current).filter(([sides]) => [4, 6, 8, 10, 12].includes(Number(sides)))));
                  }
                }}
                className="aq-dice-mode"
                data-active={dieMode === m.id}
              >
                {m.label}
              </button>
            ))}
          </div>

          {canRollSecret ? (
            <label className="aq-dice-secret" title="Só você vê os dados e o resultado">
              <input type="checkbox" checked={secretRoll} onChange={(event) => setSecretRoll(event.target.checked)} />
              <EyeOff size={14} /> Rolagem oculta
            </label>
          ) : null}
          <button onClick={rollStructured} className="aq-dice-roll" data-secret={hidden || undefined} disabled={sending || !poolCount || op2Invalid}>
            {hidden ? <EyeOff size={16} /> : <Dice5 size={16} />}
            {poolCount ? `${hidden ? "Rolar oculto" : "Rolar"} ${poolFormula}${modeLabel}` : "Escolha os dados"}
          </button>

        </div>
        ) : null}

        {chatTab === "segredos" && panelOpen ? segredos : null}

        {chatTab === "mensagens" ? (
        <>
        <div className="mb-3 flex gap-2">
          <input
            value={manualMessage}
            onChange={(event) => setManualMessage(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                sendManualMessage();
              }
            }}
            placeholder="Escreva uma mensagem"
            className="aq-input !rounded-[0.75rem] !px-3 !py-2 text-sm"
          />
          <button onClick={sendManualMessage} className="aq-button-primary !px-3 !py-2" disabled={sending}>
            <Send size={12} />
            Enviar
          </button>
        </div>

        <div className="aq-scrollbar aq-chat-log space-y-2 overflow-y-auto pr-1">
          {messages.length === 0 ? (
            <div className="text-xs uppercase tracking-[0.22em] text-[var(--aq-text-muted)]">Sem mensagens ainda.</div>
          ) : (
            messages.map((message, index) => {
              const isRoll = message.type === "roll" || /^Rolou /.test(message.content);
              return (
                <div
                  key={`${message.id ?? "msg"}-${index}`}
                  data-roll={isRoll}
                  data-secret={message.secret || undefined}
                  className={`aq-chat-msg rounded-[0.75rem] border px-3 py-2 text-sm text-[var(--aq-title)] ${
                    isRoll
                      ? "border-[rgba(224,177,90,0.35)] bg-[rgba(224,177,90,0.08)]"
                      : "border-[var(--aq-border)] bg-[rgba(17,12,19,0.88)]"
                  }`}
                >
                  {message.author_name ? (
                    <div className={`mb-1 flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.16em] ${isRoll ? "text-[var(--aq-accent)]" : "text-[var(--aq-text-muted)]"}`}>
                      {isRoll ? <Dice5 size={11} /> : null}
                      {message.author_name}
                    </div>
                  ) : null}
                  <div className="whitespace-pre-wrap leading-relaxed">{message.content}</div>
                  <div className="mt-2 text-[10px] uppercase tracking-[0.2em] text-[var(--aq-text-muted)]">{formatTimestamp(message.created_at)}</div>
                </div>
              );
            })
          )}
        </div>
        </>
        ) : null}
      </div>
    </>
  );
}
