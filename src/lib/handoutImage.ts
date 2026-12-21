"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/src/lib/supabase";

/** Prefixo das imagens de arquivo guardadas no bucket privado "arquivos". */
export const HANDOUT_IMAGE_PREFIX = "arquivos:";

const cache = new Map<string, { url: string; until: number }>();

/**
 * Resolve a imagem de um arquivo da mesa. Caminhos do bucket privado viram um
 * link assinado de 1 hora (o Storage so entrega a quem pode ver o arquivo);
 * URLs antigas (bucket publico) passam direto.
 */
export async function resolveHandoutImage(value: string | null | undefined): Promise<string | null> {
  if (!value) return null;
  if (!value.startsWith(HANDOUT_IMAGE_PREFIX)) return value;
  const path = value.slice(HANDOUT_IMAGE_PREFIX.length);
  const hit = cache.get(path);
  if (hit && hit.until > Date.now()) return hit.url;
  const { data, error } = await supabase.storage.from("arquivos").createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) return null;
  cache.set(path, { url: data.signedUrl, until: Date.now() + 50 * 60 * 1000 });
  return data.signedUrl;
}

export function useHandoutImage(value: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(value && !value.startsWith(HANDOUT_IMAGE_PREFIX) ? value : null);
  useEffect(() => {
    let alive = true;
    void resolveHandoutImage(value).then((resolved) => {
      if (alive) setUrl(resolved);
    });
    return () => {
      alive = false;
    };
  }, [value]);
  return url;
}
