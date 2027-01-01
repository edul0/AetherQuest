"use client";

import { conditionName } from "@/src/lib/combatConditions";
import { ELEMENTS, isElementKey } from "@/src/lib/elements";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Box, Crosshair, DoorOpen, Eraser, Eye, EyeOff, Flame, Info, MapPin, Minus, Plus, RotateCcw, Skull, Trash2, Video, VideoOff, X, ScrollText, Swords, Sparkles } from "lucide-react";
import { playSfx } from "@/src/lib/sfx";
import { distanceToSegment, pointInPolygon, visibilityPolygon, type Wall } from "@/src/lib/visibility";
import { supabase, withFreshSession } from "@/src/lib/supabase";
import { AmbiancePreset, FichaVTTSnapshot, SceneViewPreferences, Token } from "@/src/lib/types";
import { useTokenFichaSync } from "@/src/lib/hooks/useTokenFichaSync";
import type { BoardHandout } from "./VTTCanvas";
import HandoutImg from "./HandoutImg";
import { removeBackground } from "@/src/lib/cutout";
import { createPace, savedResolution } from "@/src/lib/boardPace";
import { onResync } from "@/src/lib/resync";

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
  | { type: "wall"; start: Point; end: Point }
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
  canOpenFicha?: (fichaId: string) => boolean;
  salaId?: string;
  handouts?: unknown;
  onInspectHandout?: (handoutId: string) => void;
  boardHandouts?: BoardHandout[];
  onMoveBoardHandout?: (id: string, point: Point, done: boolean) => void;
  onPlaceHandout?: (handoutId: string, point: Point, meta?: { titulo?: string; visible?: boolean }) => void;
}

const DEFAULT_CAMERA: Camera = { x: 0, y: 0, zoom: 1 };
const PERSPECTIVE_ANGLE = 34; // inclinacao da mesa 3D (tabletop estilo TaleSpire/Ordem)
const PERSPECTIVE_PX = 1200; // distancia da camera (perspective CSS)
const FOG_REVEAL_KEY = "aq:fog-auto-reveal";
const FOG_REVEAL_RADIUS = 2.5;
const PERSP_KEY = "aq:tabletop-3d";
// O mapa vive em coordenadas fixas de mundo, iguais para todos os aparelhos.
// (antes ele se encaixava na tela de cada um e os tokens desalinhavam entre PC e celular)
const MAP_REF = { width: 1600, height: 900 };
const LIFT_PX = 26; // altura que a miniatura sobe quando e pega
const CAM_FOLLOW_KEY = "aq:cam-follow";

// luz que o token carrega, em casas: condicao "luz:N"; jogador = lanterna padrao
function tokenLightCells(token: Token) {
  const tag = tokenConditions(token).find((condition) => condition.startsWith("luz:"));
  if (tag) {
    const n = Number(tag.slice(4));
    return Number.isFinite(n) ? clamp(n, 0, 12) : 0;
  }
  return token.ficha_id ? 3.5 : 0;
}

