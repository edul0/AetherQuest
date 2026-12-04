"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Box, Eye, EyeOff, Minus, Plus, RotateCcw, X } from "lucide-react";
import { supabase, withFreshSession } from "@/src/lib/supabase";
import { AmbiancePreset, FichaVTTSnapshot, SceneViewPreferences, Token } from "@/src/lib/types";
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
const PERSPECTIVE_ANGLE = 34; // inclinacao da mesa 3D (tabletop estilo TaleSpire/Ordem)
const PERSPECTIVE_PX = 1200; // distancia da camera (perspective CSS)
const FOG_REVEAL_KEY = "aq:fog-auto-reveal";
const FOG_REVEAL_RADIUS = 2.5;
const PERSP_KEY = "aq:tabletop-3d";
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
  const base = viewportWidth < 768 ? 104 : 94;
  const multiplier = Number(token.size ?? 1);
  return clamp(base * (Number.isFinite(multiplier) ? multiplier : 1), 76, viewportWidth < 768 ? 210 : 190);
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
  const mapRafRef = useRef<number | null>(null);
  const pendingMapOffsetRef = useRef<Point | null>(null);
  const sizeInflightRef = useRef(new Set<string>());
  const cutoutInflightRef = useRef(new Set<string>());
  const fogPersistTimerRef = useRef<number | null>(null);
  const fogPersistUnavailableRef = useRef(false);
  const lastTapRef = useRef<{ t: number; x: number; y: number } | null>(null);

  // ── motor de camera dirigido pelo ticker (suave + inercial) ────────────
  const renderCamRef = useRef<Camera>({ ...DEFAULT_CAMERA }); // o que e desenhado (interpolado)
  const targetCamRef = useRef<Camera>({ ...DEFAULT_CAMERA }); // para onde a camera caminha
  const camVelRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const panSampleRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const mapDivRef = useRef<HTMLDivElement | null>(null);
  const mapFrameRef = useRef<{ x: number; y: number; width: number; height: number } | null>(null);
  const tokenAnimRef = useRef(new Map<string, { x: number; y: number }>());
  const dragTokenPosRef = useRef<{ id: string; x: number; y: number } | null>(null);
  const gridParamsRef = useRef({ show: true, size: 50, opacity: 0.12 });
  const gridOriginRef = useRef<string>("");
  const atmosphereLayerRef = useRef<any>(null);
  const particlesRef = useRef<Array<{ s: any; vx: number; vy: number; sway: number; phase: number; baseAlpha: number; spin: number }>>([]);
  const ambianceRef = useRef<AmbiancePreset>("dust");
  const pingElRefs = useRef(new Map<string, HTMLDivElement>());
  const floaterElRefs = useRef(new Map<string, HTMLDivElement>());
  const measureElRef = useRef<HTMLDivElement | null>(null);
  const mapPingsRef = useRef<MapPing[]>([]);
  const floatersRef = useRef<CombatFloater[]>([]);
  const measureLineRef = useRef<{ start: Point; end: Point } | null>(null);
  const zoomPctRef = useRef(100);
  const sizeRef = useRef({ width: 1, height: 1 });
  const boardPlaneRef = useRef<HTMLDivElement | null>(null);
  const perspRef = useRef(false);
  const lightingRef = useRef<HTMLDivElement | null>(null);
  const darknessRef = useRef(false);
  const fxLayerRef = useRef<any>(null);
  const lungeRef = useRef<{ attackerId: string; targetId: string; hit: boolean; start: number } | null>(null);

  const [tokens, setTokens] = useState<Token[]>([]);
  const [zoomPct, setZoomPct] = useState(100);
  const [perspective, setPerspective] = useState(false);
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
  const screenToWorld = useCallback((point: Point, cam?: Camera) => {
    const c = cam ?? renderCamRef.current;
    return { x: c.x + point.x / c.zoom, y: c.y + point.y / c.zoom };
  }, []);

  // camera alvo; renderCam persegue no ticker. So o zoom (raro) toca o React p/ o HUD.
  const setCameraTarget = useCallback((next: Camera) => {
    targetCamRef.current = { x: next.x, y: next.y, zoom: clamp(next.zoom, 0.35, 3.6) };
    const pct = Math.round(targetCamRef.current.zoom * 100);
    if (pct !== zoomPctRef.current) {
      zoomPctRef.current = pct;
      setZoomPct(pct);
    }
  }, []);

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

  useEffect(() => {
    mapFrameRef.current = mapFrame;
  }, [mapFrame]);

  // tamanho dos overlays calculado em zoom=1; o ticker aplica translate+scale por frame.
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
        const base = tokenPx;
        const width =
          mode === "standee"
            ? clamp(base * 1.5 * aspect, base * 0.5, base * 1.3)
            : mode === "top"
              ? base * 0.94
              : base * 0.84;
        const height = mode === "standee" ? base * 1.5 : mode === "top" ? base * 0.94 : base * 0.84;
        const yAnchor = mode === "standee" ? 0.95 : 0.5;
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
          zIndex: 4 + (token.z_index ?? 0),
          wrapperStyle: {
            position: "absolute",
            left: 0,
            top: 0,
            width,
            height,
            transformOrigin: "0 0",
            willChange: "transform",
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
  }, [cutoutImages, fichasMap, imageSizes, size.width, tokens]);

  useEffect(() => {
    const map = overlayMetaRef.current;
    map.clear();
    tokenImageOverlays.forEach((overlay) => map.set(overlay.id, { width: overlay.width, height: overlay.height, yAnchor: overlay.yAnchor }));
  }, [tokenImageOverlays]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = window.localStorage.getItem(PERSP_KEY);
    setPerspective(stored === null ? true : stored === "1"); // mesa 3D ligada por padrao
  }, []);

  useEffect(() => {
    perspRef.current = perspective;
    const plane = boardPlaneRef.current;
    if (plane) {
      plane.style.transform = perspective ? `rotateX(${PERSPECTIVE_ANGLE}deg)` : "none";
    }
    if (typeof window !== "undefined") window.localStorage.setItem(PERSP_KEY, perspective ? "1" : "0");
  }, [perspective]);

  useEffect(() => { mapPingsRef.current = mapPings; }, [mapPings]);
  useEffect(() => { floatersRef.current = combatFloaters; }, [combatFloaters]);
  useEffect(() => { measureLineRef.current = measureLine; }, [measureLine]);
  useEffect(() => { ambianceRef.current = scenePreferences.ambiance; }, [scenePreferences.ambiance]);
  useEffect(() => { darknessRef.current = scenePreferences.darkness; }, [scenePreferences.darkness]);
  useEffect(() => {
    gridParamsRef.current = { show: scenePreferences.showGrid, size: scenePreferences.gridSize || 50, opacity: scenePreferences.gridOpacity };
    gridOriginRef.current = ""; // forca redesenho do grid
  }, [scenePreferences.showGrid, scenePreferences.gridSize, scenePreferences.gridOpacity]);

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
    const resize = () => {
      const next = { width: window.innerWidth, height: window.innerHeight };
      sizeRef.current = next;
      setSize(next);
    };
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
    const handleLunge = (event: Event) => {
      const detail = (event as CustomEvent<{ attackerId?: string; targetId?: string; hit?: boolean }>).detail;
      if (!detail?.attackerId || !detail.targetId) return;
      lungeRef.current = { attackerId: detail.attackerId, targetId: detail.targetId, hit: Boolean(detail.hit), start: performance.now() };
    };
    window.addEventListener("aq-combat-lunge", handleLunge as EventListener);
    return () => window.removeEventListener("aq-combat-lunge", handleLunge as EventListener);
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
      // hit-test e gestos sao tratados no host (DOM), nao no Pixi —
      // assim a inclinacao 3D da mesa nao quebra o clique/arraste.
      app.stage.eventMode = "none";
      Object.assign(app.canvas.style, {
        position: "absolute",
        inset: "0",
        zIndex: "5",
        width: "100%",
        height: "100%",
        touchAction: "none",
        pointerEvents: "none",
      });
      (boardPlaneRef.current ?? hostRef.current).appendChild(app.canvas);

      const world = new PIXI.Container();
      const grid = new PIXI.Graphics();
      const tokenLayer = new PIXI.Container();
      const fogLayer = new PIXI.Graphics();
      const measureLayer = new PIXI.Graphics();
      const fxLayer = new PIXI.Graphics(); // impactos de combate (mundo)
      const atmosphere = new PIXI.Container(); // tela cheia, acima do mundo
      tokenLayer.sortableChildren = true;
      world.addChild(grid, tokenLayer, fogLayer, measureLayer, fxLayer);
      app.stage.addChild(world);
      app.stage.addChild(atmosphere);
      appRef.current = app;
      worldRef.current = world;
      gridRef.current = grid;
      tokenLayerRef.current = tokenLayer;
      fogLayerRef.current = fogLayer;
      measureLayerRef.current = measureLayer;
      fxLayerRef.current = fxLayer;
      atmosphereLayerRef.current = atmosphere;

      // ── TICKER UNIFICADO: dono unico de toda a animacao por frame ───────
      app.ticker.add((ticker: any) => {
        const dragging = dragRef.current != null;
        const cam = renderCamRef.current;
        const target = targetCamRef.current;
        const dt = Math.min(2.5, (ticker?.deltaTime ?? 1));

        // inercia: empurra o alvo quando ha velocidade residual (pos-fling)
        const vel = camVelRef.current;
        if (!dragging && (Math.abs(vel.x) > 0.01 || Math.abs(vel.y) > 0.01)) {
          target.x += vel.x * dt;
          target.y += vel.y * dt;
          vel.x *= 0.9;
          vel.y *= 0.9;
          if (Math.abs(vel.x) < 0.01) vel.x = 0;
          if (Math.abs(vel.y) < 0.01) vel.y = 0;
        }

        // renderCam persegue o alvo (suavizacao critica, snappy mas fluida)
        const k = dragging ? 0.5 : 0.2;
        cam.x += (target.x - cam.x) * k * dt;
        cam.y += (target.y - cam.y) * k * dt;
        cam.zoom += (target.zoom - cam.zoom) * Math.min(1, 0.28 * dt);
        if (Math.abs(cam.x - target.x) < 0.05) cam.x = target.x;
        if (Math.abs(cam.y - target.y) < 0.05) cam.y = target.y;
        if (Math.abs(cam.zoom - target.zoom) < 0.0005) cam.zoom = target.zoom;

        const z = cam.zoom;
        world.position.set(-cam.x * z, -cam.y * z);
        world.scale.set(z);

        // ── grid: redesenha so quando a origem em celulas muda ────────────
        const gp = gridParamsRef.current;
        if (gp.show) {
          const gs = gp.size;
          const ox = Math.floor(cam.x / gs);
          const oy = Math.floor(cam.y / gs);
          const sig = `${ox},${oy},${z.toFixed(2)},${gs},${gp.opacity}`;
          if (sig !== gridOriginRef.current) {
            gridOriginRef.current = sig;
            grid.clear();
            const startX = ox * gs - gs * 2;
            const startY = oy * gs - gs * 2;
            const endX = cam.x + sizeRef.current.width / z + gs * 2;
            const endY = cam.y + sizeRef.current.height / z + gs * 2;
            for (let x = startX; x <= endX; x += gs) { grid.moveTo(x, startY); grid.lineTo(x, endY); }
            for (let y = startY; y <= endY; y += gs) { grid.moveTo(startX, y); grid.lineTo(endX, y); }
            grid.stroke({ width: 1 / z, color: 0xc2cede, alpha: gp.opacity });
          }
        } else if (gridOriginRef.current !== "off") {
          grid.clear();
          gridOriginRef.current = "off";
        }

        // ── projecao 2.5D: chao (mapa/grid no canvas) inclina via CSS;
        //    sprites/labels billboardam na posicao projetada (estilo TaleSpire)
        const persp = perspRef.current;
        const Wp = sizeRef.current.width;
        const Hp = sizeRef.current.height;
        const cxp = Wp / 2;
        const cyp = Hp / 2;
        const radTheta = (PERSPECTIVE_ANGLE * Math.PI) / 180;
        const sinT = Math.sin(radTheta);
        const cosT = Math.cos(radTheta);
        const project = (fx: number, fy: number) => {
          if (!persp) return { x: fx, y: fy, k: 1 };
          const u = fx - cxp;
          const v = fy - cyp;
          const denom = PERSPECTIVE_PX - v * sinT;
          const k = denom > 1 ? PERSPECTIVE_PX / denom : 1;
          return { x: cxp + u * k, y: cyp + v * cosT * k, k };
        };

        // ── combate in-world: avanço do atacante + impacto no alvo ─────────
        const lunge = lungeRef.current;
        let lungeP = 1;
        if (lunge) {
          lungeP = (performance.now() - lunge.start) / 540;
          if (lungeP >= 1) lungeRef.current = null;
        }

        // ── tokens: anima posicao (glide remoto) + idle ───────────────────
        const t = performance.now() / 1000;
        const anim = tokenAnimRef.current;
        const dragPos = dragTokenPosRef.current;
        for (const token of latestTokensRef.current) {
          const tx = dragPos && dragPos.id === token.id ? dragPos.x : token.x;
          const ty = dragPos && dragPos.id === token.id ? dragPos.y : token.y;
          let a = anim.get(token.id);
          if (!a) { a = { x: tx, y: ty }; anim.set(token.id, a); }
          if (dragPos && dragPos.id === token.id) { a.x = tx; a.y = ty; }
          else { a.x += (tx - a.x) * Math.min(1, 0.28 * dt); a.y += (ty - a.y) * Math.min(1, 0.28 * dt); }

          // posicao renderizada = anim + (avanço de combate, se for o atacante)
          let rx = a.x;
          let ry = a.y;
          let scaleBoost = 0;
          if (lunge && lungeP < 1) {
            if (token.id === lunge.attackerId) {
              const tgt = anim.get(lunge.targetId);
              if (tgt) {
                const dx = tgt.x - a.x;
                const dy = tgt.y - a.y;
                const dist = Math.hypot(dx, dy) || 1;
                const reach = Math.min(dist * 0.62, Math.max(0, dist - 46));
                const k = Math.sin(Math.PI * lungeP);
                rx = a.x + (dx / dist) * reach * k;
                ry = a.y + (dy / dist) * reach * k;
              }
            }
            if (token.id === lunge.targetId && lunge.hit && lungeP > 0.45 && lungeP < 0.92) {
              scaleBoost = Math.sin(((lungeP - 0.45) / 0.47) * Math.PI) * 0.22;
            }
          }

          const wrapper = pixiWrapperRefs.current.get(token.id);
          if (wrapper) {
            wrapper.x = rx;
            wrapper.y = ry;
            const breathe = wrapper.__idle ? (Math.sin(t * 1.4 + (wrapper.__phase ?? 0)) * 0.5 + 0.5) * 0.04 : 0;
            wrapper.scale.set(1 + breathe + scaleBoost);
          }
          const div = overlayDivRefs.current.get(token.id);
          const meta = overlayMetaRef.current.get(token.id);
          if (div && meta) {
            const pr = project((rx - cam.x) * z, (ry - cam.y) * z);
            const s = z * pr.k * (1 + scaleBoost);
            const left = pr.x - (meta.width * s) / 2;
            const top = pr.y - meta.height * s * meta.yAnchor;
            div.style.transform = `translate3d(${left}px,${top}px,0) scale(${s})`;
          }
        }

        // anel de impacto no alvo (coordenadas-mundo, acompanha a mesa)
        const fxg = fxLayerRef.current;
        if (fxg) {
          fxg.clear();
          if (lunge && lunge.hit && lungeP > 0.4 && lungeP < 1) {
            const tgt = anim.get(lunge.targetId);
            if (tgt) {
              const prog = (lungeP - 0.4) / 0.6;
              fxg.circle(tgt.x, tgt.y, 18 + prog * 76).stroke({ width: 5 * (1 - prog), color: 0xffe0a0, alpha: 0.85 * (1 - prog) });
            }
          }
        }

        // ── mapa (div DOM) ────────────────────────────────────────────────
        const frame = mapFrameRef.current;
        const mapDiv = mapDivRef.current;
        if (frame && mapDiv) {
          mapDiv.style.width = `${frame.width * z}px`;
          mapDiv.style.height = `${frame.height * z}px`;
          mapDiv.style.transformOrigin = "0 0";
          mapDiv.style.transform = `translate3d(${(frame.x - cam.x) * z}px,${(frame.y - cam.y) * z}px,0)`;
        }

        // ── FX transitorios billboard na posicao projetada ───────────────
        for (const ping of mapPingsRef.current) {
          const el = pingElRefs.current.get(ping.id);
          if (el) { const pr = project((ping.x - cam.x) * z, (ping.y - cam.y) * z); el.style.left = `${pr.x}px`; el.style.top = `${pr.y}px`; }
        }
        for (const fl of floatersRef.current) {
          const el = floaterElRefs.current.get(fl.key);
          const a = anim.get(fl.tokenId);
          if (el && a) { const pr = project((a.x - cam.x) * z, (a.y - cam.y) * z); el.style.left = `${pr.x}px`; el.style.top = `${pr.y - 44}px`; }
        }
        const ml = measureLineRef.current;
        if (ml && measureElRef.current) {
          const pr = project((ml.end.x - cam.x) * z, (ml.end.y - cam.y) * z);
          measureElRef.current.style.left = `${pr.x}px`;
          measureElRef.current.style.top = `${pr.y - 44}px`;
        }

        // ── escuridao dinamica: trevas com pocas de luz nos personagens ───
        const lightEl = lightingRef.current;
        if (lightEl) {
          if (!darknessRef.current) {
            if (lightEl.style.opacity !== "0") {
              lightEl.style.opacity = "0";
              lightEl.style.maskImage = "none";
              (lightEl.style as any).webkitMaskImage = "none";
            }
          } else {
            lightEl.style.opacity = canEditScene ? "0.58" : "0.95";
            const toks = latestTokensRef.current;
            if (toks.length) {
              let mask = "";
              for (const token of toks) {
                if (token.visible_to_players === false && !canEditScene) continue;
                const a = anim.get(token.id) ?? { x: token.x, y: token.y };
                const pr = project((a.x - cam.x) * z, (a.y - cam.y) * z);
                const R = Math.max(40, resolveTokenSize(token, sizeRef.current.width) * 2.7 * z * pr.k);
                mask += `${mask ? "," : ""}radial-gradient(circle ${R.toFixed(0)}px at ${pr.x.toFixed(0)}px ${pr.y.toFixed(0)}px, transparent 0%, transparent 54%, black 100%)`;
              }
              lightEl.style.maskImage = mask || "none";
              (lightEl.style as any).webkitMaskImage = mask || "none";
              (lightEl.style as any).maskComposite = "intersect";
              (lightEl.style as any).webkitMaskComposite = "source-in";
            } else {
              lightEl.style.maskImage = "none";
              (lightEl.style as any).webkitMaskImage = "none";
            }
          }
        }

        // ── atmosfera (particulas em tela cheia) ──────────────────────────
        const parts = particlesRef.current;
        if (parts.length) {
          const W = sizeRef.current.width;
          const H = sizeRef.current.height;
          for (const p of parts) {
            p.s.x += p.vx * dt + Math.sin(t * 0.6 + p.phase) * p.sway * dt;
            p.s.y += p.vy * dt;
            p.s.rotation += p.spin * dt;
            p.s.alpha = p.baseAlpha * (0.65 + 0.35 * Math.sin(t * 1.2 + p.phase));
            if (p.s.y > H + 20) { p.s.y = -20; p.s.x = Math.random() * W; }
            else if (p.s.y < -20) { p.s.y = H + 20; p.s.x = Math.random() * W; }
            if (p.s.x > W + 20) p.s.x = -20;
            else if (p.s.x < -20) p.s.x = W + 20;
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
      setCanvasError("Mapa encontrado, mas a imagem não abriu. Reenvie o arquivo no bucket publico de mapas.");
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
        setCanvasError("Não foi possível carregar tokens desta cena.");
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

  useEffect(() => {
    return () => {
      if (mapRafRef.current != null) cancelAnimationFrame(mapRafRef.current);
    };
  }, []);

  // o zoom ancora no ponto da tela; o ticker interpola ate o alvo.
  const zoomAt = useCallback(
    (screenPoint: Point, targetZoom: number, baseCamera?: Camera, baseScreenPoint?: Point) => {
      const base = baseCamera ?? targetCamRef.current;
      const anchor = baseScreenPoint ?? screenPoint;
      const nextZoom = clamp(targetZoom, 0.35, 3.6);
      const world = { x: base.x + anchor.x / base.zoom, y: base.y + anchor.y / base.zoom };
      setCameraTarget({ x: world.x - screenPoint.x / nextZoom, y: world.y - screenPoint.y / nextZoom, zoom: nextZoom });
    },
    [setCameraTarget],
  );

  const pointerFromEvent = (event: PointerEvent): Point => {
    const rect = hostRef.current?.getBoundingClientRect();
    const raw = { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
    if (!perspRef.current) return raw;
    // inverso da projecao 2.5D: tela inclinada -> plano achatado
    const W = sizeRef.current.width;
    const H = sizeRef.current.height;
    const radTheta = (PERSPECTIVE_ANGLE * Math.PI) / 180;
    const sx = raw.x - W / 2;
    const sy = raw.y - H / 2;
    const k = 1 + (sy * Math.tan(radTheta)) / PERSPECTIVE_PX;
    if (Math.abs(k) < 0.0001) return raw;
    return { x: W / 2 + sx / k, y: H / 2 + sy / (Math.cos(radTheta) * k) };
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

  // ── nevoa revela ao andar: personagens de jogador abrem a nevoa em volta ──
  const [autoReveal, setAutoReveal] = useState(true);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(FOG_REVEAL_KEY);
      if (raw !== null) setAutoReveal(raw === "1");
    } catch {
      /* storage indisponivel: mantem padrao */
    }
  }, []);
  const toggleAutoReveal = useCallback(() => {
    setAutoReveal((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(FOG_REVEAL_KEY, next ? "1" : "0");
      } catch {
        /* ignora */
      }
      return next;
    });
  }, []);

  useEffect(() => {
    // so o mestre escreve a nevoa; jogadores recebem pelo realtime
    if (!canEditScene || !autoReveal || fogMapRef.current.size === 0) return;
    const gs = scenePreferences.gridSize || 50;
    const radius = FOG_REVEAL_RADIUS;
    const next = new Set(fogMapRef.current);
    let changed = false;
    tokens.forEach((token) => {
      if (!token.ficha_id || token.visible_to_players === false) return;
      const cx = Math.floor(token.x / gs);
      const cy = Math.floor(token.y / gs);
      const r = Math.ceil(radius);
      for (let dx = -r; dx <= r; dx += 1) {
        for (let dy = -r; dy <= r; dy += 1) {
          if (dx * dx + dy * dy > radius * radius) continue;
          if (next.delete(`${cx + dx},${cy + dy}`)) changed = true;
        }
      }
    });
    if (!changed) return;
    fogMapRef.current = next;
    setFogMap(next);
    persistFog();
  }, [autoReveal, canEditScene, persistFog, scenePreferences.gridSize, tokens]);

  const updatePinchIfNeeded = (nextPointers: Map<number, Point>) => {
    if (nextPointers.size < 2) return false;
    const [a, b] = [...nextPointers.values()];
    const nextCenter = center(a, b);
    const nextDistance = distance(a, b);
    if (dragRef.current?.type !== "pinch") {
      dragRef.current = { type: "pinch", center: nextCenter, distance: nextDistance, camera: { ...targetCamRef.current } };
      return true;
    }
    const factor = nextDistance / Math.max(1, dragRef.current.distance);
    zoomAt(nextCenter, dragRef.current.camera.zoom * factor, dragRef.current.camera, dragRef.current.center);
    return true;
  };

  // hit-test em espaco-mundo (independe da inclinacao 3D), do topo para baixo
  const hitTokenAt = (worldPoint: Point): Token | null => {
    const list = latestTokensRef.current;
    let best: Token | null = null;
    let bestZ = -Infinity;
    for (const token of list) {
      const a = tokenAnimRef.current.get(token.id) ?? { x: token.x, y: token.y };
      const radius = resolveTokenSize(token, sizeRef.current.width) * 0.52;
      if (Math.hypot(worldPoint.x - a.x, worldPoint.y - a.y) <= radius) {
        const zi = token.z_index ?? 0;
        if (zi >= bestZ) { bestZ = zi; best = token; }
      }
    }
    return best;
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
    const startPan = () => {
      camVelRef.current = { x: 0, y: 0 };
      panSampleRef.current = { x: targetCamRef.current.x, y: targetCamRef.current.y, t: performance.now() };
      dragRef.current = { type: "camera", startPointer: point, startCamera: { ...targetCamRef.current } };
    };

    if (scenePreferences.toolMode === "pan") {
      startPan();
      onSelectToken(null);
      return;
    }

    if (scenePreferences.toolMode === "select") {
      const token = hitTokenAt(screenToWorld(point));
      if (token) {
        // tocar = selecionar (no pointerUp); arrastar = mover. NAO abre a ficha no toque.
        dragRef.current = { type: "token", tokenId: token.id, startPointer: point, startToken: { x: token.x, y: token.y }, moved: false };
      } else {
        // arrastar o vazio no modo selecao = pan da camera (otimo no touch)
        onSelectToken(null);
        startPan();
      }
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
      // limiar: so vira "arrasto" depois de mover ~9px — um toque curto continua sendo seleção
      const moveDist = Math.hypot(point.x - drag.startPointer.x, point.y - drag.startPointer.y);
      if (!drag.moved && moveDist < 9) return;
      const z = renderCamRef.current.zoom;
      const next = snapPoint(
        {
          x: drag.startToken.x + (point.x - drag.startPointer.x) / z,
          y: drag.startToken.y + (point.y - drag.startPointer.y) / z,
        },
        scenePreferences,
      );
      dragRef.current = { ...drag, moved: true, lastPoint: next };
      // o ticker posiciona via dragTokenPosRef; sem re-render React por frame
      dragTokenPosRef.current = { id: drag.tokenId, x: next.x, y: next.y };
      return;
    }
    if (drag.type === "camera") {
      const z = drag.startCamera.zoom;
      const nx = drag.startCamera.x - (point.x - drag.startPointer.x) / z;
      const ny = drag.startCamera.y - (point.y - drag.startPointer.y) / z;
      const prev = panSampleRef.current;
      const now = performance.now();
      if (prev) {
        const dtms = Math.max(8, now - prev.t);
        // velocidade em unidades-mundo por frame (~16ms) para a inercia
        camVelRef.current = { x: ((nx - prev.x) / dtms) * 16, y: ((ny - prev.y) / dtms) * 16 };
      }
      panSampleRef.current = { x: nx, y: ny, t: now };
      setCameraTarget({ x: nx, y: ny, zoom: drag.startCamera.zoom });
      return;
    }
    if (drag.type === "map") {
      const z = renderCamRef.current.zoom;
      pendingMapOffsetRef.current = {
        x: Math.round(drag.startOffset.x + (point.x - drag.startPointer.x) / z),
        y: Math.round(drag.startOffset.y + (point.y - drag.startPointer.y) / z),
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
        const anim = tokenAnimRef.current.get(drag.tokenId);
        if (anim) { anim.x = finalPoint.x; anim.y = finalPoint.y; } // sem glide no próprio arrasto
        setTokens((current) => current.map((entry) => (entry.id === drag.tokenId ? { ...entry, ...finalPoint } : entry)));
        void persistToken(drag.tokenId, finalPoint);
      }
      dragTokenPosRef.current = null;
      if (token && !drag.moved) onSelectToken(selectedTokenId === token.id ? null : token);
    }
    if (drag?.type === "measure") {
      // keep line visible briefly then clear
      setTimeout(() => setMeasureLine(null), 2400);
    }
    if (pointersRef.current.size === 0) dragRef.current = null;
  };

  // nevoa em coordenadas-mundo (acompanha o world automaticamente); redesenha so quando muda
  useEffect(() => {
    const fogLayer = fogLayerRef.current;
    if (!fogLayer) return;
    fogLayer.clear();
    if (fogMap.size > 0) {
      const gs = scenePreferences.gridSize || 50;
      const fogAlpha = canEditScene ? 0.55 : 0.94;
      fogMap.forEach((key) => {
        const [gx, gy] = key.split(",").map(Number);
        fogLayer.rect(gx * gs, gy * gs, gs, gs).fill({ color: 0x02080e, alpha: fogAlpha });
      });
    }
  }, [canEditScene, fogMap, scenePreferences.gridSize]);

  // ── atmosfera: (re)cria particulas quando o preset ou o tamanho mudam ──
  useEffect(() => {
    const PIXI = pixiRef.current;
    const layer = atmosphereLayerRef.current;
    if (!PIXI || !layer) return;

    layer.removeChildren();
    particlesRef.current = [];

    const preset = scenePreferences.ambiance;
    if (preset === "none") return;

    const W = Math.max(1, size.width);
    const H = Math.max(1, size.height);
    const area = W * H;

    type Spec = { count: number; color: number; rMin: number; rMax: number; vyMin: number; vyMax: number; vx: number; sway: number; alpha: number; blur?: boolean };
    const specs: Record<Exclude<AmbiancePreset, "none">, Spec> = {
      dust:   { count: Math.round(area / 26000), color: 0xd9e6ff, rMin: 0.6, rMax: 1.8, vyMin: -0.05, vyMax: 0.12, vx: 0.08, sway: 0.5, alpha: 0.35 },
      embers: { count: Math.round(area / 30000), color: 0xff9d4a, rMin: 0.8, rMax: 2.2, vyMin: -0.9, vyMax: -0.35, vx: 0.06, sway: 0.7, alpha: 0.7 },
      snow:   { count: Math.round(area / 14000), color: 0xeaf2ff, rMin: 1.0, rMax: 2.8, vyMin: 0.4, vyMax: 1.1, vx: 0.05, sway: 0.9, alpha: 0.85 },
      arcane: { count: Math.round(area / 30000), color: 0x8ab8ff, rMin: 1.0, rMax: 2.6, vyMin: -0.5, vyMax: -0.15, vx: 0.05, sway: 0.8, alpha: 0.6 },
      rain:   { count: Math.round(area / 9000), color: 0x9fc0ff, rMin: 0.5, rMax: 1.0, vyMin: 6.5, vyMax: 9.5, vx: -0.6, sway: 0.05, alpha: 0.45 },
    };
    const spec = specs[preset];
    const count = clamp(spec.count, 14, 220);

    for (let i = 0; i < count; i += 1) {
      const g = new PIXI.Graphics();
      const r = spec.rMin + Math.random() * (spec.rMax - spec.rMin);
      if (preset === "rain") {
        g.rect(-r * 0.5, -r * 5, r, r * 10).fill({ color: spec.color, alpha: 1 });
      } else {
        g.circle(0, 0, r).fill({ color: spec.color, alpha: 1 });
      }
      g.x = Math.random() * W;
      g.y = Math.random() * H;
      const baseAlpha = spec.alpha * (0.5 + Math.random() * 0.5);
      g.alpha = baseAlpha;
      layer.addChild(g);
      particlesRef.current.push({
        s: g,
        vx: spec.vx * (0.4 + Math.random()) * (Math.random() < 0.5 ? -1 : 1) + (preset === "rain" ? spec.vx : 0),
        vy: spec.vyMin + Math.random() * (spec.vyMax - spec.vyMin),
        sway: spec.sway * (0.5 + Math.random()),
        phase: Math.random() * Math.PI * 2,
        baseAlpha,
        spin: preset === "rain" ? 0 : (Math.random() - 0.5) * 0.02,
      });
    }
  }, [scenePreferences.ambiance, size.width, size.height]);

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
      wrapper.eventMode = "none"; // input tratado no host (DOM)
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
        ring.circle(0, 0, tokenPx * 0.52).stroke({ color: 0x8ab8ff, alpha: 0.34, width: 7 });
        ring.circle(0, 0, tokenPx * 0.6).stroke({ color: 0x8ab8ff, alpha: 0.12, width: 12 });
      }
      ring.circle(0, 0, tokenPx * 0.45).fill({ color: isSelected ? 0x8ab8ff : 0x060b18, alpha: imageUrl ? (isSelected ? 0.2 : 0.08) : isSelected ? 0.42 : 0.78 });
      ring.circle(0, 0, tokenPx * 0.41).stroke({ color: token.visible_to_players === false ? 0xf59e0b : 0x8ab8ff, alpha: isSelected ? 1 : 0.55, width: 3 });
      wrapper.addChild(ring);

      if (!imageUrl) {
        const body = new PIXI.Graphics();
        body.circle(0, 0, tokenPx * 0.38).fill({ color: Number.parseInt((token.cor || "#8ab8ff").replace("#", ""), 16) || 0x8ab8ff, alpha: 0.94 });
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
        .fill({ color: 0x060b18, alpha: 0.74 })
        .stroke({ color: isSelected ? 0x8ab8ff : 0xffffff, alpha: isSelected ? 0.45 : 0.1, width: 1 });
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

    // limpa posicoes animadas de tokens que sairam da cena
    const liveIds = new Set(tokens.map((token) => token.id));
    for (const id of Array.from(tokenAnimRef.current.keys())) {
      if (!liveIds.has(id)) tokenAnimRef.current.delete(id);
    }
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
      className="fixed inset-0 overflow-hidden touch-none select-none bg-[#03060e]"
      style={{
        cursor: scenePreferences.toolMode === "fog" ? "crosshair" : scenePreferences.toolMode === "measure" ? "crosshair" : "default",
        background:
          "radial-gradient(ellipse 120% 70% at 50% 118%, rgba(70,90,120,0.10), transparent 60%)," +
          "radial-gradient(circle at 50% 38%, #141a24 0%, #0a0e16 58%, #05070c 100%)",
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={(event) => {
        event.preventDefault();
        zoomAt({ x: event.clientX, y: event.clientY }, targetCamRef.current.zoom * (event.deltaY > 0 ? 0.9 : 1.1));
      }}
    >
      {/* plano da mesa (chao): mapa + grid/canvas Pixi — inclina em 3D */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{ perspective: perspective ? `${PERSPECTIVE_PX}px` : undefined, perspectiveOrigin: "50% 50%" }}
      >
        <div
          ref={boardPlaneRef}
          className="pointer-events-none absolute inset-0"
          style={{ transformOrigin: "50% 50%", transition: "transform 260ms ease" }}
        >
          {!mapaUrl ? (
            <div className="aq-board-atmosphere pointer-events-none absolute inset-0" aria-hidden="true">
              <div className="aq-board-aura" />
              <div className="aq-board-aura aq-board-aura-2" />
            </div>
          ) : null}
          {mapaUrl ? (
            <div
              ref={mapDivRef}
              className="aq-map-board pointer-events-none absolute left-0 top-0"
              aria-hidden="true"
              style={{ zIndex: 1 }}
            >
              <img src={mapaUrl} alt="" className="h-full w-full max-w-none object-fill opacity-95" />
              <div className="aq-map-depth" />
            </div>
          ) : null}
          {/* o canvas Pixi (grid, fog, aneis dos tokens) e anexado aqui */}
        </div>
      </div>

      {/* escuridao dinamica (poças de luz nos personagens) */}
      <div
        ref={lightingRef}
        className="pointer-events-none fixed inset-0 z-[9]"
        aria-hidden="true"
        style={{ opacity: 0, background: "radial-gradient(circle at 50% 40%, #050b1a, #02050d)", transition: "opacity 500ms ease" }}
      />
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

      {/* map pings (posicionados pelo ticker) */}
      {mapPings.map((ping) => (
        <div
          key={ping.id}
          ref={(el) => { if (el) pingElRefs.current.set(ping.id, el); else pingElRefs.current.delete(ping.id); }}
          className="aq-map-ping pointer-events-none absolute z-[58]"
        >
          <span className="aq-map-ping-ring" />
          <span className="aq-map-ping-ring aq-map-ping-ring-2" />
          <span className="aq-map-ping-core" />
          {ping.author ? <span className="aq-map-ping-author">{ping.author}</span> : null}
        </div>
      ))}

      {/* floating combat numbers (posicionados pelo ticker) */}
      {combatFloaters.map((floater) => (
        <div
          key={floater.key}
          ref={(el) => { if (el) floaterElRefs.current.set(floater.key, el); else floaterElRefs.current.delete(floater.key); }}
          className="aq-float-dmg pointer-events-none absolute z-[60]"
          data-tone={floater.tone}
        >
          {floater.text}
        </div>
      ))}

      {/* measure distance DOM label (posicionado pelo ticker) */}
      {measureLine && measureDistanceLabel && (
        <div
          ref={measureElRef}
          className="pointer-events-none absolute z-50 rounded-2xl border border-yellow-400/40 bg-[#060b18]/90 px-3 py-1.5 text-center backdrop-blur-sm"
          style={{ transform: "translateX(-50%)" }}
        >
          <div className="text-sm font-black text-yellow-300">{measureDistanceLabel.meters}m</div>
          <div className="text-[9px] font-bold uppercase tracking-widest text-yellow-500/70">{measureDistanceLabel.cells} quadrados</div>
        </div>
      )}

      {/* fog mode overlay hint */}
      {scenePreferences.toolMode === "fog" && (
        <div className="fixed bottom-24 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-2xl border border-[#8ab8ff]/16 bg-[#060b18]/88 px-4 py-2 backdrop-blur-md">
          <div className="text-[10px] font-black uppercase tracking-widest text-white/60">
            Arraste para cobrir · toque em célula coberta para revelar
          </div>
          {canEditScene ? (
            <button
              type="button"
              onClick={toggleAutoReveal}
              aria-pressed={autoReveal}
              title="Personagens de jogador revelam a névoa ao andar"
              className={`flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] transition active:scale-95 ${autoReveal ? "border-[#8ab8ff]/55 bg-[#8ab8ff]/18 text-[#cfe0ff]" : "border-white/12 text-white/50 hover:text-white/80"}`}
            >
              {autoReveal ? <Eye size={12} /> : <EyeOff size={12} />}
              Revelar ao andar
            </button>
          ) : null}
        </div>
      )}

      <div className="pointer-events-none fixed inset-0 z-10 bg-[radial-gradient(ellipse_at_center,transparent_60%,rgba(2,4,9,0.42)_100%)]" />
      <div className="fixed right-2 top-[120px] z-40 flex items-center gap-1 rounded-full border border-[#8ab8ff]/16 bg-[#060b18]/82 px-1.5 py-1 shadow-[0_10px_34px_rgba(0,0,0,0.4)] backdrop-blur-xl md:right-4 md:top-[4.6rem] md:gap-1.5 md:px-2 md:py-1.5">
        <button className="rounded-full border border-[#8ab8ff]/18 bg-gradient-to-b from-[#26385c]/80 to-[#0d1628]/80 p-2 text-white shadow-[inset_0_1px_0_rgba(206,224,255,0.12)] transition hover:border-[#8ab8ff]/45 active:scale-90 md:p-2.5" onClick={() => zoomAt({ x: size.width / 2, y: size.height / 2 }, targetCamRef.current.zoom * 1.12)} aria-label="Aproximar">
          <Plus size={14} />
        </button>
        <button className="rounded-full border border-[#8ab8ff]/18 bg-gradient-to-b from-[#26385c]/80 to-[#0d1628]/80 p-2 text-white shadow-[inset_0_1px_0_rgba(206,224,255,0.12)] transition hover:border-[#8ab8ff]/45 active:scale-90 md:p-2.5" onClick={() => zoomAt({ x: size.width / 2, y: size.height / 2 }, targetCamRef.current.zoom * 0.88)} aria-label="Afastar">
          <Minus size={14} />
        </button>
        <button className="hidden rounded-full border border-[#8ab8ff]/18 bg-gradient-to-b from-[#26385c]/80 to-[#0d1628]/80 p-2 text-white shadow-[inset_0_1px_0_rgba(206,224,255,0.12)] transition hover:border-[#8ab8ff]/45 active:scale-90 md:inline-flex md:p-2.5" onClick={() => { camVelRef.current = { x: 0, y: 0 }; setCameraTarget({ ...DEFAULT_CAMERA }); }} aria-label="Resetar câmera">
          <RotateCcw size={14} />
        </button>
        <button
          className={`rounded-full border p-2 transition md:p-2.5 ${perspective ? "border-[#8ab8ff]/60 bg-[#8ab8ff]/20 text-[#cfe0ff]" : "border-[#8ab8ff]/18 bg-gradient-to-b from-[#26385c]/80 to-[#0d1628]/80 text-white shadow-[inset_0_1px_0_rgba(206,224,255,0.12)] hover:border-[#8ab8ff]/45 active:scale-90"}`}
          onClick={() => setPerspective((v) => !v)}
          aria-label="Alternar mesa 3D"
          aria-pressed={perspective}
          title="Mesa 3D (perspectiva)"
        >
          <Box size={14} />
        </button>
        <div className="px-1.5 text-right md:px-2">
          <div className="font-mono text-[10px] font-black tracking-[0.1em] text-white md:text-[11px]">{zoomPct}%</div>
          <div className="hidden text-[8px] uppercase tracking-[0.16em] text-slate-400 md:block">{statusText}</div>
        </div>
      </div>
      {mapaUrl && !mapSize && !canvasError ? (
        <div className="pointer-events-none fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full border border-[#8ab8ff]/20 bg-[#060b18]/85 px-4 py-2 text-center text-[10px] font-black uppercase tracking-[0.22em] text-[#a7c6ff] backdrop-blur-md">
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
