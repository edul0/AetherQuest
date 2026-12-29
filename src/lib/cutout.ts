// Remocao de fundo no aparelho (public/ia/recorte-worker.js).
export type CutoutKind = "transparente" | "liso" | "ia" | "nada";
export type Cutout = { kind: CutoutKind; blob: Blob | null };

type Reply = { id: number; kind: CutoutKind; rgba?: Uint8ClampedArray };

const MAX_SIDE = 1400;
let worker: Worker | null = null;
let nextId = 1;
const waiting = new Map<number, (reply: Reply | null) => void>();

function getWorker() {
  if (worker) return worker;
  worker = new Worker("/ia/recorte-worker.js");
  worker.onmessage = (event: MessageEvent<Reply>) => {
    waiting.get(event.data.id)?.(event.data);
    waiting.delete(event.data.id);
  };
  worker.onerror = () => {
    waiting.forEach((resolve) => resolve(null));
    waiting.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

async function decode(source: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(source);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function pixels(img: HTMLImageElement, w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("sem canvas");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}

/**
 * Tira o fundo, se houver. `ai: false` so cuida de fundo liso (rapido, sem baixar o modelo).
 * Nunca lanca erro: sem recorte seguro, blob vem null e quem chama usa a imagem original.
 */
export async function removeBackground(source: Blob | string, { ai = true }: { ai?: boolean } = {}): Promise<Cutout> {
  try {
    const blob = typeof source === "string" ? await (await fetch(source)).blob() : source;
    const img = await decode(blob);
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const rgba = pixels(img, w, h);
    const small = ai ? pixels(img, 320, 320) : null;
    const reply = await new Promise<Reply | null>((resolve) => {
      const id = nextId++;
      waiting.set(id, resolve);
      // rede lenta ou aparelho fraco: desiste e fica com a original
      window.setTimeout(() => {
        if (waiting.delete(id)) resolve(null);
      }, ai ? 90_000 : 20_000);
      getWorker().postMessage({ id, w, h, rgba, small, ai }, small ? [rgba.buffer, small.buffer] : [rgba.buffer]);
    });
    if (!reply) return { kind: "nada", blob: null };
    if (!reply.rgba) return { kind: reply.kind, blob: null };
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(reply.rgba), w, h), 0, 0);
    // webp guarda transparencia e pesa bem menos; onde nao existe, o navegador devolve png
    const out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.92));
    return { kind: reply.kind, blob: out };
  } catch (error) {
    console.warn("[cutout] imagem mantida como veio:", error);
    return { kind: "nada", blob: null };
  }
}

export const cutoutExt = (blob: Blob) => (blob.type === "image/webp" ? "webp" : "png");
