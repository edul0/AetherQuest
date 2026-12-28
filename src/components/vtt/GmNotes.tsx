"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

/**
 * Caderno do mestre: anotacoes privadas da sessao (segredos do caso, pistas,
 * o que vem a seguir). Ficam so neste aparelho, por conta e por sala.
 */
export default function GmNotes({ storageKey, salaNome, onClose }: { storageKey: string; salaNome: string; onClose: () => void }) {
  const [text, setText] = useState("");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const loaded = useRef(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const data = JSON.parse(raw) as { text?: string; at?: string };
        setText(typeof data.text === "string" ? data.text : "");
        setSavedAt(typeof data.at === "string" ? data.at : null);
      }
    } catch {
      /* sem storage: comeca vazio */
    }
    loaded.current = true;
  }, [storageKey]);

  useEffect(() => {
    if (!loaded.current) return;
    const timer = window.setTimeout(() => {
      try {
        const at = new Date().toISOString();
        window.localStorage.setItem(storageKey, JSON.stringify({ text, at }));
        setSavedAt(at);
      } catch {
        /* storage cheio ou bloqueado: segue sem salvar */
      }
    }, 600);
    return () => window.clearTimeout(timer);
  }, [storageKey, text]);

  const palavras = text.trim() ? text.trim().split(/\s+/).length : 0;

  return (
    <div className="aq-gmnotes" role="dialog" aria-label="Caderno do mestre">
      <header>
        <div>
          <span className="aq-gmnotes-kicker">Caderno do mestre · só você vê</span>
          <strong>{salaNome}</strong>
        </div>
        <button type="button" onClick={onClose} aria-label="Fechar"><X size={15} /></button>
      </header>
      <textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={"Segredos do caso, pistas, o que vem a seguir…\n\n- O zelador mente sobre a noite do dia 12\n- A porta do porão só abre com a chave do relógio"}
        spellCheck
        autoFocus
      />
      <footer>
        <span>{palavras} {palavras === 1 ? "palavra" : "palavras"}</span>
        <span>{savedAt ? `Salvo neste aparelho às ${new Date(savedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : "Ainda não salvo"}</span>
      </footer>
    </div>
  );
}
