"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus, RotateCcw, X } from "lucide-react";
import { supabase, withFreshSession } from "@/src/lib/supabase";
import { FichaVTTSnapshot, SceneViewPreferences, Token } from "@/src/lib/types";
import { useTokenFichaSync } from "@/src/lib/hooks/useTokenFichaSync";

type Point = { x: number; y: number };
type Camera = { x: number; y: number; zoom: number };
type PixiModule = typeof import("pixi.js");
type TokenVisualMode = "portrait" | "top" | "standee";
type DragState =
  | { type: "token"; tokenId: string; startPointer: Point; startToken: Point; moved: boolean; lastPoint?: Point }
  | { type: "camera"; startPointer: Point; startCamera: Camera }
  | { type: "map"; startPointer: Point; startOffset: Point }
  | { type: "pinch"; distance: number; center: Point; camera: Camera }
  | { type: "measure"; startWorld: Point; endWorld: Point }
  | { type: "fog"; painting: boolean }
  | null;

// Fog cell key = "gx,gy" in grid units
type FogMap = Set<string>;

interface VTTCanvasProps {
  cenaId: string;
  mapaUrl?: string;
  selectedTokenId: string | null;
  onSelectToken: (token: Token | null) => void;
  onFichasMapChange?: (map: Record<string, FichaVTTSnapshot>) => void;
  onTokensChange?: (tokens: Token[]) => void;
  scenePreferences: SceneViewPreferences;
  canEditScene?: boolean;
}

const DEFAULT_CAMERA: Camera = { x: 0, y: 0, zoom: 1 };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const center = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const METERS_PER_CELL = 1.5; // each grid cell = 1.5m by default
const CONDITION_HEX: Record<string, number> = {
  dead: 0xef4444, morto: 0xef4444,
  unconscious: 0x6b7280, inconsciente: 0x6b7280,
  poisoned: 0x22c55e, envenenado: 0x22c55e,
  burning: 0xf97316, queimando: 0xf97316,
  stunned: 0xf59e0b, atordoado: 0xf59e0b,
  prone: 0xa78bfa, caido: 0xa78bfa,
  blinded: 0x374151, cego: 0x374151,
  concentration: 0x4ad9d9,
};

function resolveTokenSize(token: Token, viewportWidth: number) {
  const base = viewportWidth < 768 ? 96 : 82;
  const multiplier = Number(token.size ?? 1);
  return clamp(base * (Number.isFinite(multiplier) ? multiplier : 1), 64, viewportWidth < 768 ? 164 : 150);
}

function tokenConditions(token: Token) {
  return Array.isArray(token.conditions) ? token.conditions : [];
}

function tokenVisualMode(token: Token, ficha?: FichaVTTSnapshot | null): TokenVisualMode {
  const mode = tokenConditions(token).find((condition) => condition.startsWith("visual:"))?.replace("visual:", "");
  if (mode === "top" || mode === "standee" || mode === "portrait") return mode;
  if (ficha?.dados?.token_images?.side) return "standee";
  if (ficha?.dados?.token_images?.top) return "top";
  return "portrait";
}

function shouldCutoutWhite(token: Token, ficha?: FichaVTTSnapshot | null) {
  return tokenConditions(token).includes("cutout:white") || tokenVisualMode(token, ficha) === "standee";
}

function tokenVisual(token: Token, ficha?: FichaVTTSnapshot | null) {
  const images = ficha?.dados?.token_images;
  const mode = tokenVisualMode(token, ficha);
  if (mode === "standee") return images?.side || images?.portrait || images?.top || token.avatar_url || ficha?.avatar_url || ficha?.dados?.avatar_url || "";
  if (mode === "top") return images?.top || images?.portrait || token.avatar_url || ficha?.avatar_url || ficha?.dados?.avatar_url || "";
  return token.avatar_url || images?.portrait || ficha?.avatar_url || ficha?.dados?.avatar_url || images?.top || images?.side || "";
}

function tokenName(token: Token, ficha?: FichaVTTSnapshot | null) {
  return ficha?.nome_personagem || token.nome || "Entidade";
}

function initials(token: Token, ficha?: FichaVTTSnapshot | null) {
  return tokenName(token, ficha).slice(0, 2).toUpperCase();
}

function snapPoint(point: Point, prefs: SceneViewPreferences) {
  if (!prefs.snapToGrid) return point;
  const grid = prefs.gridSize || 50;
  return { x: Math.round(point.x / grid) * grid, y: Math.round(point.y / grid) * grid };
}

function idlePhase(id: string) {
  let acc = 0;
  for (let i = 0; i < id.length; i += 1) acc = (acc + id.charCodeAt(i) * 31) % 6283;
  return acc / 1000;
}

type CombatFloater = {
  key: string;
  tokenId: string;
  text: string;
  tone: "damage" | "miss" | "heal";
};

type MapPing = {
  id: string;
  x: number;
  y: number;
  author?: string;
};

