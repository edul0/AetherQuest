"use client";

import { useEffect, useRef, useState } from "react";
import { Dice5, MessageSquareText, Send, X } from "lucide-react";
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
  return { total, summary, natural: d20Count === 1 ? d20Roll : null };
}

export type DiceFxPayload = {
  id: string;
  author: string;
  formula: string;
  total: number;
  natural: number | null;
};

type ChatMessage = {
  id?: string | number;
  content: string;
  author_name?: string | null;
  type?: string | null;
  created_at?: string;
};

type ChatProps = {
  salaId: string;
  authorName?: string;
  onCinematicRoll?: (payload: DiceFxPayload) => void;
};

export default function Chat({ salaId, authorName, onCinematicRoll }: ChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [manualMessage, setManualMessage] = useState("");
  const [diceFormula, setDiceFormula] = useState("1d20");
  const [sending, setSending] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [unseenCount, setUnseenCount] = useState(0);
  const [dieSides, setDieSides] = useState(20);
  const [dieQty, setDieQty] = useState(1);
  const [dieMod, setDieMod] = useState(0);
  const [dieMode, setDieMode] = useState<"sum" | "max" | "min">("sum");
  const panelOpenRef = useRef(panelOpen);
  panelOpenRef.current = panelOpen;

  useEffect(() => {
    const carregarMensagens = async () => {
      const { data } = await supabase.from("messages").select("*").eq("sala_id", salaId).order("id", { ascending: false }).limit(30);
      setMessages((data ?? []) as ChatMessage[]);
    };

    carregarMensagens();

    const channel = supabase
      .channel(`chat_rpg_${salaId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `sala_id=eq.${salaId}` },
        (payload) => {
          setMessages((prev) => [payload.new as ChatMessage, ...prev].slice(0, 40));
          if (!panelOpenRef.current) setUnseenCount((count) => Math.min(count + 1, 99));
        },
      )
      .subscribe();

    return () => {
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

  const rollDice = async (dice: string) => {
    const result = rollDiceFormula(dice);
    if (!result) {
      alert("Formula inválida. Use exemplos como 1d20, 2d6+3 ou 1d8-1.");
      return;
    }

    onCinematicRoll?.({
      id: `roll-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      author: authorName?.trim() || "Aventureiro",
      formula: dice.trim(),
      total: result.total,
      natural: result.natural,
    });
    await publishMessage(`Rolou ${dice}: ${result.total} (${result.summary})`, "roll");
  };

  const rollStructured = async () => {
    const qty = Math.max(1, Math.min(20, dieQty));
    const rolls = Array.from({ length: qty }, () => Math.floor(Math.random() * dieSides) + 1);
    const base = dieMode === "max" ? Math.max(...rolls) : dieMode === "min" ? Math.min(...rolls) : rolls.reduce((a, b) => a + b, 0);
    const total = base + dieMod;
    const modLabel = dieMod ? (dieMod > 0 ? `+${dieMod}` : `${dieMod}`) : "";
    const modeLabel = dieMode === "max" ? " · maior" : dieMode === "min" ? " · menor" : "";
    const natural = dieSides === 20 ? (dieMode === "sum" && qty === 1 ? rolls[0] : base) : null;

    onCinematicRoll?.({
      id: `roll-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      author: authorName?.trim() || "Aventureiro",
      formula: `${qty}d${dieSides}${modLabel}${modeLabel}`,
      total,
      natural,
    });
    await publishMessage(`Rolou ${qty}d${dieSides}${modLabel}${modeLabel}: ${total} [${rolls.join(", ")}]`, "roll");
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
        className="fixed bottom-[92px] left-3 z-50 flex h-11 items-center gap-2 rounded-[0.85rem] border border-[var(--aq-border-strong)] bg-[rgba(5,10,16,0.88)] px-3 text-[9px] font-black uppercase tracking-[0.16em] text-[var(--aq-title)] shadow-[0_8px_30px_rgba(0,0,0,0.35)] backdrop-blur-md lg:bottom-4 lg:left-4"
      >
        <MessageSquareText size={15} />
        Chat
        {unseenCount > 0 ? (
          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--aq-accent)] px-1.5 text-[10px] font-black text-[#061522]">
            {unseenCount}
          </span>
        ) : null}
      </button>

      {panelOpen ? <button className="fixed inset-0 z-40 bg-[rgba(0,0,0,0.35)]" onClick={() => setPanelOpen(false)} aria-label="Fechar chat" /> : null}

      <div className={`${panelOpen ? "block" : "hidden"} aq-vtt-surface fixed inset-x-3 bottom-[86px] z-50 p-3 shadow-[0_16px_48px_rgba(0,0,0,0.45)] backdrop-blur-md lg:inset-x-auto lg:bottom-20 lg:left-4 lg:w-[320px]`}>
        <div className="mb-3 flex items-center justify-between gap-2 text-[var(--aq-accent)]">
          <div className="flex items-center gap-2">
            <MessageSquareText size={16} />
            <span className="aq-kicker">Canal da Mesa</span>
          </div>
          <button onClick={() => setPanelOpen(false)} className="rounded-[0.75rem] border border-[var(--aq-border)] p-2 text-[var(--aq-text-muted)]">
            <X size={15} />
          </button>
        </div>

        <div className="mb-3 aq-dice-tray">
          {/* tipos de dado */}
          <div className="aq-dice-row">
            {[4, 6, 8, 10, 12, 20, 100].map((sides) => (
              <button
                key={sides}
                onClick={() => setDieSides(sides)}
                className="aq-dice-chip"
                data-active={dieSides === sides}
              >
                d{sides}
              </button>
            ))}
          </div>

          {/* quantidade + modificador */}
          <div className="aq-dice-steppers">
            <div className="aq-dice-stepper">
              <span className="aq-dice-stepper-label">Qtd</span>
              <button onClick={() => setDieQty((q) => Math.max(1, q - 1))} aria-label="Menos dados">−</button>
              <span className="aq-dice-stepper-val">{dieQty}</span>
              <button onClick={() => setDieQty((q) => Math.min(20, q + 1))} aria-label="Mais dados">+</button>
            </div>
            <div className="aq-dice-stepper">
              <span className="aq-dice-stepper-label">Mod</span>
              <button onClick={() => setDieMod((m) => Math.max(-20, m - 1))} aria-label="Menos modificador">−</button>
              <span className="aq-dice-stepper-val">{dieMod >= 0 ? `+${dieMod}` : dieMod}</span>
              <button onClick={() => setDieMod((m) => Math.min(20, m + 1))} aria-label="Mais modificador">+</button>
            </div>
          </div>

          {/* modo: somar / maior (teste OP) / menor */}
          <div className="aq-dice-modes">
            {([
              { id: "sum", label: "Somar" },
              { id: "max", label: "Maior" },
              { id: "min", label: "Menor" },
            ] as const).map((m) => (
              <button key={m.id} onClick={() => setDieMode(m.id)} className="aq-dice-mode" data-active={dieMode === m.id}>
                {m.label}
              </button>
            ))}
          </div>

          <button onClick={rollStructured} className="aq-dice-roll" disabled={sending}>
            <Dice5 size={16} />
            Rolar {dieQty}d{dieSides}{dieMod ? (dieMod > 0 ? `+${dieMod}` : dieMod) : ""}
            {dieMode !== "sum" ? (dieMode === "max" ? " · maior" : " · menor") : ""}
          </button>

          {/* formula livre (avancado) */}
          <div className="flex gap-2">
            <input
              value={diceFormula}
              onChange={(event) => setDiceFormula(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") rollDice(diceFormula);
              }}
              placeholder="Fórmula livre: 2d6+1d8+3"
              inputMode="text"
              autoCapitalize="none"
              className="aq-input !rounded-[0.75rem] !px-3 !py-2 text-sm"
            />
            <button onClick={() => rollDice(diceFormula)} className="aq-button-secondary !px-3 !py-2" disabled={sending}>
              <Dice5 size={12} />
            </button>
          </div>
        </div>

        <div className="mb-3 flex gap-2">
          <input
            value={manualMessage}
            onChange={(event) => setManualMessage(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                sendManualMessage();
              }
            }}
            placeholder="Anotacao, narracao ou resultado manual"
            className="aq-input !rounded-[0.75rem] !px-3 !py-2 text-sm"
          />
          <button onClick={sendManualMessage} className="aq-button-primary !px-3 !py-2" disabled={sending}>
            <Send size={12} />
            Enviar
          </button>
        </div>

        <div className="aq-scrollbar max-h-48 space-y-2 overflow-y-auto pr-1 md:max-h-56">
          {messages.length === 0 ? (
            <div className="text-xs uppercase tracking-[0.22em] text-[var(--aq-text-muted)]">Sem mensagens ainda.</div>
          ) : (
            messages.map((message, index) => {
              const isRoll = message.type === "roll" || /^Rolou /.test(message.content);
              return (
                <div
                  key={`${message.id ?? "msg"}-${index}`}
                  className={`rounded-[0.75rem] border px-3 py-2 text-sm text-[var(--aq-title)] ${
                    isRoll
                      ? "border-[rgba(138,184,255,0.35)] bg-[rgba(138,184,255,0.08)]"
                      : "border-[var(--aq-border)] bg-[rgba(10,15,24,0.88)]"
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
      </div>
    </>
  );
}
