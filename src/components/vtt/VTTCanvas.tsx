"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/src/lib/supabase";
import { FichaVTTSnapshot, Handout, MapItem, SceneViewPreferences, Token } from "@/src/lib/types";
import { useMapItemsSync } from "@/src/hooks/useMapItemsSync";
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
  salaId?: string;
  /** arquivos da mesa (o jogador so recebe os que o mestre mostrou) */
  handouts?: Handout[];
}

export type BoardHandout = { id: string; handoutId: string; x: number; y: number; titulo: string; tipo: string; visible: boolean; imageUrl: string | null };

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

  // papeis presos no mapa: pecas do mapa ligadas a um arquivo da mesa
  const [items, setItems] = useState<MapItem[]>([]);
  const { broadcastMove, persistMove } = useMapItemsSync(props.cenaId, {
    onLoad: (rows) => setItems(rows),
    onInsert: (row) => setItems((cur) => (cur.some((i) => i.id === row.id) ? cur : [...cur, row])),
    // papel recem-liberado chega como mudanca de algo que este jogador nunca viu: entra na lista
    onUpdate: (row) => setItems((cur) => (cur.some((i) => i.id === row.id) ? cur.map((i) => (i.id === row.id ? { ...i, ...row } : i)) : [...cur, row])),
    onDelete: (id) => setItems((cur) => cur.filter((i) => i.id !== id)),
    onMoveBroadcast: (move) => setItems((cur) => cur.map((i) => (i.id === move.id ? { ...i, x: move.x, y: move.y } : i))),
  });

  const boardHandouts = useMemo<BoardHandout[]>(() => {
    const byId = new Map((props.handouts ?? []).map((h) => [h.id, h]));
    return items
      .filter((item) => item.tipo === "handout" && typeof item.payload?.handout_id === "string")
      .map((item) => {
        const handout = byId.get(item.payload!.handout_id as string);
        if (!handout) return null;
        return { id: item.id, handoutId: handout.id, x: item.x, y: item.y, titulo: handout.titulo, tipo: handout.tipo, visible: Boolean(handout.visible_to_players), imageUrl: handout.image_url ?? null };
      })
      .filter((entry): entry is BoardHandout => Boolean(entry));
  }, [items, props.handouts]);

  const moveBoardHandout = useCallback(
    (id: string, point: { x: number; y: number }, done: boolean) => {
      setItems((cur) => cur.map((i) => (i.id === id ? { ...i, x: point.x, y: point.y } : i)));
      if (done) void persistMove(id, point);
      else broadcastMove(id, point);
    },
    [broadcastMove, persistMove],
  );

  // o mestre pede "por no mapa": o canvas diz onde fica o centro da vista
  const placeHandout = useCallback(
    async (handoutId: string, point: { x: number; y: number }, meta?: { titulo?: string; visible?: boolean }) => {
      const known = (props.handouts ?? []).find((h) => h.id === handoutId);
      const handout = known ?? (meta?.titulo ? { id: handoutId, titulo: meta.titulo, visible_to_players: Boolean(meta.visible) } : null);
      if (!handout || !props.salaId) return;
      const { data, error } = await supabase
        .from("map_items")
        .insert({ sala_id: props.salaId, cena_id: props.cenaId, nome: handout.titulo.slice(0, 80), tipo: "handout", x: point.x, y: point.y, visible_to_players: Boolean(handout.visible_to_players), interactive: true, payload: { handout_id: handout.id } })
        .select()
        .single();
      if (error) {
        console.error("[VTTCanvas] erro ao por arquivo no mapa:", error.message);
        return;
      }
      if (data) setItems((cur) => (cur.some((i) => i.id === data.id) ? cur : [...cur, data as MapItem]));
    },
    [props.cenaId, props.handouts, props.salaId],
  );

  // a mesa (estante de arquivos) precisa saber quais arquivos ja estao presos neste mapa
  useEffect(() => {
    const ids = Array.from(new Set(items.filter((i) => i.tipo === "handout").map((i) => String(i.payload?.handout_id ?? ""))));
    window.dispatchEvent(new CustomEvent("aq:board-handouts", { detail: { cenaId: props.cenaId, ids } }));
  }, [items, props.cenaId]);

  return (
    <PixiVTTCanvas
      {...props}
      mapaUrl={liveMapUrl}
      boardHandouts={boardHandouts}
      onMoveBoardHandout={props.canEditScene ? moveBoardHandout : undefined}
      onPlaceHandout={props.canEditScene ? placeHandout : undefined}
    />
  );
}
