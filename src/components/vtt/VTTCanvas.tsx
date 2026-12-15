"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/src/lib/supabase";
import { FichaVTTSnapshot, SceneViewPreferences, Token } from "@/src/lib/types";
import PixiVTTCanvas from "./PixiVTTCanvas";

interface VTTCanvasProps {
  cenaId: string;
  mapaUrl?: string;
  selectedTokenId: string | null;
  onSelectToken: (token: Token | null) => void;
  onInspectHandout?: (handoutId: string) => void;
  onFichasMapChange?: (map: Record<string, FichaVTTSnapshot>) => void;
  onTokensChange?: (tokens: Token[]) => void;
  scenePreferences: SceneViewPreferences;
  canEditScene?: boolean;
  canOpenFicha?: (fichaId: string) => boolean;
}

export default function VTTCanvas(props: VTTCanvasProps) {
  const [liveMapUrl, setLiveMapUrl] = useState<string | undefined>(props.mapaUrl);

  useEffect(() => {
    setLiveMapUrl(props.mapaUrl);
  }, [props.mapaUrl]);

  useEffect(() => {
    let active = true;

    const loadSceneMap = async () => {
      const { data, error } = await supabase.from("cenas").select("mapa_url").eq("id", props.cenaId).maybeSingle();
      if (!active) return;
      if (error) {
        console.error("[VTTCanvas] erro ao sincronizar mapa da cena:", error.message);
        return;
      }
      setLiveMapUrl(data?.mapa_url ?? undefined);
    };

    const handleLocalMapUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{ cenaId: string; url: string | null }>).detail;
      if (!detail || detail.cenaId !== props.cenaId) return;
      setLiveMapUrl(detail.url ?? undefined);
    };

    void loadSceneMap();
    // fallback raro: o canal realtime abaixo ja cobre as trocas de mapa
    const syncTimer = window.setInterval(() => void loadSceneMap(), 10000);
    window.addEventListener("aq-scene-map-url", handleLocalMapUpdate as EventListener);

    const channel = supabase
      .channel(`vtt_scene_map_${props.cenaId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "cenas",
          filter: `id=eq.${props.cenaId}`,
        },
        (payload) => {
          if (payload.eventType === "DELETE") {
            setLiveMapUrl(undefined);
            return;
          }
          const nextUrl = typeof payload.new?.mapa_url === "string" ? payload.new.mapa_url : undefined;
          setLiveMapUrl(nextUrl);
        },
      )
      .subscribe();

    return () => {
      active = false;
      window.clearInterval(syncTimer);
      window.removeEventListener("aq-scene-map-url", handleLocalMapUpdate as EventListener);
      supabase.removeChannel(channel);
    };
  }, [props.cenaId]);

  return <PixiVTTCanvas {...props} mapaUrl={liveMapUrl} />;
}