export default function PixiVTTCanvas({
  cenaId,
  mapaUrl,
  selectedTokenId,
  onSelectToken,
  onFichasMapChange,
  onTokensChange,
  scenePreferences,
  canEditScene = false,
}: VTTCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const pixiRef = useRef<PixiModule | null>(null);
  const appRef = useRef<any>(null);
  const worldRef = useRef<any>(null);
  const gridRef = useRef<any>(null);
  const tokenLayerRef = useRef<any>(null);
  const fogLayerRef = useRef<any>(null);
  const measureLayerRef = useRef<any>(null);
  const textureCacheRef = useRef(new Map<string, any>());
  const pointersRef = useRef(new Map<number, Point>());
  const dragRef = useRef<DragState>(null);
  const latestTokensRef = useRef<Token[]>([]);
  const overlayDivRefs = useRef(new Map<string, HTMLDivElement>());
  const overlayMetaRef = useRef(new Map<string, { width: number; height: number; yAnchor: number }>());
  const pixiWrapperRefs = useRef(new Map<string, any>());
  const cameraRafRef = useRef<number | null>(null);
  const pendingCameraRef = useRef<Camera | null>(null);
  const mapRafRef = useRef<number | null>(null);
  const pendingMapOffsetRef = useRef<Point | null>(null);
  const sizeInflightRef = useRef(new Set<string>());
  const cutoutInflightRef = useRef(new Set<string>());
  const fogPersistTimerRef = useRef<number | null>(null);
  const fogPersistUnavailableRef = useRef(false);
  const lastTapRef = useRef<{ t: number; x: number; y: number } | null>(null);

  const [tokens, setTokens] = useState<Token[]>([]);
  const [camera, setCamera] = useState<Camera>(DEFAULT_CAMERA);
  const [fogMap, setFogMap] = useState<FogMap>(new Set<string>());
  const [measureLine, setMeasureLine] = useState<{ start: Point; end: Point } | null>(null);
  const fogMapRef = useRef<FogMap>(new Set<string>());
  const [size, setSize] = useState({ width: 1, height: 1 });
  const [mapSize, setMapSize] = useState<{ width: number; height: number } | null>(null);
  const [canvasError, setCanvasError] = useState("");
  const [cutoutImages, setCutoutImages] = useState<Record<string, string>>({});
  const [imageSizes, setImageSizes] = useState<Record<string, { width: number; height: number }>>({});
  const [combatFloaters, setCombatFloaters] = useState<CombatFloater[]>([]);
  const [mapPings, setMapPings] = useState<MapPing[]>([]);

  const fichaIds = useMemo(() => tokens.map((token) => token.ficha_id).filter((id): id is string => Boolean(id)), [tokens]);
  const fichasMap = useTokenFichaSync(fichaIds);
  const screenToWorld = useCallback((point: Point, cam = camera) => ({ x: cam.x + point.x / cam.zoom, y: cam.y + point.y / cam.zoom }), [camera]);

  const mapFrame = useMemo(() => {
    if (!mapaUrl || !mapSize) return null;
    const fitScale = Math.max(size.width / mapSize.width, size.height / mapSize.height);
    const scale = fitScale * scenePreferences.mapScale;
    const width = mapSize.width * scale;
    const height = mapSize.height * scale;
    return {
      x: (size.width - width) / 2 + scenePreferences.mapOffsetX,
      y: (size.height - height) / 2 + scenePreferences.mapOffsetY,
      width,
      height,
    };
  }, [mapSize, mapaUrl, scenePreferences.mapOffsetX, scenePreferences.mapOffsetY, scenePreferences.mapScale, size.height, size.width]);

  const domMapStyle = useMemo<React.CSSProperties | undefined>(() => {
    if (!mapFrame) return undefined;
    return {
      position: "absolute",
      left: 0,
      top: 0,
      width: mapFrame.width * camera.zoom,
      height: mapFrame.height * camera.zoom,
      transform: `translate3d(${(mapFrame.x - camera.x) * camera.zoom}px, ${(mapFrame.y - camera.y) * camera.zoom}px, 0)`,
      transformOrigin: "0 0",
      zIndex: 1,
    };
  }, [camera.x, camera.y, camera.zoom, mapFrame]);

  const tokenImageOverlays = useMemo(() => {
    return tokens
      .map((token) => {
        const ficha = token.ficha_id ? fichasMap[token.ficha_id] : null;
        const url = tokenVisual(token, ficha);
        if (!url) return null;
        const tokenPx = resolveTokenSize(token, size.width);
        const natural = imageSizes[url];
        const aspect = natural?.height ? natural.width / natural.height : 0.72;
        const requestedMode = tokenVisualMode(token, ficha);
        const mode = requestedMode === "portrait" && natural && aspect < 0.82 ? "standee" : requestedMode;
        const cutout = shouldCutoutWhite(token, ficha) || mode === "standee";
        const base = tokenPx * camera.zoom;
        const width =
          mode === "standee"
            ? clamp(base * 1.45 * aspect, base * 0.46, base * 1.25)
            : mode === "top"
              ? base * 0.92
              : base * 0.82;
        const height = mode === "standee" ? base * 1.45 : mode === "top" ? base * 0.92 : base * 0.82;
        const yAnchor = mode === "standee" ? 0.94 : 0.5;
        const processedCutout = cutoutImages[url];
        const useBlendFallback = cutout && (!processedCutout || processedCutout === url);
        const phase = idlePhase(token.id);
        return {
          id: token.id,
          url: cutout ? processedCutout ?? url : url,
          rawUrl: url,
          label: tokenName(token, ficha),
          mode,
          cutout,
          width,
          height,
          yAnchor,
          wrapperStyle: {
            position: "absolute",
            left: 0,
            top: 0,
            width,
            height,
            transform: `translate3d(${(token.x - camera.x) * camera.zoom - width / 2}px, ${(token.y - camera.y) * camera.zoom - height * yAnchor}px, 0)`,
            zIndex: 4 + (token.z_index ?? 0),
          } satisfies React.CSSProperties,
          imgStyle: {
            border: mode === "standee" ? "none" : "1px solid rgba(165, 243, 252, 0.35)",
            borderRadius: mode === "portrait" ? "9999px" : mode === "top" ? "30%" : "0px",
            objectFit: mode === "portrait" ? "cover" : "contain",
            objectPosition: mode === "standee" ? "center bottom" : "center center",
            backgroundColor: "transparent",
            filter: useBlendFallback ? "contrast(1.08) saturate(1.12)" : "none",
            mixBlendMode: useBlendFallback ? "multiply" : "normal",
            animationDelay: `${-((phase * 1000) % 3600).toFixed(0)}ms`,
            animationDuration: `${(3400 + ((phase * 700) % 1700)).toFixed(0)}ms`,
          } satisfies React.CSSProperties,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
  }, [camera.x, camera.y, camera.zoom, cutoutImages, fichasMap, imageSizes, size.width, tokens]);

  useEffect(() => {
    const map = overlayMetaRef.current;
    map.clear();
    tokenImageOverlays.forEach((overlay) => map.set(overlay.id, { width: overlay.width, height: overlay.height, yAnchor: overlay.yAnchor }));
  }, [tokenImageOverlays]);

  useEffect(() => {
    const urls = tokens
      .map((token) => {
        const ficha = token.ficha_id ? fichasMap[token.ficha_id] : null;
        return tokenVisual(token, ficha);
      })
      .filter(Boolean);

    Array.from(new Set(urls)).forEach((url) => {
      if (imageSizes[url] || sizeInflightRef.current.has(url)) return;
      sizeInflightRef.current.add(url);
      const img = new Image();
      img.onload = () => {
        sizeInflightRef.current.delete(url);
        setImageSizes((current) => ({
          ...current,
          [url]: { width: img.naturalWidth || img.width || 1, height: img.naturalHeight || img.height || 1 },
        }));
      };
      img.onerror = () => sizeInflightRef.current.delete(url);
      img.src = url;
    });
  }, [fichasMap, imageSizes, tokens]);

  useEffect(() => {
    const targets = tokens
      .map((token) => {
        const ficha = token.ficha_id ? fichasMap[token.ficha_id] : null;
        const url = tokenVisual(token, ficha);
        return url && !cutoutImages[url] ? url : "";
      })
      .filter(Boolean);

    Array.from(new Set(targets)).forEach((url) => {
      if (cutoutInflightRef.current.has(url)) return;
      cutoutInflightRef.current.add(url);
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = img.naturalWidth || img.width;
          canvas.height = img.naturalHeight || img.height;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (!ctx) return;
          ctx.drawImage(img, 0, 0);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const data = imageData.data;
          const sample = (x: number, y: number) => {
            const index = (Math.max(0, Math.min(canvas.height - 1, y)) * canvas.width + Math.max(0, Math.min(canvas.width - 1, x))) * 4;
            return [data[index], data[index + 1], data[index + 2]] as const;
          };
          const corners = [
            sample(0, 0),
            sample(canvas.width - 1, 0),
            sample(0, canvas.height - 1),
            sample(canvas.width - 1, canvas.height - 1),
          ];
          const bg = corners.reduce(
            (acc, color) => [acc[0] + color[0] / corners.length, acc[1] + color[1] / corners.length, acc[2] + color[2] / corners.length],
            [0, 0, 0],
          );
          for (let index = 0; index < data.length; index += 4) {
            const r = data[index];
            const g = data[index + 1];
            const b = data[index + 2];
            const max = Math.max(r, g, b);
            const min = Math.min(r, g, b);
            const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            const lowSaturation = max - min < 42;
            const distanceFromBg = Math.hypot(r - bg[0], g - bg[1], b - bg[2]);
            const sameFlatBackground = lowSaturation && distanceFromBg < 46 && luminance > 178;
            if ((lowSaturation && luminance > 224) || sameFlatBackground) data[index + 3] = 0;
            else if (lowSaturation && luminance > 195) data[index + 3] = Math.min(data[index + 3], 52);
          }
          ctx.putImageData(imageData, 0, 0);
          setCutoutImages((current) => ({ ...current, [url]: canvas.toDataURL("image/png") }));
        } catch {
          setCutoutImages((current) => ({ ...current, [url]: url }));
        } finally {
          cutoutInflightRef.current.delete(url);
        }
      };
      img.onerror = () => {
        cutoutInflightRef.current.delete(url);
        setCutoutImages((current) => ({ ...current, [url]: url }));
      };
      img.src = url;
    });
  }, [cutoutImages, fichasMap, tokens]);

  useEffect(() => {
    latestTokensRef.current = tokens;
    onTokensChange?.(tokens);
  }, [onTokensChange, tokens]);

  useEffect(() => onFichasMapChange?.(fichasMap), [fichasMap, onFichasMapChange]);

  useEffect(() => {
    const resize = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  // ── nevoa de guerra: carregada da cena e sincronizada com os jogadores ──
  useEffect(() => {
    let active = true;

    const loadFog = async () => {
      const { data, error } = await supabase.from("cenas").select("fog_cells").eq("id", cenaId).maybeSingle();
      if (!active || error || !data) return;
      const cells = Array.isArray((data as { fog_cells?: unknown }).fog_cells) ? ((data as { fog_cells: string[] }).fog_cells) : [];
      const next = new Set(cells);
      fogMapRef.current = next;
      setFogMap(next);
    };

    void loadFog();

    const channel = supabase
      .channel(`fog_sync_${cenaId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "cenas", filter: `id=eq.${cenaId}` }, (payload) => {
        if (canEditScene) return; // quem pinta a nevoa e a fonte da verdade
        const cells = Array.isArray((payload.new as { fog_cells?: unknown })?.fog_cells) ? ((payload.new as { fog_cells: string[] }).fog_cells) : [];
        const next = new Set(cells);
        fogMapRef.current = next;
        setFogMap(next);
      })
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [canEditScene, cenaId]);

  const persistFog = useCallback(() => {
    if (!canEditScene || fogPersistUnavailableRef.current) return;
    if (fogPersistTimerRef.current) window.clearTimeout(fogPersistTimerRef.current);
    fogPersistTimerRef.current = window.setTimeout(async () => {
      const cells = Array.from(fogMapRef.current);
      const { error } = await withFreshSession(() => supabase.from("cenas").update({ fog_cells: cells }).eq("id", cenaId));
      if (error) {
        // banco sem a coluna fog_cells: segue funcionando localmente
        fogPersistUnavailableRef.current = true;
        console.warn("[PixiVTTCanvas] nevoa nao persistida:", error.message);
      }
    }, 600);
  }, [canEditScene, cenaId]);

  useEffect(() => {
    const handleMapPing = (event: Event) => {
      const detail = (event as CustomEvent<MapPing>).detail;
      if (!detail?.id) return;
      setMapPings((current) => [...current.filter((ping) => ping.id !== detail.id), detail]);
      window.setTimeout(() => {
        setMapPings((current) => current.filter((ping) => ping.id !== detail.id));
      }, 2400);
    };
    window.addEventListener("aq-map-ping", handleMapPing as EventListener);
    return () => window.removeEventListener("aq-map-ping", handleMapPing as EventListener);
  }, []);

  useEffect(() => {
    const handleCombatFloat = (event: Event) => {
      const detail = (event as CustomEvent<{ tokenId?: string; text?: string; tone?: CombatFloater["tone"] }>).detail;
      if (!detail?.tokenId || !detail.text) return;
      const key = `float-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setCombatFloaters((current) => [...current, { key, tokenId: detail.tokenId!, text: detail.text!, tone: detail.tone ?? "damage" }]);
      window.setTimeout(() => {
        setCombatFloaters((current) => current.filter((entry) => entry.key !== key));
      }, 1700);
    };
    window.addEventListener("aq-combat-float", handleCombatFloat as EventListener);
    return () => window.removeEventListener("aq-combat-float", handleCombatFloat as EventListener);
  }, []);

  useEffect(() => {
    let destroyed = false;
    const boot = async () => {
      if (!hostRef.current || appRef.current) return;
      const PIXI = await import("pixi.js");
      if (destroyed || !hostRef.current) return;
      pixiRef.current = PIXI;
      const app = new PIXI.Application();
      await app.init({
        resizeTo: hostRef.current,
        backgroundAlpha: 0,
        antialias: true,
        autoDensity: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        powerPreference: "high-performance",
      });
      app.stage.eventMode = "static";
      app.stage.hitArea = app.screen;
      Object.assign(app.canvas.style, {
        position: "absolute",
        inset: "0",
        zIndex: "5",
        width: "100%",
        height: "100%",
        touchAction: "none",
      });
      hostRef.current.appendChild(app.canvas);

      const world = new PIXI.Container();
      const grid = new PIXI.Graphics();
      const tokenLayer = new PIXI.Container();
      const fogLayer = new PIXI.Graphics();
      const measureLayer = new PIXI.Graphics();
      tokenLayer.sortableChildren = true;
      world.addChild(grid, tokenLayer, fogLayer, measureLayer);
      app.stage.addChild(world);
      appRef.current = app;
      worldRef.current = world;
      gridRef.current = grid;
      tokenLayerRef.current = tokenLayer;
      fogLayerRef.current = fogLayer;
      measureLayerRef.current = measureLayer;

      // respiracao sutil dos tokens desenhados em Pixi (os com imagem animam via CSS)
      app.ticker.add(() => {
        const layer = tokenLayerRef.current;
        if (!layer) return;
        const t = performance.now() / 1000;
        for (const child of layer.children) {
          const meta = child as any;
          if (meta.__idle && typeof meta.__baseY === "number") {
            child.y = meta.__baseY + Math.sin(t * 1.8 + (meta.__phase ?? 0)) * 3.4;
            const breathe = 1 + Math.sin(t * 1.8 + (meta.__phase ?? 0) + 0.9) * 0.02;
            child.scale.set(breathe);
          }
        }
      });
    };
    void boot();
    return () => {
      destroyed = true;
      textureCacheRef.current.clear();
      appRef.current?.destroy(true, { children: true, texture: false });
      appRef.current = null;
      pixiRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapaUrl) {
      setMapSize(null);
      setCanvasError("");
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      setMapSize({ width: img.naturalWidth || 1, height: img.naturalHeight || 1 });
      setCanvasError("");
    };
    img.onerror = () => {
      if (cancelled) return;
      setMapSize(null);
      setCanvasError("Mapa encontrado, mas a imagem nao abriu. Reenvie o arquivo no bucket publico de mapas.");
    };
    img.src = mapaUrl;
    return () => {
      cancelled = true;
    };
  }, [mapaUrl]);

  useEffect(() => {
    let active = true;
    const loadTokens = async () => {
      const { data, error } = await withFreshSession<Token[]>(() => supabase.from("tokens").select("*").eq("cena_id", cenaId));
      if (!active) return;
      if (error) {
        console.error("[PixiVTTCanvas] erro ao carregar tokens:", error);
        setCanvasError("Nao foi possivel carregar tokens desta cena.");
        return;
      }
      setCanvasError("");
      setTokens((data ?? []) as Token[]);
    };
    void loadTokens();
    const channel = supabase
      .channel(`pixi_vtt_tokens_${cenaId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "tokens", filter: `cena_id=eq.${cenaId}` }, (payload) => {
        if (payload.eventType === "INSERT") setTokens((current) => [...current.filter((token) => token.id !== payload.new.id), payload.new as Token]);
        if (payload.eventType === "UPDATE") setTokens((current) => current.map((token) => (token.id === payload.new.id ? (payload.new as Token) : token)));
        if (payload.eventType === "DELETE") setTokens((current) => current.filter((token) => token.id !== payload.old.id));
      })
      .subscribe();
    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [cenaId]);

  const persistToken = useCallback(async (tokenId: string, point: Point) => {
    const { error } = await withFreshSession(() => supabase.from("tokens").update({ x: point.x, y: point.y }).eq("id", tokenId));
    if (error) console.error("[PixiVTTCanvas] erro ao mover token:", error);
  }, []);

  // atualizacoes de camera passam por rAF: pointermove dispara a 125-1000Hz,
  // mas so vale a pena renderizar uma vez por frame
  const scheduleCamera = useCallback((next: Camera) => {
    pendingCameraRef.current = next;
    if (cameraRafRef.current != null) return;
    cameraRafRef.current = requestAnimationFrame(() => {
      cameraRafRef.current = null;
      if (pendingCameraRef.current) setCamera(pendingCameraRef.current);
    });
  }, []);

  useEffect(() => {
    return () => {
      if (cameraRafRef.current != null) cancelAnimationFrame(cameraRafRef.current);
      if (mapRafRef.current != null) cancelAnimationFrame(mapRafRef.current);
    };
  }, []);

  const zoomAt = useCallback(
    (screenPoint: Point, targetZoom: number, baseCamera = camera, baseScreenPoint = screenPoint) => {
      const nextZoom = clamp(targetZoom, 0.35, 3.6);
      const world = screenToWorld(baseScreenPoint, baseCamera);
      scheduleCamera({ x: world.x - screenPoint.x / nextZoom, y: world.y - screenPoint.y / nextZoom, zoom: nextZoom });
    },
    [camera, scheduleCamera, screenToWorld],
  );

  const pointerFromEvent = (event: PointerEvent): Point => {
    const rect = hostRef.current?.getBoundingClientRect();
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
  };

  const worldToCell = useCallback(
    (worldPoint: Point): Point => {
      const gs = scenePreferences.gridSize || 50;
      return { x: Math.floor(worldPoint.x / gs), y: Math.floor(worldPoint.y / gs) };
    },
    [scenePreferences.gridSize],
  );

  const screenToCell = useCallback(
    (screenPoint: Point): Point => worldToCell(screenToWorld(screenPoint)),
    [worldToCell, screenToWorld],
  );

  const toggleFogCell = useCallback(
    (cellKey: string, painting: boolean) => {
      setFogMap((current) => {
        const next = new Set(current);
        if (painting) {
          next.add(cellKey);
        } else {
          next.delete(cellKey);
        }
        fogMapRef.current = next;
        return next;
      });
      persistFog();
    },
    [persistFog],
  );

  const updatePinchIfNeeded = (nextPointers: Map<number, Point>) => {
    if (nextPointers.size < 2) return false;
    const [a, b] = [...nextPointers.values()];
    const nextCenter = center(a, b);
    const nextDistance = distance(a, b);
    if (dragRef.current?.type !== "pinch") {
      dragRef.current = { type: "pinch", center: nextCenter, distance: nextDistance, camera };
      return true;
    }
    const factor = nextDistance / Math.max(1, dragRef.current.distance);
    zoomAt(nextCenter, dragRef.current.camera.zoom * factor, dragRef.current.camera, dragRef.current.center);
    return true;
  };

  const beginTokenDrag = (event: any, token: Token) => {
    if (scenePreferences.toolMode !== "select") return;
    const nativeEvent = event?.nativeEvent ?? event;
    nativeEvent.preventDefault?.();
    nativeEvent.stopPropagation?.();
    const point = pointerFromEvent(nativeEvent as PointerEvent);
    pointersRef.current.set(nativeEvent.pointerId ?? 1, point);
    dragRef.current = { type: "token", tokenId: token.id, startPointer: point, startToken: { x: token.x, y: token.y }, moved: false };
    onSelectToken(token);
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const point = pointerFromEvent(event.nativeEvent);
    event.currentTarget.setPointerCapture(event.pointerId);
    pointersRef.current.set(event.pointerId, point);
    if (updatePinchIfNeeded(pointersRef.current)) return;

    // duplo clique/toque no tabuleiro = ping para a mesa inteira
    if (scenePreferences.toolMode === "select" || scenePreferences.toolMode === "pan") {
      const now = performance.now();
      const last = lastTapRef.current;
      lastTapRef.current = { t: now, x: point.x, y: point.y };
      if (last && now - last.t < 360 && Math.hypot(point.x - last.x, point.y - last.y) < 28) {
        lastTapRef.current = null;
        const world = screenToWorld(point);
        window.dispatchEvent(new CustomEvent("aq-map-ping-request", { detail: { x: world.x, y: world.y } }));
      }
    }

    if (scenePreferences.toolMode === "measure") {
      const worldPoint = screenToWorld(point);
      dragRef.current = { type: "measure", startWorld: worldPoint, endWorld: worldPoint };
      setMeasureLine({ start: worldPoint, end: worldPoint });
      onSelectToken(null);
      return;
    }
    if (scenePreferences.toolMode === "fog") {
      const cell = screenToCell(point);
      const key = `${cell.x},${cell.y}`;
      const painting = !fogMapRef.current.has(key);
      dragRef.current = { type: "fog", painting };
      toggleFogCell(key, painting);
      onSelectToken(null);
      return;
    }
    if (scenePreferences.toolMode === "map") {
      dragRef.current = { type: "map", startPointer: point, startOffset: { x: scenePreferences.mapOffsetX, y: scenePreferences.mapOffsetY } };
      onSelectToken(null);
      return;
    }
    if (scenePreferences.toolMode === "pan") {
      dragRef.current = { type: "camera", startPointer: point, startCamera: camera };
      onSelectToken(null);
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const point = pointerFromEvent(event.nativeEvent);
    pointersRef.current.set(event.pointerId, point);
    if (updatePinchIfNeeded(pointersRef.current)) return;
    const drag = dragRef.current;
    if (!drag) return;

    if (drag.type === "measure") {
      const worldPoint = screenToWorld(point);
      dragRef.current = { ...drag, endWorld: worldPoint };
      setMeasureLine({ start: drag.startWorld, end: worldPoint });
      return;
    }
    if (drag.type === "fog") {
      const cell = screenToCell(point);
      const key = `${cell.x},${cell.y}`;
      toggleFogCell(key, drag.painting);
      return;
    }
    if (drag.type === "token") {
      const next = snapPoint(
        {
          x: drag.startToken.x + (point.x - drag.startPointer.x) / camera.zoom,
          y: drag.startToken.y + (point.y - drag.startPointer.y) / camera.zoom,
        },
        scenePreferences,
      );
      dragRef.current = { ...drag, moved: true, lastPoint: next };
      // manipulacao direta durante o arrasto: nada de re-render React/Pixi por frame
      const wrapper = pixiWrapperRefs.current.get(drag.tokenId);
      if (wrapper) {
        wrapper.x = next.x;
        wrapper.y = next.y;
        wrapper.__baseY = next.y;
      }
      const div = overlayDivRefs.current.get(drag.tokenId);
      const meta = overlayMetaRef.current.get(drag.tokenId);
      if (div && meta) {
        div.style.transform = `translate3d(${(next.x - camera.x) * camera.zoom - meta.width / 2}px, ${(next.y - camera.y) * camera.zoom - meta.height * meta.yAnchor}px, 0)`;
      }
      return;
    }
    if (drag.type === "camera") {
      scheduleCamera({
        ...drag.startCamera,
        x: drag.startCamera.x - (point.x - drag.startPointer.x) / drag.startCamera.zoom,
        y: drag.startCamera.y - (point.y - drag.startPointer.y) / drag.startCamera.zoom,
      });
      return;
    }
    if (drag.type === "map") {
      pendingMapOffsetRef.current = {
        x: Math.round(drag.startOffset.x + (point.x - drag.startPointer.x) / camera.zoom),
        y: Math.round(drag.startOffset.y + (point.y - drag.startPointer.y) / camera.zoom),
      };
      if (mapRafRef.current != null) return;
      mapRafRef.current = requestAnimationFrame(() => {
        mapRafRef.current = null;
        if (pendingMapOffsetRef.current) {
          window.dispatchEvent(new CustomEvent("aq-map-offset", { detail: pendingMapOffsetRef.current }));
        }
      });
    }
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(event.pointerId);
    const drag = dragRef.current;
    if (drag?.type === "token") {
      const token = latestTokensRef.current.find((entry) => entry.id === drag.tokenId);
      if (drag.moved && drag.lastPoint) {
        const finalPoint = drag.lastPoint;
        setTokens((current) => current.map((entry) => (entry.id === drag.tokenId ? { ...entry, ...finalPoint } : entry)));
        void persistToken(drag.tokenId, finalPoint);
      }
      if (token && !drag.moved) onSelectToken(selectedTokenId === token.id ? null : token);
    }
    if (drag?.type === "measure") {
      // keep line visible briefly then clear
      setTimeout(() => setMeasureLine(null), 2400);
    }
    if (pointersRef.current.size === 0) dragRef.current = null;
  };

  useEffect(() => {
    const world = worldRef.current;
    const grid = gridRef.current;
    const fogLayer = fogLayerRef.current;
    if (!world || !grid) return;

    world.position.set(-camera.x * camera.zoom, -camera.y * camera.zoom);
    world.scale.set(camera.zoom);

    // ── grid ──────────────────────────────────────────────────────────────
    grid.clear();
    if (scenePreferences.showGrid) {
      const gridSize = scenePreferences.gridSize || 50;
      const startX = Math.floor(camera.x / gridSize) * gridSize - gridSize * 2;
      const startY = Math.floor(camera.y / gridSize) * gridSize - gridSize * 2;
      const endX = camera.x + size.width / camera.zoom + gridSize * 2;
      const endY = camera.y + size.height / camera.zoom + gridSize * 2;
      for (let x = startX; x <= endX; x += gridSize) {
        grid.moveTo(x, startY);
        grid.lineTo(x, endY);
      }
      for (let y = startY; y <= endY; y += gridSize) {
        grid.moveTo(startX, y);
        grid.lineTo(endX, y);
      }
      grid.stroke({ width: 1 / camera.zoom, color: 0x4ad9d9, alpha: scenePreferences.gridOpacity });
    }

    // ── fog of war (mestre enxerga atraves; jogador nao) ─────────────────
    if (fogLayer) {
      fogLayer.clear();
      if (fogMap.size > 0) {
        const gs = scenePreferences.gridSize || 50;
        const fogAlpha = canEditScene ? 0.55 : 0.94;
        fogMap.forEach((key) => {
          const [gx, gy] = key.split(",").map(Number);
          fogLayer.rect(gx * gs, gy * gs, gs, gs).fill({ color: 0x02080e, alpha: fogAlpha });
        });
      }
    }
  }, [camera, canEditScene, fogMap, scenePreferences.gridOpacity, scenePreferences.gridSize, scenePreferences.showGrid, size.height, size.width]);

  // ── tokens (separate effect: not rebuilt on every camera/pan frame) ─────
  useEffect(() => {
    const PIXI = pixiRef.current;
    const tokenLayer = tokenLayerRef.current;
    if (!PIXI || !tokenLayer) return;

    tokenLayer.removeChildren();
    pixiWrapperRefs.current.clear();
    tokens.forEach((token) => {
      const ficha = token.ficha_id ? fichasMap[token.ficha_id] : null;
      const tokenPx = resolveTokenSize(token, size.width);
      const wrapper = new PIXI.Container();
      wrapper.x = token.x;
      wrapper.y = token.y;
      wrapper.rotation = ((token.rotation ?? 0) * Math.PI) / 180;
      wrapper.zIndex = token.z_index ?? 0;
      wrapper.eventMode = scenePreferences.toolMode === "select" ? "static" : "none";
      wrapper.cursor = scenePreferences.toolMode === "select" ? "grab" : "default";
      wrapper.on("pointerdown", (event: any) => beginTokenDrag(event, token));
      (wrapper as any).__baseY = token.y;
      (wrapper as any).__phase = idlePhase(token.id);
      pixiWrapperRefs.current.set(token.id, wrapper);

      const shadow = new PIXI.Graphics();
      shadow.ellipse(0, tokenPx * 0.48, tokenPx * 0.42, tokenPx * 0.13).fill({ color: 0x000000, alpha: 0.42 });
      wrapper.addChild(shadow);

      const imageUrl = tokenVisual(token, ficha);
      (wrapper as any).__idle = !imageUrl;
      const isSelected = selectedTokenId === token.id;
      const ring = new PIXI.Graphics();
      if (isSelected) {
        ring.circle(0, 0, tokenPx * 0.52).stroke({ color: 0x4ad9d9, alpha: 0.34, width: 7 });
        ring.circle(0, 0, tokenPx * 0.6).stroke({ color: 0x4ad9d9, alpha: 0.12, width: 12 });
      }
      ring.circle(0, 0, tokenPx * 0.45).fill({ color: isSelected ? 0x4ad9d9 : 0x050a10, alpha: imageUrl ? (isSelected ? 0.2 : 0.08) : isSelected ? 0.42 : 0.78 });
      ring.circle(0, 0, tokenPx * 0.41).stroke({ color: token.visible_to_players === false ? 0xf59e0b : 0x4ad9d9, alpha: isSelected ? 1 : 0.55, width: 3 });
      wrapper.addChild(ring);

      if (!imageUrl) {
        const body = new PIXI.Graphics();
        body.circle(0, 0, tokenPx * 0.38).fill({ color: Number.parseInt((token.cor || "#4ad9d9").replace("#", ""), 16) || 0x4ad9d9, alpha: 0.94 });
        wrapper.addChild(body);
        const label = new PIXI.Text({ text: initials(token, ficha), style: { fill: 0xffffff, fontSize: Math.max(18, tokenPx * 0.24), fontWeight: "900", align: "center" } });
        label.anchor.set(0.5);
        wrapper.addChild(label);
      }

      // ── HP bar ────────────────────────────────────────────────────────
      const vida = ficha?.dados?.status?.vida;
      const hpSource = typeof token.hp === "number" && typeof token.max_hp === "number" ? { atual: token.hp, max: token.max_hp } : vida;
      if (hpSource?.max) {
        const hp = clamp(hpSource.atual / hpSource.max, 0, 1);
        const bar = new PIXI.Graphics();
        bar.roundRect(-tokenPx * 0.38 - 1, tokenPx * 0.55 - 1, tokenPx * 0.76 + 2, 7, 4).fill({ color: 0x050a10, alpha: 0.66 });
        bar.roundRect(-tokenPx * 0.38, tokenPx * 0.55, tokenPx * 0.76, 5, 3).fill({ color: 0xffffff, alpha: 0.12 });
        bar.roundRect(-tokenPx * 0.38, tokenPx * 0.55, tokenPx * 0.76 * hp, 5, 3).fill({ color: hp > 0.45 ? 0x22c55e : hp > 0.2 ? 0xf59e0b : 0xef4444, alpha: 1 });
        wrapper.addChild(bar);
      }

      // ── name plate ────────────────────────────────────────────────────
      const name = new PIXI.Text({ text: tokenName(token, ficha), style: { fill: 0xf0ebd8, fontSize: Math.max(10, tokenPx * 0.125), fontWeight: "900", align: "center" } });
      name.anchor.set(0.5, 0);
      name.y = tokenPx * 0.66;
      const plateWidth = name.width + 14;
      const plateHeight = name.height + 6;
      const plate = new PIXI.Graphics();
      plate
        .roundRect(-plateWidth / 2, name.y - 3, plateWidth, plateHeight, plateHeight / 2)
        .fill({ color: 0x050a10, alpha: 0.74 })
        .stroke({ color: isSelected ? 0x4ad9d9 : 0xffffff, alpha: isSelected ? 0.45 : 0.1, width: 1 });
      wrapper.addChild(plate, name);

      // ── condition badge dots ──────────────────────────────────────────
      const conditions = tokenConditions(token)
        .filter((c) => !c.startsWith("visual:") && !c.startsWith("cutout:"))
        .slice(0, 5);
      if (conditions.length > 0) {
        const dotR = Math.max(5, tokenPx * 0.1);
        const totalW = conditions.length * dotR * 2 + (conditions.length - 1) * 3;
        conditions.forEach((cond, i) => {
          const color = CONDITION_HEX[cond.toLowerCase()] ?? 0x6b7280;
          const dot = new PIXI.Graphics();
          const cx = -totalW / 2 + i * (dotR * 2 + 3) + dotR;
          dot.circle(cx, -tokenPx * 0.5 - dotR - 2, dotR).fill({ color, alpha: 0.95 });
          dot.circle(cx, -tokenPx * 0.5 - dotR - 2, dotR).stroke({ color: 0xffffff, alpha: 0.25, width: 1.5 });
          wrapper.addChild(dot);
        });
      }

      tokenLayer.addChild(wrapper);
    });
    tokenLayer.sortChildren();
  }, [fichasMap, scenePreferences.toolMode, selectedTokenId, size.width, tokens]);

  // ── measure line (separate Pixi layer) ─────────────────────────────────
  useEffect(() => {
    const PIXI = pixiRef.current;
    const measureLayer = measureLayerRef.current;
    if (!PIXI || !measureLayer) return;
    measureLayer.clear();
    if (!measureLine) return;
    const { start, end } = measureLine;
    const gs = scenePreferences.gridSize || 50;
    const px = Math.hypot(end.x - start.x, end.y - start.y);
    const cells = px / gs;
    const meters = cells * METERS_PER_CELL;
    // dashed line
    const segments = 18;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    for (let i = 0; i < segments; i += 2) {
      const t0 = i / segments;
      const t1 = (i + 1) / segments;
      measureLayer.moveTo(start.x + dx * t0, start.y + dy * t0);
      measureLayer.lineTo(start.x + dx * t1, start.y + dy * t1);
    }
    measureLayer.stroke({ width: 2.5, color: 0xfbbf24, alpha: 0.92 });
    // start dot
    measureLayer.circle(start.x, start.y, 5).fill({ color: 0xfbbf24, alpha: 1 });
    // end dot
    measureLayer.circle(end.x, end.y, 5).fill({ color: 0xfbbf24, alpha: 1 });
    // distance label background + text handled via DOM overlay (see JSX)
    void meters; // used in JSX
  }, [measureLine, scenePreferences.gridSize]);

  // compute measure distance for DOM overlay
  const measureDistanceLabel = (() => {
    if (!measureLine) return null;
    const gs = scenePreferences.gridSize || 50;
    const px = Math.hypot(measureLine.end.x - measureLine.start.x, measureLine.end.y - measureLine.start.y);
    const cells = px / gs;
    const meters = cells * METERS_PER_CELL;
    return { meters: meters.toFixed(1), cells: cells.toFixed(1) };
  })();

  const statusText = {
    map: "Reposicionando cena",
    pan: "Câmera livre",
    measure: "Régua de medição",
    fog: "Névoa de guerra",
    select: "Tokens cinemáticos",
  }[scenePreferences.toolMode] ?? "Tokens cinemáticos";

  return (
    <div
      ref={hostRef}
      className="fixed inset-0 overflow-hidden touch-none select-none bg-[#050a10]"
      style={{ cursor: scenePreferences.toolMode === "fog" ? "crosshair" : scenePreferences.toolMode === "measure" ? "crosshair" : "default" }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={(event) => {
        event.preventDefault();
        zoomAt({ x: event.clientX, y: event.clientY }, camera.zoom * (event.deltaY > 0 ? 0.9 : 1.1));
      }}
    >
      {!mapaUrl || !domMapStyle ? (
        <div className="aq-board-atmosphere pointer-events-none absolute inset-0" aria-hidden="true">
          <div className="aq-board-aura" />
          <div className="aq-board-aura aq-board-aura-2" />
        </div>
      ) : null}
      {mapaUrl && domMapStyle ? (
        <div className="aq-map-board pointer-events-none" style={domMapStyle} aria-hidden="true">
          <img src={mapaUrl} alt="" className="h-full w-full max-w-none object-fill opacity-95" />
          <div className="aq-map-depth" />
        </div>
      ) : null}
      {tokenImageOverlays.map((tokenImage) => (
        <div
          key={tokenImage.id}
          ref={(element) => {
            if (element) overlayDivRefs.current.set(tokenImage.id, element);
            else overlayDivRefs.current.delete(tokenImage.id);
          }}
          className="pointer-events-none"
          style={tokenImage.wrapperStyle}
          aria-hidden="true"
        >
          <img
            src={tokenImage.url}
            alt=""
            title={tokenImage.label}
            className={`h-full w-full max-w-none shadow-[0_12px_34px_rgba(0,0,0,0.55)] ${tokenImage.mode === "standee" ? "aq-token-sway drop-shadow-[0_18px_18px_rgba(0,0,0,0.62)]" : "aq-token-bob"}`}
            style={tokenImage.imgStyle}
          />
        </div>
      ))}

      {/* map pings */}
      {mapPings.map((ping) => (
        <div
          key={ping.id}
          className="aq-map-ping pointer-events-none fixed z-[58]"
          style={{ left: (ping.x - camera.x) * camera.zoom, top: (ping.y - camera.y) * camera.zoom }}
        >
          <span className="aq-map-ping-ring" />
          <span className="aq-map-ping-ring aq-map-ping-ring-2" />
          <span className="aq-map-ping-core" />
          {ping.author ? <span className="aq-map-ping-author">{ping.author}</span> : null}
        </div>
      ))}

      {/* floating combat numbers */}
      {combatFloaters.map((floater) => {
        const token = tokens.find((entry) => entry.id === floater.tokenId);
        if (!token) return null;
        const tokenPx = resolveTokenSize(token, size.width);
        return (
          <div
            key={floater.key}
            className="aq-float-dmg pointer-events-none fixed z-[60]"
            data-tone={floater.tone}
            style={{
              left: (token.x - camera.x) * camera.zoom,
              top: (token.y - camera.y) * camera.zoom - tokenPx * 0.55 * camera.zoom,
            }}
          >
            {floater.text}
          </div>
        );
      })}

      {/* measure distance DOM label */}
      {measureLine && measureDistanceLabel && (
        <div
          className="pointer-events-none fixed z-50 rounded-2xl border border-yellow-400/40 bg-[#050a10]/90 px-3 py-1.5 text-center backdrop-blur-sm"
          style={{
            left: (measureLine.end.x - camera.x) * camera.zoom,
            top: (measureLine.end.y - camera.y) * camera.zoom - 44,
            transform: "translateX(-50%)",
          }}
        >
          <div className="text-sm font-black text-yellow-300">{measureDistanceLabel.meters}m</div>
          <div className="text-[9px] font-bold uppercase tracking-widest text-yellow-500/70">{measureDistanceLabel.cells} quadrados</div>
        </div>
      )}

      {/* fog mode overlay hint */}
      {scenePreferences.toolMode === "fog" && (
        <div className="pointer-events-none fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-2xl border border-white/10 bg-[#050a10]/80 px-4 py-2 text-center backdrop-blur-sm">
          <div className="text-[10px] font-black uppercase tracking-widest text-white/60">
            Clique/arraste para cobrir · Clique em célula coberta para revelar
          </div>
        </div>
      )}

      <div className="pointer-events-none fixed inset-0 z-10 bg-[radial-gradient(circle_at_50%_18%,rgba(74,217,217,0.07),transparent_42%),radial-gradient(ellipse_at_center,transparent_52%,rgba(2,8,14,0.5)_100%),linear-gradient(to_bottom,rgba(0,0,0,0.04),rgba(0,0,0,0.26))]" />
      <div className="fixed left-1/2 top-[126px] z-40 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-[#4ad9d9]/16 bg-[#050a10]/82 px-2 py-1.5 shadow-[0_10px_34px_rgba(0,0,0,0.4)] backdrop-blur-xl md:left-auto md:right-4 md:top-[4.6rem] md:translate-x-0">
        <button className="rounded-full border border-white/8 bg-white/5 p-2.5 text-white transition hover:bg-white/10" onClick={() => zoomAt({ x: size.width / 2, y: size.height / 2 }, camera.zoom * 1.12)} aria-label="Aproximar">
          <Plus size={15} />
        </button>
        <button className="rounded-full border border-white/8 bg-white/5 p-2.5 text-white transition hover:bg-white/10" onClick={() => zoomAt({ x: size.width / 2, y: size.height / 2 }, camera.zoom * 0.88)} aria-label="Afastar">
          <Minus size={15} />
        </button>
        <button className="rounded-full border border-white/8 bg-white/5 p-2.5 text-white transition hover:bg-white/10" onClick={() => setCamera(DEFAULT_CAMERA)} aria-label="Resetar câmera">
          <RotateCcw size={15} />
        </button>
        <div className="px-2 text-right">
          <div className="font-mono text-[11px] font-black tracking-[0.12em] text-white">{Math.round(camera.zoom * 100)}%</div>
          <div className="text-[8px] uppercase tracking-[0.16em] text-slate-400">{statusText}</div>
        </div>
      </div>
      {mapaUrl && !domMapStyle && !canvasError ? (
        <div className="pointer-events-none fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full border border-cyan-400/20 bg-[#050a10]/85 px-4 py-2 text-center text-[10px] font-black uppercase tracking-[0.22em] text-cyan-200 backdrop-blur-md">
          Carregando mapa...
        </div>
      ) : null}
      {canvasError ? (
        <div className="fixed bottom-24 left-1/2 z-50 flex max-w-[min(34rem,calc(100vw-2rem))] -translate-x-1/2 items-center gap-3 rounded-2xl border border-red-500/25 bg-[#1a0a0d]/92 px-4 py-3 text-left text-xs leading-relaxed text-red-100 shadow-[0_14px_40px_rgba(0,0,0,0.5)] backdrop-blur-md">
          <span className="min-w-0">{canvasError}</span>
          <button onClick={() => setCanvasError("")} className="shrink-0 rounded-lg border border-red-400/25 p-1.5 text-red-200 transition hover:bg-red-500/15" aria-label="Dispensar aviso">
            <X size={13} />
          </button>
        </div>
      ) : null}
    </div>
  );
}