const canVibrate = () => typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const center = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const METERS_PER_CELL = 1.5; // each grid cell = 1.5m by default
const CONDITION_HEX: Record<string, number> = {
  dead: 0xef4444, morto: 0xef4444,
  unconscious: 0x8e7c5d, inconsciente: 0x8e7c5d,
  poisoned: 0x22c55e, envenenado: 0x22c55e,
  burning: 0xf97316, queimando: 0xf97316,
  stunned: 0xf59e0b, atordoado: 0xf59e0b,
  prone: 0xa78bfa, caido: 0xa78bfa,
  blinded: 0x423845, cego: 0x423845,
  concentration: 0xe0b15a,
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

// estado vivo de cada miniatura (so no cliente; nao sincroniza)
type TokenAnim = {
  x: number;
  y: number;
  vx: number; // velocidade suavizada (mundo/frame)
  vy: number;
  lift: number; // 0 = no chao, 1 = erguido na mao
  squash: number; // impacto ao pousar (decai)
  facing: number; // -1..1, gira suave ao mudar de direcao
  facingTarget: number;
  walk: number; // fase do passo
  depthKey: string; // ultimo filtro aplicado (evita repintar todo frame)
  flash: number; // clarao de dano/cura (decai)
  flashTone: "damage" | "heal" | "miss";
  down: number; // 0 = de pe, 1 = tombado no chao
};

const DOWN_CONDITIONS = ["morto", "dead", "inconsciente", "unconscious", "caido", "prone"];

type DustPuff = { x: number; y: number; start: number; strength: number };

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
  canOpenFicha,
  onInspectHandout,
  boardHandouts = [],
  onMoveBoardHandout,
  onPlaceHandout,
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
  const overlayMetaRef = useRef(new Map<string, { width: number; height: number; yAnchor: number; downed: boolean; dead: boolean; zeroHp: boolean; standee: boolean; hidden: boolean; selected: boolean }>());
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
  const tokenAnimRef = useRef(new Map<string, TokenAnim>());
  const poseDivRefs = useRef(new Map<string, HTMLDivElement>());
  const mapLayerRef = useRef<any>(null);
  const mapTextureCacheRef = useRef(new Map<string, any>());
  const [pixiReady, setPixiReady] = useState(false);
  const [mapFallback, setMapFallback] = useState(false); // mapa sem CORS: cai pro <img> DOM
  const hoverTokenRef = useRef<string | null>(null);
  // token da vez no combate (vem da mesa por evento): ganha um aro dourado girando
  const turnTokenRef = useRef<string | null>(null);
  useEffect(() => {
    const onTurn = (event: Event) => {
      const id = (event as CustomEvent<{ tokenId?: string | null }>).detail?.tokenId;
      turnTokenRef.current = typeof id === "string" ? id : null;
    };
    window.addEventListener("aq-turn-token", onTurn);
    return () => window.removeEventListener("aq-turn-token", onTurn);
  }, []);
  const dustRef = useRef<DustPuff[]>([]);
  const framedCenaRef = useRef<string | null>(null);
  const dragTokenPosRef = useRef<{ id: string; x: number; y: number } | null>(null);
  const gridParamsRef = useRef({ show: true, size: 50, opacity: 0.12 });
  const gridOriginRef = useRef<string>("");
  const atmosphereLayerRef = useRef<any>(null);
  const particlesRef = useRef<Array<{ s: any; vx: number; vy: number; sway: number; phase: number; baseAlpha: number; spin: number }>>([]);
  const ambianceRef = useRef<AmbiancePreset>("dust");
  const pingElRefs = useRef(new Map<string, HTMLDivElement>());
  // baloes de fala sobre os tokens (chat da mesa), posicionados pelo ticker
  const [speech, setSpeech] = useState<Array<{ id: string; tokenId: string; text: string }>>([]);
  const speechRef = useRef<Array<{ id: string; tokenId: string; text: string }>>([]);
  speechRef.current = speech;
  const speechElRefs = useRef(new Map<string, HTMLDivElement>());
  // circulo ritual no chao, sob quem conjurou (cor do elemento)
  const [rituals, setRituals] = useState<Array<{ id: string; tokenId: string; color: string; glow: string }>>([]);
  const ritualsRef = useRef<Array<{ id: string; tokenId: string; color: string; glow: string }>>([]);
  ritualsRef.current = rituals;
  const ritualElRefs = useRef(new Map<string, HTMLDivElement>());
  // tokens escondidos pelo escuro/linha de visao neste quadro (balao tambem some)
  const culledTokenIdsRef = useRef(new Set<string>());
  // papeis (arquivos da mesa) presos no mapa: posicionados pelo ticker como os pings
  const placeHandoutRef = useRef(onPlaceHandout);
  placeHandoutRef.current = onPlaceHandout;
  const paperElRefs = useRef(new Map<string, HTMLButtonElement>());
  const boardHandoutsRef = useRef<BoardHandout[]>([]);
  boardHandoutsRef.current = boardHandouts;
  const paperDragRef = useRef<{ id: string; pointerId: number; sx: number; sy: number; moved: boolean; pos: Point } | null>(null);
  const floaterElRefs = useRef(new Map<string, HTMLDivElement>());
  const measureElRef = useRef<HTMLDivElement | null>(null);
  const mapPingsRef = useRef<MapPing[]>([]);
  const floatersRef = useRef<CombatFloater[]>([]);
  const measureLineRef = useRef<{ start: Point; end: Point } | null>(null);
  const zoomPctRef = useRef(100);
  const sizeRef = useRef({ width: 1, height: 1 });
  const boardPlaneRef = useRef<HTMLDivElement | null>(null);
  const perspRef = useRef(false);
  const lightingRef = useRef<HTMLCanvasElement | null>(null);
  const darknessRef = useRef(false);
  // paredes / portas da cena (bloqueiam luz e visao)
  const [walls, setWalls] = useState<Wall[]>([]);
  const wallsRef = useRef<Wall[]>([]);
  const wallsVersionRef = useRef(0);
  const wallLayerRef = useRef<any>(null);
  const wallPersistTimerRef = useRef<number | null>(null);
  const wallPersistUnavailableRef = useRef(false);
  const visionCacheRef = useRef(new Map<string, { key: string; poly: Array<{ x: number; y: number }>; sx: number; sy: number; radius: number; dark: boolean; frame: number }>());
  const lightFrameRef = useRef(0);
  const [wallEraser, setWallEraser] = useState(false);
  const [playerPreview, setPlayerPreview] = useState(false);
  const playerPreviewRef = useRef(false);
  const fxLayerRef = useRef<any>(null);
  const lungeRef = useRef<{ attackerId: string; targetId: string; hit: boolean; start: number } | null>(null);

  const [tokens, setTokens] = useState<Token[]>([]);
  // jogador nunca guarda token oculto; o mestre ve tudo
  const visibleForMe = useCallback((token: Token) => canEditScene || token.visible_to_players !== false, [canEditScene]);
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

  // "por no mapa" (mestre): o papel cai no centro do que a camera esta mostrando
  useEffect(() => {
    const onPlace = (event: Event) => {
      const detail = (event as CustomEvent<{ handoutId?: string; titulo?: string; visible?: boolean }>).detail;
      const id = detail?.handoutId;
      if (!id || !placeHandoutRef.current) return;
      const center = screenToWorld({ x: sizeRef.current.width / 2, y: sizeRef.current.height / 2 });
      placeHandoutRef.current(id, center, { titulo: detail?.titulo, visible: detail?.visible });
    };
    window.addEventListener("aq:place-handout", onPlace);
    return () => window.removeEventListener("aq:place-handout", onPlace);
  }, [screenToWorld]);

  // a mesa pergunta onde a camera esta olhando (para por alguem na cena)
  useEffect(() => {
    const onAsk = (event: Event) => {
      (event as CustomEvent<{ reply?: (p: Point) => void }>).detail?.reply?.(screenToWorld({ x: sizeRef.current.width / 2, y: sizeRef.current.height / 2 }));
    };
    window.addEventListener("aq:view-center", onAsk);
    return () => window.removeEventListener("aq:view-center", onAsk);
  }, [screenToWorld]);

  const paceRef = useRef<ReturnType<typeof createPace> | null>(null);
  useEffect(() => {
    const wake = () => paceRef.current?.wake();
    window.addEventListener("pointerdown", wake, { passive: true });
    window.addEventListener("wheel", wake, { passive: true });
    window.addEventListener("keydown", wake);
    return () => {
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("wheel", wake);
      window.removeEventListener("keydown", wake);
    };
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
    const fitScale = Math.max(MAP_REF.width / mapSize.width, MAP_REF.height / mapSize.height);
    const scale = fitScale * scenePreferences.mapScale;
    const width = mapSize.width * scale;
    const height = mapSize.height * scale;
    return {
      x: (MAP_REF.width - width) / 2 + scenePreferences.mapOffsetX,
      y: (MAP_REF.height - height) / 2 + scenePreferences.mapOffsetY,
      width,
      height,
    };
  }, [mapSize, mapaUrl, scenePreferences.mapOffsetX, scenePreferences.mapOffsetY, scenePreferences.mapScale]);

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
        // quem escolheu manter o fundo na ficha ve a imagem inteira
        const cutout = ficha?.dados?.arte?.usar !== "original" && (shouldCutoutWhite(token, ficha) || mode === "standee");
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
          } satisfies React.CSSProperties,
          imgStyle: {
            border: mode === "standee" ? "none" : "2px solid rgba(224,177,90,0.55)",
            borderRadius: mode === "portrait" ? "9999px" : mode === "top" ? "30%" : "0px",
            objectFit: mode === "portrait" ? "cover" : "contain",
            objectPosition: mode === "standee" ? "center bottom" : "center center",
            backgroundColor: "transparent",
            filter: "none",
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
    tokenImageOverlays.forEach((overlay) => {
      const token = tokens.find((entry) => entry.id === overlay.id);
      const ficha = token?.ficha_id ? fichasMap[token.ficha_id] : null;
      const conds = token ? tokenConditions(token).map((c) => c.toLowerCase()) : [];
      const vida = ficha?.dados?.status?.vida;
      const hp = typeof token?.hp === "number" && typeof token?.max_hp === "number" && token.max_hp > 0 ? token.hp : vida?.max ? vida.atual : null;
      const dead = conds.includes("morto") || conds.includes("dead");
      map.set(overlay.id, {
        width: overlay.width,
        height: overlay.height,
        yAnchor: overlay.yAnchor,
        dead,
        // so deita quando derrubado de proposito (menu/condicao); PV 0 sozinho
        // nao deita: ficha nova costuma vir com vida 0 e o boneco ficaria no chao
        downed: dead || conds.some((c) => DOWN_CONDITIONS.includes(conditionName(c))),
        zeroHp: hp !== null && hp <= 0 && (vida?.max ?? token?.max_hp ?? 0) > 0,
        standee: overlay.mode === "standee",
        hidden: token?.visible_to_players === false,
        selected: selectedTokenId === overlay.id,
      });
    });
  }, [fichasMap, selectedTokenId, tokenImageOverlays, tokens]);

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

    // so fundo liso, que e rapido; cenario e tirado no envio da imagem, com o modelo
    Array.from(new Set(targets)).forEach((url) => {
      if (cutoutInflightRef.current.has(url)) return;
      cutoutInflightRef.current.add(url);
      void removeBackground(url, { ai: false }).then(({ blob }) => {
        cutoutInflightRef.current.delete(url);
        setCutoutImages((current) => ({ ...current, [url]: blob ? URL.createObjectURL(blob) : url }));
      });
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

  // ── paredes: carregadas da cena e sincronizadas (coluna opcional) ──────
  const applyWalls = useCallback((next: Wall[]) => {
    wallsRef.current = next;
    wallsVersionRef.current += 1;
    visionCacheRef.current.clear();
    setWalls(next);
  }, []);

  useEffect(() => {
    let active = true;
    applyWalls([]);
    void (async () => {
      const { data, error } = await supabase.from("cenas").select("walls").eq("id", cenaId).maybeSingle();
      // ferramenta de paredes removida: paredes antigas nao bloqueiam mais luz nem visao
      void data; void error;
    })();
    const channel = supabase
      .channel(`walls_sync_${cenaId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "cenas", filter: `id=eq.${cenaId}` }, (payload) => {
        if (canEditScene) return; // o mestre e a fonte da verdade
        const raw = (payload.new as { walls?: unknown })?.walls;
        void raw;
      })
      .subscribe();
    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [applyWalls, canEditScene, cenaId]);

  const updateWalls = useCallback(
    (next: Wall[]) => {
      applyWalls(next);
      if (!canEditScene || wallPersistUnavailableRef.current) return;
      if (wallPersistTimerRef.current) window.clearTimeout(wallPersistTimerRef.current);
      wallPersistTimerRef.current = window.setTimeout(async () => {
        const { error } = await withFreshSession(() => supabase.from("cenas").update({ walls: wallsRef.current }).eq("id", cenaId));
        if (error) {
          wallPersistUnavailableRef.current = true;
          console.warn("[PixiVTTCanvas] paredes nao persistidas (rode a migracao 20261210_scene_walls.sql):", error.message);
        }
      }, 500);
    },
    [applyWalls, canEditScene, cenaId],
  );

  useEffect(() => {
    playerPreviewRef.current = playerPreview;
  }, [playerPreview]);

  // desenho das paredes (mestre): parede = ouro; porta fechada = bronze; aberta = vao
  const drawWalls = useCallback((draft?: { start: Point; end: Point } | null) => {
    const layer = wallLayerRef.current;
    if (!layer) return;
    layer.clear();
    if (!canEditScene) return;
    const show = scenePreferences.toolMode === "walls";
    for (const w of wallsRef.current) {
      if (w.door) {
        const mx = (w.x1 + w.x2) / 2;
        const my = (w.y1 + w.y2) / 2;
        if (w.open) {
          layer.moveTo(w.x1, w.y1).lineTo(w.x1 + (mx - w.x1) * 0.25, w.y1 + (my - w.y1) * 0.25);
          layer.moveTo(w.x2, w.y2).lineTo(w.x2 + (mx - w.x2) * 0.25, w.y2 + (my - w.y2) * 0.25);
          layer.stroke({ width: 6, color: 0x7fd18b, alpha: show ? 0.9 : 0.35 });
        } else {
          layer.moveTo(w.x1, w.y1).lineTo(w.x2, w.y2).stroke({ width: 8, color: 0xb0662c, alpha: show ? 0.95 : 0.4 });
        }
        layer.circle(mx, my, 6).fill({ color: w.open ? 0x7fd18b : 0xf0c27a, alpha: show ? 1 : 0.4 });
      } else {
        layer.moveTo(w.x1, w.y1).lineTo(w.x2, w.y2).stroke({ width: 6, color: 0xe0b15a, alpha: show ? 0.9 : 0.3 });
      }
    }
    if (draft) {
      layer.moveTo(draft.start.x, draft.start.y).lineTo(draft.end.x, draft.end.y).stroke({ width: 6, color: 0xfff1c9, alpha: 0.8 });
      layer.circle(draft.start.x, draft.start.y, 7).fill({ color: 0xfff1c9, alpha: 0.9 });
      layer.circle(draft.end.x, draft.end.y, 7).fill({ color: 0xfff1c9, alpha: 0.9 });
    }
  }, [canEditScene, scenePreferences.toolMode]);

  useEffect(() => {
    drawWalls();
  }, [drawWalls, pixiReady, walls]);

  const snapWallPoint = (p: Point): Point => {
    const gs = scenePreferences.gridSize || 50;
    return scenePreferences.snapToGrid ? { x: Math.round(p.x / gs) * gs, y: Math.round(p.y / gs) * gs } : p;
  };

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
      playSfx("ping", { minGapMs: 120 });
      window.dispatchEvent(new CustomEvent("aq-camera-focus", { detail: { points: [{ x: detail.x, y: detail.y }], reason: "ping" } }));
      setMapPings((current) => [...current.filter((ping) => ping.id !== detail.id), detail]);
      window.setTimeout(() => {
        setMapPings((current) => current.filter((ping) => ping.id !== detail.id));
      }, 2400);
    };
    window.addEventListener("aq-map-ping", handleMapPing as EventListener);
    const handleSay = (event: Event) => {
      const d = (event as CustomEvent<{ tokenId?: unknown; text?: unknown }>).detail;
      if (!d || typeof d.tokenId !== "string" || typeof d.text !== "string") return;
      const tokenId = d.tokenId;
      const text = d.text.trim().slice(0, 140);
      if (!text || !latestTokensRef.current.some((t) => t.id === tokenId)) return;
      const id = `say-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      // um balao por token: a fala nova substitui a anterior
      setSpeech((cur) => [...cur.filter((b) => b.tokenId !== tokenId), { id, tokenId, text }].slice(-6));
      window.setTimeout(() => setSpeech((cur) => cur.filter((b) => b.id !== id)), Math.min(9000, 3500 + text.length * 45));
    };
    window.addEventListener("aq:token-say", handleSay);
    const handleRitual = (event: Event) => {
      const d = (event as CustomEvent<{ tokenId?: unknown; element?: unknown }>).detail;
      if (!d || typeof d.tokenId !== "string" || !latestTokensRef.current.some((t) => t.id === d.tokenId)) return;
      const el = isElementKey(d.element) ? ELEMENTS[d.element] : null;
      const id = `rit-${Date.now()}`;
      const tokenId = d.tokenId;
      setRituals((cur) => [...cur.filter((r) => r.tokenId !== tokenId), { id, tokenId, color: el?.color ?? "#e0b15a", glow: el?.glow ?? "rgba(224, 177, 90, 0.7)" }].slice(-4));
      window.setTimeout(() => setRituals((cur) => cur.filter((r) => r.id !== id)), 3200);
    };
    window.addEventListener("aq:token-ritual", handleRitual);
    return () => {
      window.removeEventListener("aq-map-ping", handleMapPing as EventListener);
      window.removeEventListener("aq:token-say", handleSay);
      window.removeEventListener("aq:token-ritual", handleRitual);
    };
  }, []);

  useEffect(() => {
    const handleCombatFloat = (event: Event) => {
      const detail = (event as CustomEvent<{ tokenId?: string; text?: string; tone?: CombatFloater["tone"] }>).detail;
      if (!detail?.tokenId || !detail.text) return;
      const floatToken = latestTokensRef.current.find((entry) => entry.id === detail.tokenId);
      if (floatToken?.visible_to_players === false && !canEditScene) return; // nao entrega posicao oculta
      const hitAnim = tokenAnimRef.current.get(detail.tokenId);
      if (hitAnim) {
        hitAnim.flash = 1;
        hitAnim.flashTone = detail.tone ?? "damage";
      }
      const key = `float-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setCombatFloaters((current) => [...current, { key, tokenId: detail.tokenId!, text: detail.text!, tone: detail.tone ?? "damage" }]);
      window.setTimeout(() => {
        setCombatFloaters((current) => current.filter((entry) => entry.key !== key));
      }, 1700);
    };
    window.addEventListener("aq-combat-float", handleCombatFloat as EventListener);
    return () => window.removeEventListener("aq-combat-float", handleCombatFloat as EventListener);
  }, [canEditScene]);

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
        // acima de 2x a suavizacao extra nao se ve, e custa caro em celular
        antialias: (window.devicePixelRatio || 1) < 2,
        autoDensity: true,
        // a mesa e inclinada em 3D por CSS: a perspectiva estica a parte de perto.
        // Renderiza acima da densidade da tela para o mapa continuar nitido ali
        // (limite de 2.5x e de ~10 MP para nao pesar em celular).
        resolution: (() => {
          const dpr = window.devicePixelRatio || 1;
          const host = hostRef.current!.getBoundingClientRect();
          const want = Math.min(dpr * 1.5, 2.5);
          const touch = window.matchMedia("(pointer: coarse)").matches;
          const budget = Math.sqrt((touch ? 2_600_000 : 8_000_000) / Math.max(1, host.width * host.height));
          const best = Math.max(1, Math.min(want, budget));
          // este aparelho ja mostrou ate onde aguenta
          return Math.min(best, savedResolution() ?? best);
        })(),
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
      const mapLayer = new PIXI.Container(); // chao: mapa com bordas dissolvendo no breu
      const grid = new PIXI.Graphics();
      const tokenLayer = new PIXI.Container();
      const fogLayer = new PIXI.Graphics();
      const measureLayer = new PIXI.Graphics();
      const wallLayer = new PIXI.Graphics(); // paredes/portas (so o mestre ve)
      const fxLayer = new PIXI.Graphics(); // impactos de combate (mundo)
      const atmosphere = new PIXI.Container(); // tela cheia, acima do mundo
      tokenLayer.sortableChildren = true;
      world.addChild(mapLayer, grid, wallLayer, tokenLayer, fogLayer, measureLayer, fxLayer);
      wallLayerRef.current = wallLayer;
      mapLayerRef.current = mapLayer;
      app.stage.addChild(world);
      app.stage.addChild(atmosphere);
      appRef.current = app;
      setPixiReady(true);
      worldRef.current = world;
      gridRef.current = grid;
      tokenLayerRef.current = tokenLayer;
      fogLayerRef.current = fogLayer;
      measureLayerRef.current = measureLayer;
      fxLayerRef.current = fxLayer;
      atmosphereLayerRef.current = atmosphere;

      // ── TICKER UNIFICADO: dono unico de toda a animacao por frame ───────
      const pace = createPace(app as any);
      paceRef.current = pace;
      app.ticker.add((ticker: any) => {
        const dragging = dragRef.current != null;
        // algo se mexendo? (camera, boneco, efeito, dedo); senao o ritmo cai
        let moving = dragging || paperDragRef.current != null || measureLineRef.current != null || lungeRef.current != null || dustRef.current.length > 0 ||
          floatersRef.current.length > 0 || mapPingsRef.current.length > 0 || ritualsRef.current.length > 0 ||
          renderCamRef.current.x !== targetCamRef.current.x || renderCamRef.current.y !== targetCamRef.current.y || renderCamRef.current.zoom !== targetCamRef.current.zoom;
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

        // soltou longe demais: o centro da tela volta para dentro do mapa, para ninguem se perder no vazio
        const borda = mapFrameRef.current;
        if (borda && !dragging) {
          const w = sizeRef.current.width / target.zoom;
          const h = sizeRef.current.height / target.zoom;
          const mx = borda.width * 0.14;
          const my = borda.height * 0.14;
          const cx = clamp(target.x + w / 2, borda.x + mx, borda.x + borda.width - mx);
          const cy = clamp(target.y + h / 2, borda.y + my, borda.y + borda.height - my);
          if (Math.abs(cx - w / 2 - target.x) > 0.5) { target.x = cx - w / 2; vel.x = 0; }
          if (Math.abs(cy - h / 2 - target.y) > 0.5) { target.y = cy - h / 2; vel.y = 0; }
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
            grid.stroke({ width: 1 / z, color: 0xe4d5bc, alpha: gp.opacity });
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

        // ── miniaturas vivas: glide, passo, pegar/soltar, giro e profundidade ──
        const t = performance.now() / 1000;
        const anim = tokenAnimRef.current;
        const dragPos = dragTokenPosRef.current;
        const hoverId = hoverTokenRef.current;
        const Hscreen = sizeRef.current.height || 1;
        for (const token of latestTokensRef.current) {
          const held = Boolean(dragPos && dragPos.id === token.id);
          const tx = held ? dragPos!.x : token.x;
          const ty = held ? dragPos!.y : token.y;
          let a = anim.get(token.id);
          if (!a) {
            a = { x: tx, y: ty, vx: 0, vy: 0, lift: 0, squash: 0, facing: 1, facingTarget: 1, walk: 0, depthKey: "", flash: 0, flashTone: "damage", down: 0 };
            anim.set(token.id, a);
          }
          const px = a.x;
          const py = a.y;
          // segue o dedo com mola curta (responsivo, mas com peso); remoto desliza
          const follow = held ? 0.55 : 0.2;
          a.x += (tx - a.x) * Math.min(1, follow * dt);
          a.y += (ty - a.y) * Math.min(1, follow * dt);
          if (Math.abs(tx - a.x) < 0.05) a.x = tx;
          if (Math.abs(ty - a.y) < 0.05) a.y = ty;
          const fvx = (a.x - px) / dt;
          const fvy = (a.y - py) / dt;
          a.vx += (fvx - a.vx) * Math.min(1, 0.35 * dt);
          a.vy += (fvy - a.vy) * Math.min(1, 0.35 * dt);
          const speed = Math.hypot(a.vx, a.vy);

          // pegar / soltar: sobe com mola; ao tocar o chao amassa e levanta poeira
          const liftTarget = held ? 1 : hoverId === token.id ? 0.28 : 0;
          const wasLifted = a.lift;
          a.lift += (liftTarget - a.lift) * Math.min(1, (liftTarget > a.lift ? 0.32 : 0.24) * dt);
          if (wasLifted > 0.45 && a.lift <= 0.45 && liftTarget === 0) {
            a.squash = 1;
            dustRef.current.push({ x: a.x, y: a.y, start: performance.now(), strength: 1 });
            if (canVibrate()) navigator.vibrate(14);
            playSfx("drop", { minGapMs: 80 });
          }
          a.squash = Math.max(0, a.squash - 0.06 * dt);
          if (a.x !== tx || a.y !== ty || a.squash > 0 || a.flash > 0 || Math.abs(a.lift - liftTarget) > 0.01) moving = true;

          // passo: pulinhos enquanto anda (mini sendo levada pela mesa)
          const prevStep = Math.floor(a.walk / Math.PI);
          if (speed > 0.25 && !held) a.walk += speed * 0.07 * dt;
          else a.walk += (Math.round(a.walk / Math.PI) * Math.PI - a.walk) * Math.min(1, 0.2 * dt);
          const stepAmp = held ? 0 : Math.min(1, speed / 3);
          if (stepAmp > 0.35 && Math.floor(a.walk / Math.PI) !== prevStep) playSfx("step", { key: `step-${token.id}`, minGapMs: 160 });
          const hop = Math.abs(Math.sin(a.walk)) * 9 * stepAmp;

          // vira o corpo ao mudar de direcao horizontal (como girar a miniatura)
          if (Math.abs(a.vx) > 0.6) a.facingTarget = a.vx < 0 ? -1 : 1;
          a.facing += (a.facingTarget - a.facing) * Math.min(1, 0.18 * dt);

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
                if (Math.abs(dx) > 4) a.facingTarget = dx < 0 ? -1 : 1;
              }
            }
            if (token.id === lunge.targetId && lunge.hit && lungeP > 0.45 && lungeP < 0.92) {
              scaleBoost = Math.sin(((lungeP - 0.45) / 0.47) * Math.PI) * 0.22;
            }
          }

          // visao de verdade: jogador so ve NPC dentro da luz/linha de visao do grupo
          let culled = false;
          if ((!canEditScene || playerPreviewRef.current) && !token.ficha_id && (darknessRef.current || wallsRef.current.length > 0)) {
            culled = true;
            for (const entry of visionCacheRef.current.values()) {
              const d = Math.hypot(rx - entry.sx, ry - entry.sy);
              if (d > entry.radius * (entry.dark ? 0.85 : 1)) continue;
              if (entry.poly.length > 2 && !pointInPolygon({ x: rx, y: ry }, entry.poly)) continue;
              culled = false;
              break;
            }
          }

          if (culled) culledTokenIdsRef.current.add(token.id);
          else culledTokenIdsRef.current.delete(token.id);
          const wrapper = pixiWrapperRefs.current.get(token.id);
          if (wrapper) {
            if (wrapper.visible === culled) wrapper.visible = !culled;
            wrapper.x = rx;
            wrapper.y = ry;
            const breathe = wrapper.__idle ? (Math.sin(t * 1.4 + (wrapper.__phase ?? 0)) * 0.5 + 0.5) * 0.04 : 0;
            if (wrapper.__body) {
              // token sem imagem: o corpo sobe e a base fica no chao
              wrapper.__body.y = -(a.lift * LIFT_PX * 0.6 + hop * 0.6);
              wrapper.__body.scale.set(1 + breathe + scaleBoost + a.squash * 0.1, 1 + breathe + scaleBoost - a.squash * 0.1);
            } else {
              wrapper.scale.set(1 + scaleBoost);
            }
            if (wrapper.__shadow) {
              // sombra de contato: encolhe e clareia quando a mini sobe
              const up = Math.min(1, a.lift + hop / 18);
              wrapper.__shadow.scale.set(1 - up * 0.28);
              wrapper.__shadow.alpha = 1 - up * 0.55;
            }
            if (wrapper.__ring && wrapper.__selected) {
              wrapper.__ring.alpha = 0.75 + Math.sin(t * 3.2) * 0.25;
            }
            if (wrapper.__turnRing) {
              const isTurn = turnTokenRef.current === token.id;
              wrapper.__turnRing.visible = isTurn;
              if (isTurn) {
                wrapper.__turnRing.rotation = t * 0.9;
                wrapper.__turnRing.alpha = 0.8 + Math.sin(t * 4) * 0.2;
                wrapper.__turnRing.scale.set(1 + Math.sin(t * 2.2) * 0.035);
              }
            }
          }
          const div = overlayDivRefs.current.get(token.id);
          const meta = overlayMetaRef.current.get(token.id);
          if (div) {
            const vis = culled ? "hidden" : "";
            if (div.style.visibility !== vis) div.style.visibility = vis;
          }
          if (div && meta) {
            const pr = project((rx - cam.x) * z, (ry - cam.y) * z);
            const s = z * pr.k * (1 + scaleBoost);
            const left = pr.x - (meta.width * s) / 2;
            const top = pr.y - meta.height * s * meta.yAnchor;
            div.style.transform = `translate3d(${left.toFixed(1)}px,${top.toFixed(1)}px,0) scale(${s.toFixed(4)})`;
            // ordem de profundidade: quem esta mais perto da camera fica na frente
            const zi = String(1000 + Math.round(ry) + (held ? 5000 : 0));
            if (div.style.zIndex !== zi) div.style.zIndex = zi;
            const pose = poseDivRefs.current.get(token.id);
            if (pose) {
              // tombado (caido/inconsciente/morto/PV 0): deita sobre a base
              a.down += ((meta.downed && meta.standee && !held ? 1 : 0) - a.down) * Math.min(1, 0.12 * dt);
              a.flash = Math.max(0, a.flash - 0.045 * dt);
              const shake = a.flash > 0 && a.flashTone === "damage" ? Math.sin(t * 70) * 7 * a.flash : 0;
              const lean = clamp(a.vx * (held ? 2.2 : 1.2), -13, 13) + a.down * 84 * (a.facing >= 0 ? 1 : -1);
              const sq = a.squash > 0 ? Math.sin(a.squash * Math.PI) * 0.16 : 0;
              const sx = a.facing * (1 + a.lift * 0.05 + sq);
              const sy = 1 + a.lift * 0.05 - sq * 0.9;
              const lift = (a.lift * LIFT_PX + hop) / Math.max(0.2, s);
              pose.style.transform = `translate3d(${(shake / Math.max(0.2, s)).toFixed(1)}px,${(-lift).toFixed(1)}px,0) rotate(${lean.toFixed(2)}deg) scale(${sx.toFixed(3)},${sy.toFixed(3)})`;
              // profundidade atmosferica + estado: selecao, clarao, tombado, oculto
              const depth = clamp(pr.y / Hscreen, 0, 1);
              const bright = 0.72 + depth * 0.3 + a.lift * 0.08;
              const fq = Math.round(a.flash * 10) / 10;
              const dq = Math.round(a.down * 10) / 10;
              // sem cor: derrubado/morto (disco nao gira) ou PV 0
              const gray = meta.downed || meta.zeroHp ? (meta.dead ? 0.9 : 0.6) : 0;
              const key = `${bright.toFixed(2)}|${meta.selected ? 1 : 0}|${fq}|${a.flashTone}|${dq}|${gray}|${meta.hidden && canEditScene ? 1 : 0}`;
              if (key !== a.depthKey) {
                a.depthKey = key;
                const parts = [`brightness(${(bright * (1 + fq * 0.9) * (1 - Math.max(dq, gray > 0 ? 0.6 : 0) * 0.25)).toFixed(2)})`, `saturate(${((0.82 + depth * 0.22) * (1 - gray)).toFixed(2)})`];
                if (meta.zeroHp && !meta.downed) parts.push("drop-shadow(0 0 6px rgba(220,40,60,0.75))");
                if (fq > 0) {
                  const glow = a.flashTone === "heal" ? "80,230,140" : a.flashTone === "miss" ? "230,230,255" : "255,50,60";
                  parts.push(`drop-shadow(0 0 ${(4 + fq * 10).toFixed(0)}px rgba(${glow},${fq.toFixed(2)}))`);
                }
                if (meta.selected) parts.push("drop-shadow(0 0 1.5px #e0b15a) drop-shadow(0 0 1.5px #e0b15a) drop-shadow(0 0 10px rgba(224,177,90,0.55))");
                pose.style.filter = parts.join(" ");
                pose.style.opacity = meta.hidden && canEditScene ? "0.55" : "1";
              }
            }
          }
        }

        // anel de impacto no alvo (coordenadas-mundo, acompanha a mesa)
        const fxg = fxLayerRef.current;
        if (fxg) {
          fxg.clear();
          // poeira ao pousar a miniatura (anel + graos no chao)
          const nowMs = performance.now();
          dustRef.current = dustRef.current.filter((puff) => nowMs - puff.start < 620);
          for (const puff of dustRef.current) {
            const p = (nowMs - puff.start) / 620;
            const ease = 1 - Math.pow(1 - p, 3);
            fxg.ellipse(puff.x, puff.y, 14 + ease * 54, 6 + ease * 22).stroke({ width: 3 * (1 - p), color: 0xd8cbb4, alpha: 0.55 * (1 - p) });
            for (let i = 0; i < 7; i += 1) {
              const ang = (i / 7) * Math.PI * 2 + puff.x;
              fxg.circle(puff.x + Math.cos(ang) * (10 + ease * 46), puff.y + Math.sin(ang) * (4 + ease * 18) - Math.sin(p * Math.PI) * 10, 2.4 * (1 - p)).fill({ color: 0xcfc2aa, alpha: 0.6 * (1 - p) });
            }
          }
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

        // ── papeis presos no mapa ────────────────────────────────────────
        for (const paper of boardHandoutsRef.current) {
          const el = paperElRefs.current.get(paper.id);
          if (!el) continue;
          const drag = paperDragRef.current;
          const wx = drag && drag.id === paper.id ? drag.pos.x : paper.x;
          const wy = drag && drag.id === paper.id ? drag.pos.y : paper.y;
          const pr = project((wx - cam.x) * z, (wy - cam.y) * z);
          const sc = Math.max(0.85, Math.min(1.35, z * pr.k));
          el.style.transform = `translate3d(${pr.x.toFixed(1)}px,${pr.y.toFixed(1)}px,0) translate(-50%,-100%) scale(${sc.toFixed(3)})`;
        }

        // ── baloes de fala: acima da cabeca do token ─────────────────────
        const gridPx = gridParamsRef.current.size || 50;
        for (const bubble of speechRef.current) {
          const el = speechElRefs.current.get(bubble.id);
          if (!el) continue;
          const a = tokenAnimRef.current.get(bubble.tokenId);
          const tok = latestTokensRef.current.find((t) => t.id === bubble.tokenId);
          // token fora da vista deste aparelho: o balao nao entrega onde ele esta
          const hiddenHere = !tok || culledTokenIdsRef.current.has(bubble.tokenId) || (tok.visible_to_players === false && !canEditScene);
          el.style.visibility = hiddenHere ? "hidden" : "";
          if (hiddenHere || (!a && !tok)) continue;
          const wx = a ? a.x : tok!.x;
          const wy = (a ? a.y : tok!.y) - gridPx * 1.9 * (tok?.size ?? 1);
          const pr = project((wx - cam.x) * z, (wy - cam.y) * z);
          el.style.transform = `translate3d(${pr.x.toFixed(1)}px,${pr.y.toFixed(1)}px,0) translate(-50%,-100%)`;
        }

        // ── circulo ritual no chao sob o token ───────────────────────────
        for (const ritual of ritualsRef.current) {
          const el = ritualElRefs.current.get(ritual.id);
          if (!el) continue;
          const a = tokenAnimRef.current.get(ritual.tokenId);
          const tok = latestTokensRef.current.find((t) => t.id === ritual.tokenId);
          const hiddenHere = !tok || culledTokenIdsRef.current.has(ritual.tokenId) || (tok.visible_to_players === false && !canEditScene);
          el.style.visibility = hiddenHere ? "hidden" : "";
          if (hiddenHere) continue;
          const pr = project(((a ? a.x : tok!.x) - cam.x) * z, ((a ? a.y : tok!.y) - cam.y) * z);
          const size = gridPx * 2.6 * (tok?.size ?? 1) * z * pr.k;
          el.style.width = `${size.toFixed(1)}px`;
          el.style.height = `${(size * (persp ? Math.cos(radTheta) : 1)).toFixed(1)}px`;
          el.style.transform = `translate3d(${pr.x.toFixed(1)}px,${pr.y.toFixed(1)}px,0) translate(-50%,-50%)`;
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

        // ── escuridao + linha de visao: paredes cortam luz e visao ──────────
        // canvas 2D em tela: cobre de breu e "recorta" o que cada fonte enxerga
        const lightEl = lightingRef.current;
        if (lightEl) {
          const lctx = lightEl.getContext("2d");
          const walls = wallsRef.current;
          const darkOn = darknessRef.current;
          lightFrameRef.current += 1;
          const visionOn = !darkOn && walls.length > 0;
          const playerView = !canEditScene || playerPreviewRef.current;
          if (!lctx || (!darkOn && !visionOn)) {
            if (lightEl.style.opacity !== "0") {
              lightEl.style.opacity = "0";
              lctx?.clearRect(0, 0, lightEl.width, lightEl.height);
            }
          } else {
            const Wc = sizeRef.current.width;
            const Hc = sizeRef.current.height;
            if (lightEl.width !== Wc || lightEl.height !== Hc) {
              lightEl.width = Wc;
              lightEl.height = Hc;
            }
            lightEl.style.opacity = darkOn ? (playerView ? "0.95" : "0.58") : playerView ? "0.9" : "0.32";
            lctx.globalCompositeOperation = "source-over";
            lctx.fillStyle = "#070409";
            lctx.fillRect(0, 0, Wc, Hc);
            lctx.globalCompositeOperation = "destination-out";
            const gs = gridParamsRef.current.size;
            const cache = visionCacheRef.current;
            for (const token of latestTokensRef.current) {
              if (token.visible_to_players === false && !canEditScene) continue;
              // escuro: quem carrega luz; claro com paredes: visao dos personagens de jogador
              const cells = darkOn ? tokenLightCells(token) : token.ficha_id ? 60 : 0;
              if (cells <= 0) continue;
              const a = anim.get(token.id) ?? { x: token.x, y: token.y };
              const radius = cells * gs;
              const key = `${Math.round(a.x)},${Math.round(a.y)},${Math.round(radius)},${wallsVersionRef.current}`;
              let entry = cache.get(token.id);
              if (!entry || entry.key !== key) {
                entry = { key, poly: walls.length ? visibilityPolygon(a.x, a.y, radius, walls) : [], sx: a.x, sy: a.y, radius, dark: darkOn, frame: 0 };
                cache.set(token.id, entry);
              }
              entry.frame = lightFrameRef.current;
              const center = project((a.x - cam.x) * z, (a.y - cam.y) * z);
              const ph = idlePhase(token.id) * 3;
              const flicker = darkOn ? 1 + Math.sin(t * 7.3 + ph) * 0.025 + Math.sin(t * 13.1 + ph * 1.7) * 0.015 : 1;
              const Rs = Math.max(30, radius * z * center.k * flicker);
              lctx.save();
              if (entry.poly.length > 2) {
                lctx.beginPath();
                entry.poly.forEach((p, i) => {
                  const sp = project((p.x - cam.x) * z, (p.y - cam.y) * z);
                  if (i === 0) lctx.moveTo(sp.x, sp.y);
                  else lctx.lineTo(sp.x, sp.y);
                });
                lctx.closePath();
                lctx.clip();
              }
              if (darkOn) {
                const g = lctx.createRadialGradient(center.x, center.y, 0, center.x, center.y, Rs);
                g.addColorStop(0, "rgba(0,0,0,1)");
                g.addColorStop(0.55, "rgba(0,0,0,1)");
                g.addColorStop(1, "rgba(0,0,0,0)");
                lctx.fillStyle = g;
                lctx.fillRect(center.x - Rs, center.y - Rs, Rs * 2, Rs * 2);
              } else {
                lctx.fillStyle = "rgba(0,0,0,1)";
                lctx.fillRect(0, 0, Wc, Hc);
              }
              lctx.restore();
            }
            // fontes que sumiram (luz apagada, token removido) saem do cache
            for (const [id, entry] of cache) if (entry.frame !== lightFrameRef.current) cache.delete(id);
          }
        }

        // ── atmosfera (particulas em tela cheia) ──────────────────────────
        pace.frame(moving);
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
      paceRef.current = null;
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
      setTokens(((data ?? []) as Token[]).filter(visibleForMe));
    };
    void loadTokens();
    const offResync = onResync(() => void loadTokens());
    const channel = supabase
      .channel(`pixi_vtt_tokens_${cenaId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "tokens", filter: `cena_id=eq.${cenaId}` }, (payload) => {
        if (payload.eventType === "INSERT" || payload.eventType === "UPDATE") {
          const next = payload.new as Token;
          setTokens((current) => {
            const rest = current.filter((token) => token.id !== next.id);
            // token oculto: some para o jogador (o mestre continua vendo)
            if (!visibleForMe(next)) return rest;
            return current.some((token) => token.id === next.id) ? current.map((token) => (token.id === next.id ? next : token)) : [...rest, next];
          });
        }
        if (payload.eventType === "DELETE") setTokens((current) => current.filter((token) => token.id !== payload.old.id));
      })
      .subscribe();
    // mestre ocultou um token: aviso pelo canal da mesa (o banco nao manda mais a linha)
    const onHidden = (event: Event) => {
      if (canEditScene) return;
      const id = (event as CustomEvent<{ tokenId?: unknown }>).detail?.tokenId;
      if (typeof id === "string") setTokens((current) => current.filter((token) => token.id !== id));
    };
    window.addEventListener("aq-token-hidden", onHidden as EventListener);
    // aviso de movimento vindo de outro aparelho: relê o token no banco (RLS vale)
    // e usa a posicao gravada, nunca a da mensagem
    const onRemoteMove = (event: Event) => {
      const d = (event as CustomEvent<{ cenaId?: unknown; tokenId?: unknown }>).detail;
      if (!d || d.cenaId !== cenaId || typeof d.tokenId !== "string" || d.tokenId.length > 80) return;
      const tokenId = d.tokenId;
      if (!latestTokensRef.current.some((token) => token.id === tokenId)) return;
      void (async () => {
        const { data } = await supabase.from("tokens").select("*").eq("id", tokenId).eq("cena_id", cenaId).maybeSingle();
        if (!active || !data) return;
        const row = data as Token;
        setTokens((current) => {
          if (!visibleForMe(row)) return current.filter((token) => token.id !== row.id);
          return current.map((token) => (token.id === row.id ? row : token));
        });
      })();
    };
    window.addEventListener("aq:remote-token-move", onRemoteMove);
    // alguem mudou de cena: a cena de onde saiu nao recebe aviso do banco
    const onGroupMoved = () => void loadTokens();
    window.addEventListener("aq:group-moved", onGroupMoved);
    return () => {
      active = false;
      offResync();
      supabase.removeChannel(channel);
      window.removeEventListener("aq-token-hidden", onHidden as EventListener);
      window.removeEventListener("aq:remote-token-move", onRemoteMove);
      window.removeEventListener("aq:group-moved", onGroupMoved);
    };
  }, [canEditScene, cenaId, visibleForMe]);

  const patchToken = useCallback(async (tokenId: string, patch: Partial<Token>) => {
    if (patch.visible_to_players === false) {
      window.dispatchEvent(new CustomEvent("aq-token-visibility-changed", { detail: { tokenId, visible: false } }));
    }
    setTokens((current) => current.map((entry) => (entry.id === tokenId ? { ...entry, ...patch } : entry)));
    const { error } = await withFreshSession(() => supabase.from("tokens").update(patch).eq("id", tokenId));
    if (error) console.error("[PixiVTTCanvas] erro ao atualizar token:", error);
  }, []);

  // ── menu circular do token (segurar no celular / clique direito no PC) ──
  const [radial, setRadial] = useState<{ tokenId: string; x: number; y: number } | null>(null);
  const longPressRef = useRef<number | null>(null);
  const clearLongPress = () => {
    if (longPressRef.current) window.clearTimeout(longPressRef.current);
    longPressRef.current = null;
  };
  const openRadial = (tokenId: string, x: number, y: number) => {
    clearLongPress();
    dragRef.current = null;
    dragTokenPosRef.current = null;
    hoverTokenRef.current = null;
    if (canVibrate()) navigator.vibrate(18);
    playSfx("pickup");
    const W = sizeRef.current.width;
    const H = sizeRef.current.height;
    setRadial({ tokenId, x: clamp(x, 96, Math.max(96, W - 96)), y: clamp(y, 110, Math.max(110, H - 110)) });
  };

  const persistToken = useCallback(async (tokenId: string, point: Point) => {
    const { error } = await withFreshSession(() => supabase.from("tokens").update({ x: point.x, y: point.y }).eq("id", tokenId));
    // depois de gravar, avisa os outros aparelhos pelo canal da mesa (nao depende
    // do realtime do banco). O aviso so diz "releia este token"; quem recebe le a
    // posicao no banco. Token oculto nao e avisado.
    const moved = latestTokensRef.current.find((entry) => entry.id === tokenId);
    if (!error && moved && moved.visible_to_players !== false) {
      window.dispatchEvent(new CustomEvent("aq:token-moved", { detail: { cenaId, tokenId } }));
    }
    if (error) console.error("[PixiVTTCanvas] erro ao mover token:", error);
  }, [cenaId]);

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

  // ── mapa no Pixi: gradacao e bordas esfumadas "assadas" uma vez na textura ──
  useEffect(() => {
    const PIXI = pixiRef.current;
    const layer = mapLayerRef.current;
    if (!PIXI || !layer) return;
    layer.removeChildren();
    if (!mapaUrl || !mapFrame) return;
    let cancelled = false;

    const place = (texture: any) => {
      if (cancelled) return;
      layer.removeChildren();
      const sprite = new PIXI.Sprite(texture);
      sprite.x = mapFrame.x;
      sprite.y = mapFrame.y;
      sprite.width = mapFrame.width;
      sprite.height = mapFrame.height;
      layer.addChild(sprite);
    };

    const cached = mapTextureCacheRef.current.get(mapaUrl);
    if (cached) {
      setMapFallback(false);
      place(cached);
      return () => { cancelled = true; };
    }

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      try {
        const maxSide = 4096;
        const ratio = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * ratio));
        const h = Math.max(1, Math.round(img.naturalHeight * ratio));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("sem 2d");
        // gradacao estilo Ordem: menos saturado, mais contraste, puxado pro ambar
        ctx.filter = "saturate(0.84) contrast(1.1) brightness(0.9) sepia(0.1)";
        ctx.drawImage(img, 0, 0, w, h);
        ctx.filter = "none";
        ctx.getImageData(0, 0, 1, 1); // dispara SecurityError se a imagem nao tiver CORS
        // bordas se dissolvem no breu (sem moldura: o mapa vira o mundo)
        const f = Math.round(Math.min(w, h) * 0.08);
        ctx.globalCompositeOperation = "destination-out";
        const edge = (x0: number, y0: number, x1: number, y1: number, rx: number, ry: number, rw: number, rh: number) => {
          const g = ctx.createLinearGradient(x0, y0, x1, y1);
          g.addColorStop(0, "rgba(0,0,0,1)");
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = g;
          ctx.fillRect(rx, ry, rw, rh);
        };
        edge(0, 0, f, 0, 0, 0, f, h);
        edge(w, 0, w - f, 0, w - f, 0, f, h);
        edge(0, 0, 0, f, 0, 0, w, f);
        edge(0, h, 0, h - f, 0, h - f, w, f);
        ctx.globalCompositeOperation = "source-over";
        const texture = PIXI.Texture.from(canvas);
        // mipmaps: o mapa reduzido (zoom de longe) fica liso, sem serrilhado
        texture.source.autoGenerateMipmaps = true;
        texture.source.scaleMode = "linear";
        texture.source.updateMipmaps?.();
        mapTextureCacheRef.current.set(mapaUrl, texture);
        setMapFallback(false);
        place(texture);
      } catch (error) {
        console.warn("[PixiVTTCanvas] mapa sem CORS, usando camada DOM:", error);
        setMapFallback(true);
      }
    };
    img.onerror = () => { if (!cancelled) setMapFallback(true); };
    img.src = mapaUrl;
    return () => { cancelled = true; };
  }, [mapFrame, mapaUrl, pixiReady]);

  // ── camera diretora: segue turno, combate e pings (desligavel) ─────────
  const [followCam, setFollowCam] = useState(true);
  const followCamRef = useRef(true);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(CAM_FOLLOW_KEY);
      if (raw !== null) setFollowCam(raw === "1");
    } catch {
      /* sem storage */
    }
  }, []);
  useEffect(() => {
    followCamRef.current = followCam;
    try {
      window.localStorage.setItem(CAM_FOLLOW_KEY, followCam ? "1" : "0");
    } catch {
      /* sem storage */
    }
  }, [followCam]);

  useEffect(() => {
    const onFocus = (event: Event) => {
      const detail = (event as CustomEvent<{ tokenIds?: string[]; points?: Point[]; reason?: string; force?: boolean }>).detail ?? {};
      if ((!followCamRef.current && !detail.force) || dragRef.current) return; // nunca briga com a mao do jogador
      const W = sizeRef.current.width;
      const H = sizeRef.current.height;
      if (!W || !H) return;
      const pts: Point[] = [];
      (detail.tokenIds ?? []).slice(0, 4).forEach((id) => {
        const token = latestTokensRef.current.find((entry) => entry.id === id);
        // token oculto: a camera do jogador nao pode entregar onde ele esta
        if (!token || (token.visible_to_players === false && !canEditScene)) return;
        const a = tokenAnimRef.current.get(id);
        pts.push(a ? { x: a.x, y: a.y } : { x: token.x, y: token.y });
      });
      (detail.points ?? []).slice(0, 4).forEach((p) => {
        if (Number.isFinite(p?.x) && Number.isFinite(p?.y)) pts.push({ x: p.x, y: p.y });
      });
      if (!pts.length) return;
      const cur = targetCamRef.current;
      const minX = Math.min(...pts.map((p) => p.x));
      const maxX = Math.max(...pts.map((p) => p.x));
      const minY = Math.min(...pts.map((p) => p.y));
      const maxY = Math.max(...pts.map((p) => p.y));
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      if (detail.reason === "ping") {
        // so vai ate o ping se ele estiver fora da tela (com folga)
        const sx = (cx - cur.x) * cur.zoom;
        const sy = (cy - cur.y) * cur.zoom;
        if (sx > W * 0.12 && sx < W * 0.88 && sy > H * 0.15 && sy < H * 0.85) return;
      }
      const mobile = W < 768;
      const pad = resolveTokenSize(latestTokensRef.current[0] ?? ({} as Token), W) * 1.4;
      const fit = Math.min(W / (maxX - minX + pad * 2), H / (maxY - minY + pad * 2));
      const want = detail.reason === "combat" ? cur.zoom * 1.12 : cur.zoom;
      const zoom = clamp(Math.min(fit, Math.max(cur.zoom, want)), 0.45, mobile ? 1.1 : 1.4);
      camVelRef.current = { x: 0, y: 0 };
      setCameraTarget({ x: cx - W / (2 * zoom), y: cy - pad * 0.2 - H / (2 * zoom), zoom });
    };
    window.addEventListener("aq-camera-focus", onFocus as EventListener);
    return () => window.removeEventListener("aq-camera-focus", onFocus as EventListener);
  }, [canEditScene, setCameraTarget]);

  // ── enquadramento: centraliza nos personagens (ou no mapa) ao abrir a cena ──
  const computeFraming = useCallback((): Camera | null => {
    const W = sizeRef.current.width;
    const H = sizeRef.current.height;
    if (!W || !H) return null;
    const list = latestTokensRef.current.filter((token) => canEditScene || token.visible_to_players !== false);
    let minX: number;
    let minY: number;
    let maxX: number;
    let maxY: number;
    if (list.length) {
      minX = Math.min(...list.map((token) => token.x));
      maxX = Math.max(...list.map((token) => token.x));
      minY = Math.min(...list.map((token) => token.y));
      maxY = Math.max(...list.map((token) => token.y));
    } else if (mapFrameRef.current) {
      const f = mapFrameRef.current;
      minX = f.x; maxX = f.x + f.width; minY = f.y; maxY = f.y + f.height;
    } else {
      return null;
    }
    const pad = resolveTokenSize(list[0] ?? ({} as Token), W) * 1.5;
    const mobile = W < 768;
    const zoom = clamp(Math.min(W / (maxX - minX + pad * 2), H / (maxY - minY + pad * 2)), mobile ? 0.62 : 0.45, mobile ? 1.05 : 1.3);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2 - (list.length ? pad * 0.25 : 0); // folga para as minis em pe
    return { x: cx - W / (2 * zoom), y: cy - H / (2 * zoom), zoom };
  }, [canEditScene]);

  useEffect(() => {
    framedCenaRef.current = null;
  }, [cenaId]);

  useEffect(() => {
    if (framedCenaRef.current === cenaId || !size.width) return;
    if (!tokens.length && !mapFrame) return;
    const target = computeFraming();
    if (!target) return;
    framedCenaRef.current = cenaId;
    camVelRef.current = { x: 0, y: 0 };
    // entrada cinematica: comeca um pouco mais longe e aproxima
    const W = sizeRef.current.width;
    const H = sizeRef.current.height;
    const startZoom = target.zoom * 0.78;
    const cx = target.x + W / (2 * target.zoom);
    const cy = target.y + H / (2 * target.zoom);
    renderCamRef.current = { x: cx - W / (2 * startZoom), y: cy - H / (2 * startZoom), zoom: startZoom };
    setCameraTarget(target);
  }, [cenaId, computeFraming, mapFrame, setCameraTarget, size.width, tokens.length]);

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
    const wallList = wallsRef.current;
    tokens.forEach((token) => {
      if (!token.ficha_id || token.visible_to_players === false) return;
      // com paredes, so abre a nevoa que o personagem enxerga
      const sight = wallList.length ? visibilityPolygon(token.x, token.y, (radius + 0.75) * gs, wallList) : null;
      const cx = Math.floor(token.x / gs);
      const cy = Math.floor(token.y / gs);
      const r = Math.ceil(radius);
      for (let dx = -r; dx <= r; dx += 1) {
        for (let dy = -r; dy <= r; dy += 1) {
          if (dx * dx + dy * dy > radius * radius) continue;
          if (sight && sight.length > 2 && !pointInPolygon({ x: (cx + dx + 0.5) * gs, y: (cy + dy + 0.5) * gs }, sight)) continue;
          if (next.delete(`${cx + dx},${cy + dy}`)) changed = true;
        }
      }
    });
    if (!changed) return;
    fogMapRef.current = next;
    setFogMap(next);
    persistFog();
  }, [autoReveal, canEditScene, persistFog, scenePreferences.gridSize, tokens, walls]);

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
  // acerta a miniatura pelo corpo desenhado na tela (frente primeiro)
  const hitOverlayAt = (clientX: number, clientY: number): Token | null => {
    let best: Token | null = null;
    let bestZ = -Infinity;
    for (const token of latestTokensRef.current) {
      if (token.visible_to_players === false && !canEditScene) continue; // oculto: jogador nao acerta
      const el = poseDivRefs.current.get(token.id);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const padX = r.width * 0.18;
      if (clientX >= r.left + padX && clientX <= r.right - padX && clientY >= r.top + r.height * 0.06 && clientY <= r.bottom) {
        const zi = Number(overlayDivRefs.current.get(token.id)?.style.zIndex || 0);
        if (zi >= bestZ) { bestZ = zi; best = token; }
      }
    }
    return best;
  };

  // modo imersivo: o HUD recua enquanto a pessoa interage com o mundo
  const focusTimerRef = useRef<number | null>(null);
  const setImmersiveFocus = (on: boolean) => {
    if (typeof document === "undefined") return;
    if (focusTimerRef.current) window.clearTimeout(focusTimerRef.current);
    if (on) document.body.dataset.aqFocus = "1";
    else focusTimerRef.current = window.setTimeout(() => { delete document.body.dataset.aqFocus; }, 700);
  };

  const hitTokenAt = (worldPoint: Point): Token | null => {
    const list = latestTokensRef.current;
    let best: Token | null = null;
    let bestZ = -Infinity;
    for (const token of list) {
      if (token.visible_to_players === false && !canEditScene) continue; // oculto: jogador nao acerta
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
    if (scenePreferences.toolMode === "walls" && canEditScene) {
      const start = snapWallPoint(screenToWorld(point));
      dragRef.current = { type: "wall", start, end: start };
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
      const token = hitOverlayAt(event.clientX, event.clientY) ?? hitTokenAt(screenToWorld(point));
      if (token) {
        // tocar = selecionar (no pointerUp); arrastar = mover. NAO abre a ficha no toque.
        dragRef.current = { type: "token", tokenId: token.id, startPointer: point, startToken: { x: token.x, y: token.y }, moved: false };
        hoverTokenRef.current = token.id; // ja sobe um pouco ao encostar o dedo
        clearLongPress();
        if (event.pointerType !== "mouse") {
          const cx = event.clientX;
          const cy = event.clientY;
          longPressRef.current = window.setTimeout(() => {
            const current = dragRef.current;
            if (current?.type === "token" && current.tokenId === token.id && !current.moved) openRadial(token.id, cx, cy);
          }, 480);
        }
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
    if (!drag) {
      if (event.pointerType === "mouse" && scenePreferences.toolMode === "select") {
        const over = hitOverlayAt(event.clientX, event.clientY) ?? hitTokenAt(screenToWorld(point));
        hoverTokenRef.current = over?.id ?? null;
        event.currentTarget.style.cursor = over ? "grab" : "default";
      }
      return;
    }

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
    if (drag.type === "wall") {
      const end = snapWallPoint(screenToWorld(point));
      dragRef.current = { ...drag, end };
      drawWalls({ start: drag.start, end });
      return;
    }
    if (drag.type === "token") {
      // limiar: so vira "arrasto" depois de mover ~9px — um toque curto continua sendo seleção
      const moveDist = Math.hypot(point.x - drag.startPointer.x, point.y - drag.startPointer.y);
      if (!drag.moved && moveDist < 9) return;
      if (!drag.moved) {
        clearLongPress();
        if (canVibrate()) navigator.vibrate(8);
        playSfx("pickup");
      }
      const z = renderCamRef.current.zoom;
      const next = snapPoint(
        {
          x: drag.startToken.x + (point.x - drag.startPointer.x) / z,
          y: drag.startToken.y + (point.y - drag.startPointer.y) / z,
        },
        scenePreferences,
      );
      if (!drag.moved) setImmersiveFocus(true);
      dragRef.current = { ...drag, moved: true, lastPoint: next };
      // o ticker posiciona via dragTokenPosRef; sem re-render React por frame
      dragTokenPosRef.current = { id: drag.tokenId, x: next.x, y: next.y };
      return;
    }
    if (drag.type === "camera") {
      if (Math.hypot(point.x - drag.startPointer.x, point.y - drag.startPointer.y) > 14) setImmersiveFocus(true);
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
    clearLongPress();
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
      if (event.pointerType !== "mouse") hoverTokenRef.current = null;
      if (token && !drag.moved) onSelectToken(selectedTokenId === token.id ? null : token);
    }
    if (drag?.type === "wall") {
      const gs = scenePreferences.gridSize || 50;
      const len = Math.hypot(drag.end.x - drag.start.x, drag.end.y - drag.start.y);
      if (len >= gs * 0.4 && !wallEraser) {
        // arrastar = nova parede
        updateWalls([...wallsRef.current, { id: `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, x1: drag.start.x, y1: drag.start.y, x2: drag.end.x, y2: drag.end.y }]);
        playSfx("drop", { minGapMs: 60 });
      } else {
        // toque = parede > porta fechada > porta aberta > parede (ou apaga, com a borracha)
        const tap = screenToWorld(pointerFromEvent(event.nativeEvent));
        const reach = 28 / Math.max(0.2, renderCamRef.current.zoom);
        let hit: Wall | null = null;
        let best = reach;
        for (const w of wallsRef.current) {
          const d = distanceToSegment(tap, w);
          if (d < best) { best = d; hit = w; }
        }
        if (hit) {
          const target = hit;
          if (wallEraser) updateWalls(wallsRef.current.filter((w) => w.id !== target.id));
          else
            updateWalls(
              wallsRef.current.map((w) =>
                w.id !== target.id ? w : !w.door ? { ...w, door: true, open: false } : !w.open ? { ...w, open: true } : { ...w, door: false, open: false },
              ),
            );
          playSfx("pickup");
        } else {
          drawWalls();
        }
      }
    }
    if (drag?.type === "measure") {
      // keep line visible briefly then clear
      setTimeout(() => setMeasureLine(null), 2400);
    }
    if (pointersRef.current.size === 0) {
      dragRef.current = null;
      setImmersiveFocus(false);
    }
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
        fogLayer.rect(gx * gs, gy * gs, gs, gs).fill({ color: 0x080509, alpha: fogAlpha });
      });
    }
  }, [canEditScene, fogMap, pixiReady, scenePreferences.gridSize]);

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
      dust:   { count: Math.round(area / 26000), color: 0xfaf1de, rMin: 0.6, rMax: 1.8, vyMin: -0.05, vyMax: 0.12, vx: 0.08, sway: 0.5, alpha: 0.35 },
      embers: { count: Math.round(area / 30000), color: 0xff9d4a, rMin: 0.8, rMax: 2.2, vyMin: -0.9, vyMax: -0.35, vx: 0.06, sway: 0.7, alpha: 0.7 },
      snow:   { count: Math.round(area / 14000), color: 0xfcf7ed, rMin: 1.0, rMax: 2.8, vyMin: 0.4, vyMax: 1.1, vx: 0.05, sway: 0.9, alpha: 0.85 },
      arcane: { count: Math.round(area / 30000), color: 0xe0b15a, rMin: 1.0, rMax: 2.6, vyMin: -0.5, vyMax: -0.15, vx: 0.05, sway: 0.8, alpha: 0.6 },
      rain:   { count: Math.round(area / 9000), color: 0xf2dbac, rMin: 0.5, rMax: 1.0, vyMin: 6.5, vyMax: 9.5, vx: -0.6, sway: 0.05, alpha: 0.45 },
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
  }, [pixiReady, scenePreferences.ambiance, size.width, size.height]);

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

      const imageUrl = tokenVisual(token, ficha);
      (wrapper as any).__idle = !imageUrl;
      const isSelected = selectedTokenId === token.id;
      const hidden = token.visible_to_players === false;
      // jogador = dourado; NPC/monstro = roxo; oculto aos jogadores = ambar apagado
      const teamColor = hidden ? 0x8a6a3a : token.ficha_id ? 0xe0b15a : 0x9a6bff;
      const baseR = tokenPx * 0.4;

      // sombra de contato (macia, no chao) — encolhe quando a mini e erguida
      const shadow = new PIXI.Graphics();
      shadow.ellipse(0, 0, baseR * 1.28, baseR * 1.28).fill({ color: 0x000000, alpha: 0.16 });
      shadow.ellipse(0, 0, baseR * 1.1, baseR * 1.1).fill({ color: 0x000000, alpha: 0.22 });
      shadow.ellipse(0, 0, baseR * 0.92, baseR * 0.92).fill({ color: 0x000000, alpha: 0.3 });
      wrapper.addChild(shadow);
      (wrapper as any).__shadow = shadow;

      // aura de selecao (pulsa no ticker)
      const ring = new PIXI.Graphics();
      if (isSelected) {
        ring.circle(0, 0, baseR * 1.32).stroke({ color: teamColor, alpha: 0.28, width: 10 });
        ring.circle(0, 0, baseR * 1.16).stroke({ color: teamColor, alpha: 0.75, width: 2.5 });
      }
      wrapper.addChild(ring);
      (wrapper as any).__ring = ring;

      // aro do turno: arcos dourados girando + brilho no chao (visivel so na vez do token)
      const turnRing = new PIXI.Graphics();
      turnRing.circle(0, 0, baseR * 1.5).fill({ color: 0xe0b15a, alpha: 0.1 });
      for (let i = 0; i < 4; i += 1) {
        const a0 = (i / 4) * Math.PI * 2;
        turnRing.arc(0, 0, baseR * 1.42, a0, a0 + Math.PI * 0.34).stroke({ color: 0xf3d58a, alpha: 0.95, width: 3.5 });
      }
      turnRing.circle(0, 0, baseR * 1.24).stroke({ color: 0xe0b15a, alpha: 0.45, width: 1.5 });
      turnRing.visible = false;
      wrapper.addChild(turnRing);
      (wrapper as any).__turnRing = turnRing;
      (wrapper as any).__selected = isSelected;

      // base fisica da miniatura: disco escuro com aro metalico da equipe
      const base = new PIXI.Graphics();
      base.circle(0, 0, baseR).fill({ color: 0x0d0a12, alpha: 0.92 });
      base.circle(0, 0, baseR).stroke({ color: teamColor, alpha: isSelected ? 1 : 0.7, width: 3 });
      base.circle(0, 0, baseR * 0.82).stroke({ color: 0xffffff, alpha: 0.07, width: 2 });
      base.arc(0, 0, baseR - 1.5, Math.PI * 1.1, Math.PI * 1.9).stroke({ color: 0xfff1c9, alpha: 0.35, width: 1.5 });
      wrapper.addChild(base);

      if (!imageUrl) {
        const body = new PIXI.Container();
        const disc = new PIXI.Graphics();
        disc.circle(0, 0, baseR * 0.86).fill({ color: Number.parseInt((!token.cor || /^#(8ab8ff|4ad9d9)$/i.test(token.cor) ? "#9a6bff" : token.cor).replace("#", ""), 16) || 0x9a6bff, alpha: 0.95 });
        disc.circle(0, 0, baseR * 0.86).stroke({ color: 0xffffff, alpha: 0.18, width: 2 });
        body.addChild(disc);
        const label = new PIXI.Text({ text: initials(token, ficha), style: { fill: 0xffffff, fontSize: Math.max(18, tokenPx * 0.24), fontWeight: "900", align: "center" } });
        label.anchor.set(0.5);
        body.addChild(label);
        wrapper.addChild(body);
        (wrapper as any).__body = body;
      }

      // ── HP bar ────────────────────────────────────────────────────────
      const vida = ficha?.dados?.status?.vida;
      const hpSource = typeof token.hp === "number" && typeof token.max_hp === "number" ? { atual: token.hp, max: token.max_hp } : vida;
      if (hpSource?.max) {
        const hp = clamp(hpSource.atual / hpSource.max, 0, 1);
        const bar = new PIXI.Graphics();
        bar.roundRect(-tokenPx * 0.38 - 1, tokenPx * 0.55 - 1, tokenPx * 0.76 + 2, 7, 4).fill({ color: 0x0b070c, alpha: 0.66 });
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
        .fill({ color: 0x100a12, alpha: 0.74 })
        .stroke({ color: isSelected ? 0xe0b15a : 0xffffff, alpha: isSelected ? 0.45 : 0.1, width: 1 });
      wrapper.addChild(plate, name);

      // ── condition badge dots ──────────────────────────────────────────
      const conditions = tokenConditions(token)
        .filter((c) => !c.startsWith("visual:") && !c.startsWith("cutout:") && !c.startsWith("luz:"))
        .slice(0, 5);
      if (conditions.length > 0) {
        const dotR = Math.max(5, tokenPx * 0.1);
        const totalW = conditions.length * dotR * 2 + (conditions.length - 1) * 3;
        conditions.forEach((cond, i) => {
          const color = CONDITION_HEX[cond.toLowerCase()] ?? 0x8e7c5d;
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
  }, [fichasMap, pixiReady, scenePreferences.toolMode, selectedTokenId, size.width, tokens]);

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
  }, [measureLine, pixiReady, scenePreferences.gridSize]);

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
    measure: "Régua de medição",
    fog: "Névoa de guerra",
    select: "",
  }[scenePreferences.toolMode] ?? "";

  // girou o aparelho: enquadra a cena de novo no formato novo
  const portrait = size.height >= size.width;
  const lastPortraitRef = useRef<boolean | null>(null);
  useEffect(() => {
    const before = lastPortraitRef.current;
    lastPortraitRef.current = portrait;
    if (before === null || before === portrait || !window.matchMedia("(pointer: coarse)").matches) return;
    camVelRef.current = { x: 0, y: 0 };
    const framing = computeFraming();
    if (framing) setCameraTarget(framing);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portrait]);

  return (
    <div
      ref={hostRef}
      className="fixed inset-0 overflow-hidden touch-none select-none bg-[#09060a]"
      data-aq-board=""
      style={{
        cursor: scenePreferences.toolMode === "fog" ? "crosshair" : scenePreferences.toolMode === "measure" ? "crosshair" : "default",
        background:
          "radial-gradient(ellipse 80% 60% at 50% 45%, #1a1220 0%, #0d0a10 55%, #050307 100%)",
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={() => { hoverTokenRef.current = null; }}
      onContextMenu={(event) => {
        event.preventDefault();
        if (scenePreferences.toolMode !== "select") return;
        const token = hitOverlayAt(event.clientX, event.clientY) ?? hitTokenAt(screenToWorld(pointerFromEvent(event.nativeEvent as unknown as PointerEvent)));
        if (token) openRadial(token.id, event.clientX, event.clientY);
      }}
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
          {mapaUrl && mapFallback ? (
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

      {/* luz de cena + nevoa do Outro Lado (tela, acima das minis) */}
      <div className="aq-table-lamp pointer-events-none absolute inset-0 z-[6]" aria-hidden="true" />
      <div className="aq-table-smoke pointer-events-none absolute inset-0 z-[6]" aria-hidden="true">
        <span />
        <span />
      </div>

      {/* escuridao dinamica (poças de luz nos personagens) */}
      <canvas
        ref={lightingRef}
        className="pointer-events-none fixed inset-0 z-[9] h-full w-full"
        aria-hidden="true"
        style={{ opacity: 0, transition: "opacity 500ms ease" }}
      />
      {/* miniaturas em pe: ordenadas por profundidade dentro desta camada */}
      <div className="pointer-events-none absolute inset-0 z-[4]" aria-hidden="true">
        {tokenImageOverlays.map((tokenImage) => (
          <div
            key={tokenImage.id}
            ref={(element) => {
              if (element) overlayDivRefs.current.set(tokenImage.id, element);
              else overlayDivRefs.current.delete(tokenImage.id);
            }}
            className="pointer-events-none"
            style={tokenImage.wrapperStyle}
          >
            <div
              ref={(element) => {
                if (element) poseDivRefs.current.set(tokenImage.id, element);
                else poseDivRefs.current.delete(tokenImage.id);
              }}
              className="aq-mini-pose"
              style={{ transformOrigin: `50% ${tokenImage.yAnchor * 100}%` }}
            >
              <img
                src={tokenImage.url}
                alt=""
                title={tokenImage.label}
                draggable={false}
                className={`h-full w-full max-w-none ${tokenImage.mode === "standee" ? "aq-token-sway aq-mini-standee" : "aq-token-bob aq-mini-disc"}`}
                style={tokenImage.imgStyle}
              />
            </div>
          </div>
        ))}
      </div>

      {/* menu circular do token */}
      {radial
        ? (() => {
            const token = tokens.find((entry) => entry.id === radial.tokenId);
            if (!token || (token.visible_to_players === false && !canEditScene)) return null;
            const conds = tokenConditions(token);
            const downed = conds.some((c) => DOWN_CONDITIONS.includes(conditionName(c)));
            const lightTag = conds.find((c) => c.startsWith("luz:"));
            const lightCycle: Array<number | null> = [null, 0, 4, 7];
            const lightNow = lightTag ? Number(lightTag.slice(4)) : null;
            const lightNext = lightCycle[(Math.max(0, lightCycle.indexOf(lightNow)) + 1) % lightCycle.length];
            const close = () => setRadial(null);
            const actions = [
              { key: "info", label: "Detalhes", icon: <Info size={17} />, run: () => onSelectToken(token) },
              { key: "focus", label: "Focar", icon: <Crosshair size={17} />, run: () => window.dispatchEvent(new CustomEvent("aq-camera-focus", { detail: { tokenIds: [token.id], reason: "turn", force: true } })) },
              { key: "ping", label: "Ping", icon: <MapPin size={17} />, run: () => window.dispatchEvent(new CustomEvent("aq-map-ping-request", { detail: { x: token.x, y: token.y } })) },
              // com outro token selecionado (painel aberto), este vira o alvo do ataque
              ...(selectedTokenId && selectedTokenId !== token.id && token.ficha_id
                ? [{ key: "target", label: "Atacar", icon: <Swords size={17} />, run: () => window.dispatchEvent(new CustomEvent("aq:combat-target", { detail: { tokenId: token.id } })) }]
                : []),
              ...(token.ficha_id && canOpenFicha?.(token.ficha_id)
                ? [{ key: "sheet", label: "Ficha", icon: <ScrollText size={17} />, run: () => window.dispatchEvent(new CustomEvent("aq:open-ficha", { detail: { fichaId: token.ficha_id } })) }]
                : []),
              ...(canEditScene
                ? [
                    {
                      key: "light",
                      label: lightNext === null ? "Luz padrão" : lightNext === 0 ? "Apagar luz" : lightNext === 4 ? "Lanterna" : "Holofote",
                      icon: <Flame size={17} />,
                      run: () => {
                        const base = conds.filter((c) => !c.startsWith("luz:"));
                        void patchToken(token.id, { conditions: lightNext === null ? base : [...base, `luz:${lightNext}`] });
                      },
                    },
                    {
                      key: "hide",
                      label: token.visible_to_players === false ? "Revelar" : "Ocultar",
                      icon: token.visible_to_players === false ? <Eye size={17} /> : <EyeOff size={17} />,
                      run: () => void patchToken(token.id, { visible_to_players: token.visible_to_players === false }),
                    },
                    {
                      key: "reveal",
                      label: "Aparição",
                      icon: <Sparkles size={17} />,
                      run: () => window.dispatchEvent(new CustomEvent("aq:threat-reveal", { detail: { tokenId: token.id } })),
                    },
                    {
                      key: "down",
                      label: downed ? "Levantar" : "Derrubar",
                      icon: <Skull size={17} />,
                      run: () => {
                        const base = conds.filter((c) => !DOWN_CONDITIONS.includes(conditionName(c)));
                        void patchToken(token.id, { conditions: downed ? base : [...base, "caido"] });
                      },
                    },
                  ]
                : []),
            ];
            const R = 78;
            return (
              <>
                {/* o tabuleiro captura o ponteiro: o menu nao deixa o toque descer ate ele */}
                <button type="button" className="fixed inset-0 z-[70] cursor-default bg-black/25" aria-label="Fechar menu do token" onPointerDown={(event) => event.stopPropagation()} onClick={close} onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); close(); }} />
                <div className="aq-radial fixed z-[71]" style={{ left: radial.x, top: radial.y }} role="menu" aria-label={`Ações de ${tokenName(token, null)}`} onPointerDown={(event) => event.stopPropagation()} onPointerUp={(event) => event.stopPropagation()}>
                  <div className="aq-radial-hub">{tokenName(token, null)}</div>
                  {actions.map((action, index) => {
                    const angle = -Math.PI / 2 + (index / actions.length) * Math.PI * 2;
                    return (
                      <button
                        key={action.key}
                        type="button"
                        role="menuitem"
                        className="aq-radial-item"
                        style={{ "--rx": `${(Math.cos(angle) * R).toFixed(1)}px`, "--ry": `${(Math.sin(angle) * R).toFixed(1)}px`, "--i": index } as React.CSSProperties}
                        onClick={() => {
                          action.run();
                          close();
                        }}
                      >
                        {action.icon}
                        <span>{action.label}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            );
          })()
        : null}

      {/* circulos rituais no chao (posicionados pelo ticker) */}
      {rituals.map((ritual) => (
        <div
          key={ritual.id}
          ref={(el) => { if (el) ritualElRefs.current.set(ritual.id, el); else ritualElRefs.current.delete(ritual.id); }}
          className="aq-floor-ritual pointer-events-none absolute left-0 top-0 z-[56]"
          style={{ "--rc": ritual.color, "--rg": ritual.glow } as React.CSSProperties}
          aria-hidden="true"
        >
          <svg viewBox="-50 -50 100 100"><circle r="46" /><circle r="38" /><polygon points="0,-38 33,19 -33,19" /><polygon points="0,38 33,-19 -33,-19" /></svg>
        </div>
      ))}

      {/* baloes de fala dos personagens (posicionados pelo ticker) */}
      {speech.map((bubble) => (
        <div
          key={bubble.id}
          ref={(el) => { if (el) speechElRefs.current.set(bubble.id, el); else speechElRefs.current.delete(bubble.id); }}
          className="aq-speech pointer-events-none absolute left-0 top-0 z-[58]"
          role="status"
        >
          {bubble.text}
        </div>
      ))}

      {/* arquivos da mesa presos no mapa (posicionados pelo ticker) */}
      {boardHandouts.map((paper) => (
        <button
          key={paper.id}
          type="button"
          ref={(el) => { if (el) paperElRefs.current.set(paper.id, el); else paperElRefs.current.delete(paper.id); }}
          className="aq-board-paper absolute left-0 top-0 z-[57]"
          data-hidden={!paper.visible}
          data-kind={paper.tipo}
          title={paper.visible ? paper.titulo : `${paper.titulo} (escondido dos jogadores)`}
          aria-label={`Ver arquivo: ${paper.titulo}`}
          onPointerDown={(event) => {
            event.stopPropagation();
            if (!onMoveBoardHandout || event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            paperDragRef.current = { id: paper.id, pointerId: event.pointerId, sx: event.clientX, sy: event.clientY, moved: false, pos: { x: paper.x, y: paper.y } };
          }}
          onPointerMove={(event) => {
            const drag = paperDragRef.current;
            if (!drag || drag.pointerId !== event.pointerId) return;
            if (!drag.moved && Math.hypot(event.clientX - drag.sx, event.clientY - drag.sy) < 6) return;
            drag.moved = true;
            drag.pos = screenToWorld(pointerFromEvent(event.nativeEvent as unknown as PointerEvent));
            onMoveBoardHandout?.(drag.id, drag.pos, false);
          }}
          onPointerUp={(event) => {
            const drag = paperDragRef.current;
            if (drag && drag.pointerId === event.pointerId) {
              paperDragRef.current = null;
              if (drag.moved) {
                onMoveBoardHandout?.(drag.id, drag.pos, true);
                return;
              }
            }
            onInspectHandout?.(paper.handoutId);
          }}
          onPointerCancel={() => { paperDragRef.current = null; }}
          onWheel={(event) => event.stopPropagation()}
        >
          <span className="aq-board-paper-pin" aria-hidden="true" />
          {paper.imageUrl ? (
            <HandoutImg src={paper.imageUrl} alt="" draggable={false} />
          ) : (
            <ScrollText size={18} aria-hidden="true" />
          )}
          <span className="aq-board-paper-title">{paper.titulo}</span>
          {!paper.visible ? <EyeOff size={11} className="aq-board-paper-hidden" aria-hidden="true" /> : null}
        </button>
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
          className="pointer-events-none absolute z-50 rounded-2xl border border-yellow-400/40 bg-[#100a12]/90 px-3 py-1.5 text-center backdrop-blur-sm"
          style={{ transform: "translateX(-50%)" }}
        >
          <div className="text-sm font-black text-yellow-300">{measureDistanceLabel.meters}m</div>
          <div className="text-[9px] font-bold uppercase tracking-widest text-yellow-500/70">{measureDistanceLabel.cells} quadrados</div>
        </div>
      )}

      {/* walls mode: dicas e acoes */}
      {scenePreferences.toolMode === "walls" && canEditScene ? (
        <div className="fixed left-1/2 top-[11rem] z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-2xl border border-[#e0b15a]/20 md:top-[4.6rem] md:max-w-[min(40rem,calc(100vw-34rem))] bg-[#0e0910]/90 px-4 py-2 backdrop-blur-md">
          <div className="text-[10px] font-black uppercase tracking-widest text-white/60">
            {wallEraser ? "Toque numa parede para apagar" : "Arraste para erguer parede · toque nela: porta / abrir"}
          </div>
          <button type="button" onClick={() => setWallEraser((v) => !v)} aria-pressed={wallEraser} className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.12em] transition active:scale-95 ${wallEraser ? "border-[#e0b15a]/60 bg-[#e0b15a]/18 text-[#f3d9a0]" : "border-white/12 text-white/60"}`}>
            <Eraser size={12} /> Borracha
          </button>
          <button type="button" onClick={() => setPlayerPreview((v) => !v)} aria-pressed={playerPreview} title="Ver a cena como os jogadores veem" className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.12em] transition active:scale-95 ${playerPreview ? "border-[#e0b15a]/60 bg-[#e0b15a]/18 text-[#f3d9a0]" : "border-white/12 text-white/60"}`}>
            <Eye size={12} /> Visão dos jogadores
          </button>
          <button type="button" onClick={() => { if (wallsRef.current.length && window.confirm("Apagar todas as paredes desta cena?")) updateWalls([]); }} className="flex items-center gap-1.5 rounded-full border border-red-400/25 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-red-200/80 transition active:scale-95">
            <Trash2 size={12} /> Limpar
          </button>
          <span className="flex items-center gap-1 text-[10px] font-bold text-white/40"><DoorOpen size={12} /> {walls.length}</span>
        </div>
      ) : null}

      {/* fog mode overlay hint */}
      {scenePreferences.toolMode === "fog" && (
        <div className="fixed left-1/2 top-[11rem] z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-2xl md:top-[4.6rem] border border-[#e0b15a]/16 bg-[#100a12]/88 px-4 py-2 backdrop-blur-md">
          <div className="text-[10px] font-black uppercase tracking-widest text-white/60">
            Arraste para cobrir · toque em célula coberta para revelar
          </div>
          {canEditScene ? (
            <button
              type="button"
              onClick={toggleAutoReveal}
              aria-pressed={autoReveal}
              title="Personagens de jogador revelam a névoa ao andar"
              className={`flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] transition active:scale-95 ${autoReveal ? "border-[#e0b15a]/55 bg-[#e0b15a]/18 text-[#f8edd6]" : "border-white/12 text-white/50 hover:text-white/80"}`}
            >
              {autoReveal ? <Eye size={12} /> : <EyeOff size={12} />}
              Revelar ao andar
            </button>
          ) : null}
        </div>
      )}

      <div className="pointer-events-none fixed inset-0 z-10 bg-[radial-gradient(ellipse_at_center,transparent_60%,rgba(6,4,6,0.42)_100%)]" />
      <div className="aq-hud-fade aq-zoom-dock-v2 fixed right-2 top-[128px] z-40 flex items-center gap-1 rounded-full border border-[#e0b15a]/16 bg-[#100a12]/82 px-1.5 py-1 shadow-[0_10px_34px_rgba(0,0,0,0.4)] backdrop-blur-xl md:right-4 md:top-[4.6rem] md:gap-1.5 md:px-2 md:py-1.5">
        <button className="rounded-full border border-[#e0b15a]/18 bg-gradient-to-b from-[#432e49]/80 to-[#1c121f]/80 p-2 text-white shadow-[inset_0_1px_0_rgba(248,236,213,0.12)] transition hover:border-[#e0b15a]/45 active:scale-90 md:p-2.5" onClick={() => zoomAt({ x: size.width / 2, y: size.height / 2 }, targetCamRef.current.zoom * 1.12)} aria-label="Aproximar">
          <Plus size={14} />
        </button>
        <button className="rounded-full border border-[#e0b15a]/18 bg-gradient-to-b from-[#432e49]/80 to-[#1c121f]/80 p-2 text-white shadow-[inset_0_1px_0_rgba(248,236,213,0.12)] transition hover:border-[#e0b15a]/45 active:scale-90 md:p-2.5" onClick={() => zoomAt({ x: size.width / 2, y: size.height / 2 }, targetCamRef.current.zoom * 0.88)} aria-label="Afastar">
          <Minus size={14} />
        </button>
        <button className="rounded-full border border-[#e0b15a]/18 bg-gradient-to-b from-[#432e49]/80 to-[#1c121f]/80 p-2 text-white shadow-[inset_0_1px_0_rgba(248,236,213,0.12)] transition hover:border-[#e0b15a]/45 active:scale-90 md:p-2.5" onClick={() => { camVelRef.current = { x: 0, y: 0 }; setCameraTarget(computeFraming() ?? { ...DEFAULT_CAMERA }); }} aria-label="Enquadrar a cena">
          <RotateCcw size={14} />
        </button>
        <button
          className={`rounded-full border p-2 transition md:p-2.5 ${followCam ? "border-[#e0b15a]/60 bg-[#e0b15a]/20 text-[#f3d9a0]" : "border-[#e0b15a]/18 text-white hover:border-[#e0b15a]/45 active:scale-90"}`}
          onClick={() => setFollowCam((v) => !v)}
          aria-label="Câmera segue a ação"
          aria-pressed={followCam}
          title={followCam ? "Câmera segue turno, combate e pings" : "Câmera livre"}
        >
          {followCam ? <Video size={14} /> : <VideoOff size={14} />}
        </button>
        <button
          className={`rounded-full border p-2 transition md:p-2.5 ${perspective ? "border-[#e0b15a]/60 bg-[#e0b15a]/20 text-[#f8edd6]" : "border-[#e0b15a]/18 bg-gradient-to-b from-[#432e49]/80 to-[#1c121f]/80 text-white shadow-[inset_0_1px_0_rgba(248,236,213,0.12)] hover:border-[#e0b15a]/45 active:scale-90"}`}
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
        <div className="pointer-events-none fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full border border-[#e0b15a]/20 bg-[#100a12]/85 px-4 py-2 text-center text-[10px] font-black uppercase tracking-[0.22em] text-[#f3deb3] backdrop-blur-md">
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
