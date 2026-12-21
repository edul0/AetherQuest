"use client";

import { useState } from "react";
import { ImagePlus, X } from "lucide-react";

export type HandoutDraft = {
  titulo: string;
  tipo: string;
  content: string;
  image: File | null;
  imageBack: File | null;
  uvText: string;
  visible: boolean;
  placeOnMap: boolean;
};

const TIPOS = [
  { id: "documento", label: "Documento" },
  { id: "carta", label: "Carta" },
  { id: "foto", label: "Foto" },
  { id: "recorte", label: "Recorte de jornal" },
  { id: "mapa", label: "Mapa" },
  { id: "pista", label: "Pista" },
];

type Props = {
  saving: boolean;
  error: string;
  onCancel: () => void;
  onSave: (draft: HandoutDraft) => void;
};

/** Formulario do mestre para criar um arquivo da mesa (handout). */
export default function HandoutForm({ saving, error, onCancel, onSave }: Props) {
  const [draft, setDraft] = useState<HandoutDraft>({ titulo: "", tipo: "documento", content: "", image: null, imageBack: null, uvText: "", visible: false, placeOnMap: true });
  const [preview, setPreview] = useState<string | null>(null);
  const [previewBack, setPreviewBack] = useState<string | null>(null);

  const pickImage = (file: File | null, side: "front" | "back" = "front") => {
    setDraft((d) => (side === "front" ? { ...d, image: file } : { ...d, imageBack: file }));
    const set = side === "front" ? setPreview : setPreviewBack;
    set((old) => {
      if (old) URL.revokeObjectURL(old);
      return file ? URL.createObjectURL(file) : null;
    });
  };

  const canSave = draft.titulo.trim().length > 0 && (draft.content.trim().length > 0 || draft.image || draft.imageBack) && !saving;

  return (
    <div className="aq-handout-form-backdrop" onClick={onCancel}>
      <form
        className="aq-handout-form"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault();
          if (canSave) onSave(draft);
        }}
        aria-label="Novo arquivo da mesa"
      >
        <header>
          <h2>Novo arquivo</h2>
          <button type="button" onClick={onCancel} aria-label="Fechar"><X size={16} /></button>
        </header>

        <label>
          <span>Título</span>
          <input value={draft.titulo} onChange={(e) => setDraft((d) => ({ ...d, titulo: e.target.value.slice(0, 80) }))} placeholder="Carta encontrada no porão" autoFocus />
        </label>

        <label>
          <span>Tipo</span>
          <select value={draft.tipo} onChange={(e) => setDraft((d) => ({ ...d, tipo: e.target.value }))}>
            {TIPOS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </label>

        <label>
          <span>Texto</span>
          <textarea rows={5} value={draft.content} onChange={(e) => setDraft((d) => ({ ...d, content: e.target.value.slice(0, 6000) }))} placeholder="O que está escrito, o que os jogadores descobrem ao ler…" />
        </label>

        <div className="aq-handout-form-images">
          <label className="aq-handout-form-image">
            <span>Frente (opcional)</span>
            <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => pickImage(e.target.files?.[0] ?? null, "front")} />
            <span className="aq-handout-form-drop">
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview} alt="" />
              ) : (
                <><ImagePlus size={18} /> Imagem da frente</>
              )}
            </span>
          </label>
          <label className="aq-handout-form-image">
            <span>Verso (opcional)</span>
            <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => pickImage(e.target.files?.[0] ?? null, "back")} />
            <span className="aq-handout-form-drop">
              {previewBack ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={previewBack} alt="" />
              ) : (
                <><ImagePlus size={18} /> Imagem do verso</>
              )}
            </span>
          </label>
        </div>

        <label>
          <span>Tinta invisível (só aparece com a lanterna UV)</span>
          <textarea rows={2} value={draft.uvText} onChange={(e) => setDraft((d) => ({ ...d, uvText: e.target.value.slice(0, 600) }))} placeholder="O número do quarto escrito por baixo da foto…" />
        </label>

        <label className="aq-handout-form-check">
          <input type="checkbox" checked={draft.visible} onChange={(e) => setDraft((d) => ({ ...d, visible: e.target.checked }))} />
          <span>Mostrar já para os jogadores</span>
        </label>
        <label className="aq-handout-form-check">
          <input type="checkbox" checked={draft.placeOnMap} onChange={(e) => setDraft((d) => ({ ...d, placeOnMap: e.target.checked }))} />
          <span>Prender no mapa da cena atual</span>
        </label>

        {error ? <p className="aq-handout-form-error" role="alert">{error}</p> : null}

        <footer>
          <button type="button" onClick={onCancel}>Cancelar</button>
          <button type="submit" disabled={!canSave}>{saving ? "Salvando…" : "Criar arquivo"}</button>
        </footer>
      </form>
    </div>
  );
}
