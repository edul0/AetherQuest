"use client";

import { SigilLoader } from "@/src/components/ui/Sigil";
import { DiceRoll3D, sanitizeDiceEvent } from "@/src/components/vtt/DiceRoll3D";
import CombatHud from "@/src/components/vtt/CombatHud";
import SpellFx from "@/src/components/fx/SpellFx";
import SessionReport from "@/src/components/vtt/SessionReport";
import GmNotes from "@/src/components/vtt/GmNotes";
import { ELEMENTS, sanitizeSpellCast, type SpellCast } from "@/src/lib/elements";
import { withFreshSession } from "@/src/lib/supabase";
import { actionsForSystem, conditionTags, endTurnTags, gameConditions, healRangeMeters, sameTags, startTurnTags, toggleAction, tokenDistanceMeters, usedActions } from "@/src/lib/combatConditions";
import TurnStrip from "@/src/components/vtt/TurnStrip";
import { getCombatResource, type CombatResourceKey } from "@/src/lib/combat";
import { cutoutExt, removeBackground } from "@/src/lib/cutout";
import casaVarela from "@/src/lib/adventures/casaVarela";
import { criarAventura } from "@/src/lib/adventures/criar";
import { ROTEIRO_TIPO } from "@/src/lib/adventures/types";
import { onResync, useConnection } from "@/src/lib/resync";
import { montarPersonagem, PERSONAGENS_PRONTOS, type PersonagemPronto } from "@/src/lib/personagensProntos";
import SomPanel from "@/src/components/vtt/SomPanel";
import { useTrilha } from "@/src/hooks/useTrilha";
import MenteFx from "@/src/components/fx/MenteFx";
import SussurroOverlay from "@/src/components/fx/SussurroOverlay";
import GrupoBar from "@/src/components/vtt/GrupoBar";
import { cenaLembrada, lembrarCena, lerPersonagens, ordenarCenas, type MembroDoGrupo } from "@/src/lib/cenas";
import QuadroCaso from "@/src/components/vtt/QuadroCaso";
import SegredosTab from "@/src/components/vtt/SegredosTab";
import { useSegredos } from "@/src/hooks/useSegredos";
import { applyToSheet } from "@/src/lib/sheetCombat";
import HealTarget, { type HealOption } from "@/src/components/vtt/HealTarget";
import { BESTIARY_ALL, ORDEM_BESTIARY, monsterImage, type BestiaryMonster } from "@/src/lib/bestiary";
import { IDLE_COMBAT, entryName, initiativeOrder, rollInitiative, sanitizeCombatState, type CombatState, type OrderEntry } from "@/src/lib/turnOrder";
import { sanitizeCombatPayload, sanitizeDamageRequest, sanitizePing, type SafeDamageRequest } from "@/src/lib/realtimeGuards";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import HandoutImg from "@/src/components/vtt/HandoutImg";
import { HANDOUT_IMAGE_PREFIX } from "@/src/lib/handoutImage";
import HandoutForm, { type HandoutDraft } from "@/src/components/vtt/HandoutForm";
import { displayFont as cinzel, bodyFont as inter, osdFont } from "@/src/lib/fonts";
import { Archive, ArrowLeft, Copy, Crosshair, Eye, KeyRound, Layers3, Maximize2, Menu, Minimize2, Pencil, Plus, ScrollText, Skull, Sparkles, Swords, Trash2, Users, Volume2, VolumeX, X, MessageSquare, SlidersHorizontal, EyeOff, MapPin, Dices, NotebookPen, Waypoints } from "lucide-react";
import { TestComposer, TestPrompt } from "@/src/components/vtt/TestRequest";
import { rollSkillTest, sanitizeTestRequest, sanitizeTestResult, skillsForSystems, type TestRequest, type TestResult } from "@/src/lib/skillTest";
import { getSessionWithTimeout, supabase } from "@/src/lib/supabase";
import { FichaVTTSnapshot, Handout, SceneViewPreferences, Token } from "@/src/lib/types";
import type { CinematicCombatPayload, CombatTargetOption } from "@/src/components/vtt/Tokenpanel";
import type { DiceFxPayload } from "@/src/components/vtt/Chat";
import { DEFAULT_SCENE_VIEW_PREFERENCES, normalizeScenePreferences } from "@/src/lib/vttScenePreferences";
import { PRESETS } from "@/src/lib/constants";
import { useHandoutsSync } from "@/src/hooks/useHandoutsSync";
import { useWakeLock } from "@/src/hooks/useWakeLock";
import { useAmbientAudio } from "@/src/hooks/useAmbientAudio";
import { bindSfxUnlock, isSfxEnabled, playSfx, setSfxEnabled } from "@/src/lib/sfx";
import { PageLayout, PageShell, Card, CardHeader, CardContent, Button, Input, Badge, Alert, Select, H1, H2, Body, Caption, StatCard, StatGrid, Separator, FormGroup } from "@/src/components/ui";
import type { SelectOption } from "@/src/components/ui/Select";

const VTTCanvas = dynamic(() => import("@/src/components/vtt/VTTCanvas"), { ssr: false });
const SceneNav = dynamic(() => import("@/src/components/vtt/SceneNav"), { ssr: false });
const VTTControls = dynamic(() => import("@/src/components/vtt/VTTControls"), { ssr: false });
const TokenPanel = dynamic(() => import("@/src/components/vtt/Tokenpanel"), { ssr: false });
const Chat = dynamic(() => import("@/src/components/vtt/Chat"), { ssr: false });
const HandoutViewer = dynamic(() => import("@/src/components/vtt/HandoutViewer"), { ssr: false });
const InitiativeTracker = dynamic(() => import("@/src/components/vtt/Initiativetracker"), { ssr: false });


type MesaRole = "mestre" | "jogador" | null;

// Transicao: enquanto a migracao 20261223 (canal privado) nao estiver confirmada
// no banco, a mesa pode voltar ao canal publico. Defina
// NEXT_PUBLIC_TABLE_CHANNEL_PUBLIC_FALLBACK=0 (ou mude o padrao abaixo) depois.
const ALLOW_PUBLIC_TABLE_CHANNEL = process.env.NEXT_PUBLIC_TABLE_CHANNEL_PUBLIC_FALLBACK !== "0";

type Sala = {
  id: string;
  nome: string;
  user_id?: string | null;
  status?: string | null;
};

type Cena = {
  id: string;
  sala_id: string;
  nome: string;
  mapa_url?: string | null;
  grid_size?: number | null;
  grid_opacity?: number | null;
  show_grid?: boolean | null;
  map_scale?: number | null;
  map_offset_x?: number | null;
  map_offset_y?: number | null;
  snap_to_grid?: boolean | null;
  ambiance?: string | null;
  darkness?: boolean | null;
};

type FichaListItem = {
  id: string;
  user_id?: string | null;
  nome_personagem: string;
  sistema_preset: string;
};

type MesaClientProps = {
  inviteCode?: string;
  /** lado escolhido na tela inicial (fita do mestre ou do jogador) */
  initialRole?: "mestre" | "jogador";
};

type RecentSession = {
  id: string;
  nome_sala: string;
  codigo: string;
  ultimo_acesso: string;
};

const RECENT_SESSIONS_KEY = "aetherquest:recent-sessions";

/** Faixa de gravacao da mesa: REC, tempo de sessao e a cena; pisca vermelho em combate. */
function MesaFootage({ label, recording }: { label: string; recording: boolean }) {
  const [tc, setTc] = useState("00:00:00");
  useEffect(() => {
    const start = performance.now();
    const p2 = (n: number) => String(n).padStart(2, "0");
    const timer = window.setInterval(() => {
      const t = Math.floor((performance.now() - start) / 1000);
      setTc(`${p2(Math.floor(t / 3600))}:${p2(Math.floor(t / 60) % 60)}:${p2(t % 60)}`);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <div className="aq-mesa-footage" data-recording={recording} aria-hidden="true">
      <span className="aq-mesa-footage-osd"><i /> {recording ? "REC" : "PLAY"} {tc}</span>
      {label ? <span className="aq-mesa-footage-label">{label}</span> : null}
    </div>
  );
}

function roomCode(id: string) {
  return id.replace(/-/g, "").slice(0, 8).toUpperCase();
}

function normalizeCode(value: string) {
  return value.trim().replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

function findSalaByCode(salas: Sala[], value: string) {
  const code = normalizeCode(value);
  if (!code) return null;
  return salas.find((sala) => sala.status !== "arquivada" && (sala.id.replace(/-/g, "").toUpperCase() === code || roomCode(sala.id) === code)) ?? null;
}

function roomStatusLabel(sala: Sala) {
  return sala.status === "arquivada" ? "finalizada" : "em curso";
}

function readRecentSessions() {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_SESSIONS_KEY);
    if (!raw) return [];
    return (JSON.parse(raw) as RecentSession[]).filter((session) => session?.id && session?.codigo).slice(0, 5);
  } catch {
    return [];
  }
}

function errorMessage(error: unknown) {
  return error && typeof error === "object" && "message" in error ? String((error as { message?: string }).message) : "";
}

function isJwtExpired(error: unknown) {
  const message = errorMessage(error).toLowerCase();
  return message.includes("jwt expired") || message.includes("token has expired") || message.includes("refresh token");
}

function sceneToPreferences(cena: Cena | null, current: SceneViewPreferences): SceneViewPreferences {
  return normalizeScenePreferences({
    ...current,
    gridSize: cena?.grid_size ?? DEFAULT_SCENE_VIEW_PREFERENCES.gridSize,
    gridOpacity: cena?.grid_opacity ?? DEFAULT_SCENE_VIEW_PREFERENCES.gridOpacity,
    showGrid: cena?.show_grid ?? DEFAULT_SCENE_VIEW_PREFERENCES.showGrid,
    mapScale: cena?.map_scale ?? DEFAULT_SCENE_VIEW_PREFERENCES.mapScale,
    mapOffsetX: cena?.map_offset_x ?? DEFAULT_SCENE_VIEW_PREFERENCES.mapOffsetX,
    mapOffsetY: cena?.map_offset_y ?? DEFAULT_SCENE_VIEW_PREFERENCES.mapOffsetY,
    snapToGrid: cena?.snap_to_grid ?? DEFAULT_SCENE_VIEW_PREFERENCES.snapToGrid,
    ambiance: (cena?.ambiance as SceneViewPreferences["ambiance"]) ?? DEFAULT_SCENE_VIEW_PREFERENCES.ambiance,
    darkness: cena?.darkness ?? DEFAULT_SCENE_VIEW_PREFERENCES.darkness,
    toolMode: current.toolMode,
  });
}

function scenePatch(preferences: SceneViewPreferences) {
  return {
    grid_size: preferences.gridSize,
    grid_opacity: preferences.gridOpacity,
    show_grid: preferences.showGrid,
    map_scale: preferences.mapScale,
    map_offset_x: preferences.mapOffsetX,
    map_offset_y: preferences.mapOffsetY,
    snap_to_grid: preferences.snapToGrid,
    ambiance: preferences.ambiance,
    darkness: preferences.darkness,
  };
}

function buildCreatureFichaPayload(userId: string, salaId: string | null, nome: string, monster?: BestiaryMonster | null) {
  const preset = PRESETS.ordem_paranormal;
  const firstClass = preset.classes?.[0];
  const firstRace = preset.racas?.[0];
  const firstOrigin = preset.origens?.[0];
  const firstPath = firstClass?.caminhos?.[0];
  const progressValue = preset.progressMin ?? 1;

  return {
    user_id: userId,
    sala_id: salaId,
    nome_personagem: nome,
    sistema_preset: "ordem_paranormal",
    avatar_url: null,
    dados: {
      tipo_entidade: "monstro",
      nex: progressValue,
      progressao: progressValue,
      classe: firstClass?.nome ?? "Criatura",
      classe_custom: "Criatura",
      trilha: firstPath?.nome ?? "",
      trilha_custom: "Ameaca",
      origem: firstOrigin?.nome ?? "Outro",
      origem_custom: "Bestiario",
      raca: firstRace?.nome ?? "",
      raca_custom: "Monstro",
      deslocamento: firstRace?.deslocamento ?? "9m",
      idade: "",
      altura: "",
      gostos: "Criatura criada pelo mestre para a mesa.",
      avatar_url: "",
      token_images: { portrait: "", top: "", side: "" },
      atributos: {
        forca: 2,
        agilidade: 2,
        destreza: 1,
        vigor: 2,
        intelecto: 1,
        presenca: 1,
        sabedoria: 1,
        carisma: 1,
      },
      rolagens_status: Object.fromEntries((preset.statusRolls ?? []).map((entry) => [entry.key, 0])),
      status: {
        vida: { atual: 20, max: 20 },
        sanidade: { atual: 0, max: 0 },
        pe: { atual: 0, max: 0 },
      },
      habilidades: [
        {
          id: Date.now(),
          nome: "Instinto Hostil",
          desc: "Ajuste este bloco para ataques, habilidades e comportamento da criatura.",
          dado: "-",
          subcat: "Monstro",
          fonte: "Mesa",
        },
      ],
      armas: [],
      pericias: {},
      defesa: { passiva: 12, bloqueio: 0, esquiva: 2 },
      ...(monster ? monsterFichaDados(monster) : {}),
    },
    ...(monster ? { avatar_url: monsterImage(monster) } : {}),
  };
}

type MonsterTemplate = {
  id: string;
  nome: string;
  categoria: string;
  avatar_url: string | null;
  token_side_url: string | null;
  hp: number;
  defesa: number;
  notas: string | null;
};

const ELEMENT_COLORS: Record<string, string> = {
  conhecimento: "#e0b15a",
  energia: "#9a6bff",
  morte: "#9aa0a6",
  sangue: "#c0392b",
  medo: "#f0ebd8",
};

// "bicho pap#U00e3o" -> "Bicho Papão" (nomes que vieram de zip com acentos codificados)
function monsterNameFromFile(fileName: string) {
  const base = fileName.replace(/\.[a-z0-9]+$/i, "").replace(/#U([0-9a-f]{4})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  return base
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((word) => (word.length > 2 || /^[a-z]/i.test(word) ? word.charAt(0).toUpperCase() + word.slice(1) : word))
    .join(" ")
    .slice(0, 60);
}

// elemento pela pasta (Conhecimento/Energia/Morte/Sangue/Medo); senao, a pasta do grupo
function monsterCategoryFromPath(relativePath: string) {
  const parts = relativePath.split("/").slice(0, -1).map((part) => part.replace(/#U([0-9a-f]{4})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))));
  const element = parts.find((part) => ELEMENT_COLORS[part.toLowerCase()]);
  return element ?? parts[0] ?? "Criatura";
}

// ficha de criatura a partir de um monstro importado (numeros provisorios, ajustaveis)
function templateFichaDados(tpl: MonsterTemplate) {
  const art = tpl.token_side_url || tpl.avatar_url || "";
  return {
    classe_custom: tpl.categoria,
    trilha_custom: "Bestiário do mestre",
    gostos: tpl.notas || "",
    avatar_url: art,
    token_images: { portrait: tpl.avatar_url || art, top: "", side: art },
    status: {
      vida: { atual: tpl.hp, max: tpl.hp },
      sanidade: { atual: 0, max: 0 },
      pe: { atual: 0, max: 0 },
    },
    defesa: { passiva: tpl.defesa, bloqueio: 0, esquiva: 0 },
    habilidades: [
      {
        id: Date.now(),
        nome: "Números da criatura",
        desc: "Preencha atributos, ataques e habilidades com os números da ficha oficial (PV e Defesa são provisórios até lá).",
        dado: "-",
        subcat: "Monstro",
        fonte: "Bestiário do mestre",
      },
    ],
  };
}

// numeros e arte de uma criatura do bestiario no formato da ficha do Ordem 1
function monsterFichaDados(monster: BestiaryMonster) {
  const art = monsterImage(monster);
  return {
    ...(monster.elemento ? { elemento: monster.elemento } : {}),
    classe_custom: monster.tipo,
    trilha_custom: monster.vd ? `VD ${monster.vd} · ${monster.tamanho}` : `Ameaça ${monster.ameaca}`,
    gostos: `${monster.resumo}${monster.credito ? ` ${monster.credito}.` : ""}`,
    ...(monster.deslocamento ? { deslocamento: monster.deslocamento } : {}),
    ...(monster.resistencias ? { resistencias: monster.resistencias } : {}),
    ...(monster.vulnerabilidades ? { vulnerabilidades: monster.vulnerabilidades } : {}),
    avatar_url: art,
    token_images: { portrait: art, top: "", side: art },
    atributos: { forca: 1, agilidade: 1, destreza: 1, vigor: 1, intelecto: 1, presenca: 1, sabedoria: 1, carisma: 1, ...monster.atributos },
    status: {
      vida: { atual: monster.pv, max: monster.pv },
      sanidade: { atual: 0, max: 0 },
      pe: { atual: 0, max: 0 },
    },
    pericias: Object.fromEntries(Object.entries(monster.pericias).map(([nome, treino]) => [nome, { treino, outros: 0 }])),
    defesa: { passiva: monster.defesa, bloqueio: 0, esquiva: 0 },
    armas: monster.ataques.map((ataque, i) => ({
      id: Date.now() + i,
      nome: ataque.nome,
      tipo: "Natural",
      habilidade: ataque.pericia,
      dano: ataque.dano,
      critico: ataque.critico,
      alcance: ataque.alcance,
      categoria: 0,
      desc: "",
      melhorias: "",
      maldicoes: "",
      notas: "",
    })),
    habilidades: monster.habilidades.map((hab, i) => ({
      id: Date.now() + 100 + i,
      nome: hab.nome,
      desc: hab.desc,
      dado: hab.dado ?? "-",
      subcat: "Monstro",
      fonte: "Bestiário AetherQuest",
    })),
  };
}

export default function MesaClient({ inviteCode, initialRole }: MesaClientProps) {
  const router = useRouter();
  const [salas, setSalas] = useState<Sala[]>([]);
  const [cenas, setCenas] = useState<Cena[]>([]);
  const [fichas, setFichas] = useState<FichaListItem[]>([]);
  const [tokens, setTokens] = useState<Token[]>([]);
  const [role, setRole] = useState<MesaRole>(inviteCode ? "jogador" : initialRole ?? null);
  const [loading, setLoading] = useState(true);
  const [authReady, setAuthReady] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [salaAtiva, setSalaAtiva] = useState<Sala | null>(null);
  const [cenaAtiva, setCenaAtiva] = useState<Cena | null>(null);
  const [selectedToken, setSelectedToken] = useState<Token | null>(null);
  const [fichasMap, setFichasMap] = useState<Record<string, FichaVTTSnapshot>>({});
  const [scenePreferences, setScenePreferences] = useState<SceneViewPreferences>(DEFAULT_SCENE_VIEW_PREFERENCES);
  const [joinCode, setJoinCode] = useState(inviteCode ?? "");
  const [joinError, setJoinError] = useState("");
  const [joinedAsPlayer, setJoinedAsPlayer] = useState(false);
  const [shellOpen, setShellOpen] = useState(true);
  const [fichaParaTokenId, setFichaParaTokenId] = useState("");
  const [fichaEscolhidaId, setFichaEscolhidaId] = useState("");
  const [tokenLabel, setTokenLabel] = useState("");
  const [monsterName, setMonsterName] = useState("");
  const [monsterPresetId, setMonsterPresetId] = useState("");
  const [bestiaryFilter, setBestiaryFilter] = useState("Todos");
  // monstros importados pelo mestre (imagens dele, salvas em monster_templates)
  const [myMonsters, setMyMonsters] = useState<MonsterTemplate[]>([]);
  const [importingMonsters, setImportingMonsters] = useState<{ done: number; total: number } | null>(null);
  const monsterFilesRef = useRef<HTMLInputElement>(null);
  const monsterFolderRef = useRef<HTMLInputElement>(null);
  const [creatingMonster, setCreatingMonster] = useState(false);
  const [newRoomNameDraft, setNewRoomNameDraft] = useState("");
  const [editingRoomId, setEditingRoomId] = useState<string | null>(null);
  const [editingRoomName, setEditingRoomName] = useState("");
  const [roomNameDraft, setRoomNameDraft] = useState("");
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [mesaError, setMesaError] = useState("");
  const [recentSessions, setRecentSessions] = useState<RecentSession[]>([]);
  const [selectedHandout, setSelectedHandout] = useState<Handout | null>(null);
  const [handoutShelfOpen, setHandoutShelfOpen] = useState(false);
  const [handoutFormOpen, setHandoutFormOpen] = useState(false);
  const [handoutSaving, setHandoutSaving] = useState(false);
  const [handoutFormError, setHandoutFormError] = useState("");
  // quais arquivos ja estao presos no mapa da cena atual (o canvas avisa)
  const [boardHandoutIds, setBoardHandoutIds] = useState<string[]>([]);
  const [combatFx, setCombatFx] = useState<CinematicCombatPayload | null>(null);
  const [diceFx, setDiceFx] = useState<DiceFxPayload | null>(null);
  const [turnBanner, setTurnBanner] = useState<string | null>(null);
  const [sceneIntro, setSceneIntro] = useState<string | null>(null);
  const [initiativeOpen, setInitiativeOpen] = useState(false);
  // combate compartilhado: rodada e vez de quem (mestre comanda, todos veem)
  const [combat, setCombat] = useState<CombatState>(IDLE_COMBAT);
  const [rollingInit, setRollingInit] = useState(false);
  const [damageRequests, setDamageRequests] = useState<SafeDamageRequest[]>([]);
  const patchTokenConditionsRef = useRef<((tokenId: string, conditions: string[]) => void) | null>(null);
  // mestre: aceitar sozinho o dano que os jogadores causam (guardado neste aparelho)
  const [autoDamage, setAutoDamage] = useState(false);
  const autoDamageKey = salaAtiva?.id && currentUserId ? `aq:auto-damage:${currentUserId}:${salaAtiva.id}` : null;
  useEffect(() => {
    // cada sala comeca manual; so liga se o mestre ligou nesta sala
    setAutoDamage(false);
    if (!autoDamageKey) return;
    try { setAutoDamage(window.localStorage.getItem(autoDamageKey) === "1"); } catch { /* sem storage: fica manual */ }
  }, [autoDamageKey]);
  const toggleAutoDamage = (next: boolean) => {
    setAutoDamage(next);
    if (!autoDamageKey) return;
    try { window.localStorage.setItem(autoDamageKey, next ? "1" : "0"); } catch { /* ignora */ }
  };
  const autoHandledRef = useRef<Set<string>>(new Set());
  // entrada do jogador: ele pede, o mestre aceita e coloca o personagem na cena
  const [fichaRequests, setFichaRequests] = useState<Array<{ id: string; fichaId: string; nome: string; sistema: string }>>([]);
  const [fichaRequestState, setFichaRequestState] = useState<null | "pending" | "accepted" | "refused">(null);
  const combatRef = useRef<CombatState>(IDLE_COMBAT);
  // null = ainda nao sabemos; false = banco sem a tabela combat_states (migracao pendente)
  const combatDbOkRef = useRef<boolean | null>(null);
  const handledEndRequestRef = useRef<string | null>(null);
  combatRef.current = combat;
  const roleRef = useRef<MesaRole>(role);
  // pedido de teste do mestre: o mestre acompanha o pedido ativo; o jogador recebe o cartao
  const [testOpen, setTestOpen] = useState(false);
  const [testActive, setTestActive] = useState<TestRequest | null>(null);
  const [testResults, setTestResults] = useState<TestResult[]>([]);
  const [testPrompt, setTestPrompt] = useState<TestRequest | null>(null);
  const testActiveRef = useRef<TestRequest | null>(null);
  testActiveRef.current = testActive;
  const myFichaIdRef = useRef<string | null>(null);
  // aparicao: o mestre apresenta uma criatura e todos veem a cena
  const [threatReveal, setThreatReveal] = useState<{ key: number; name: string; img: string } | null>(null);
  const showThreatRef = useRef<(tokenId: string) => void>(() => {});
  const lastRevealAtRef = useRef(0);
  const lastSayAtRef = useRef(0);
  const fichaDrawerIdRef = useRef<string | null>(null);
  const [spellFx, setSpellFx] = useState<SpellCast | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [quadroOpen, setQuadroOpen] = useState(false);
  const lastSpellAtRef = useRef(0);
  roleRef.current = role;
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  useEffect(() => {
    // som mestre (efeitos + ambiente), salvo por aparelho
    bindSfxUnlock();
    setSoundOn(isSfxEnabled());
  }, []);
  useEffect(() => {
    setSfxEnabled(soundOn);
  }, [soundOn]);
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPersistedRef = useRef("");
  const combatChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const handouts = useHandoutsSync(salaAtiva?.id, cenaAtiva?.id);
  // o mestre escondeu ou apagou o arquivo que estava aberto: fecha
  useEffect(() => {
    if (role === "jogador") setSelectedHandout((current) => (current && !handouts.some((h) => h.id === current.id) ? null : current));
  }, [handouts, role]);
  const activeMesa = Boolean(role && salaAtiva && cenaAtiva && (role === "mestre" || joinedAsPlayer));
  useWakeLock(activeMesa);
  const conectado = useConnection(activeMesa);
  // nunca deixa a tela presa no carregamento: depois de 12s mostra o lobby com aviso
  useEffect(() => {
    if (!loading) return;
    const timer = window.setTimeout(() => {
      setLoading(false);
      setMesaError((current) => current || "A mesa demorou demais para carregar. O servidor pode estar fora do ar; recarregue a página em instantes.");
    }, 12000);
    return () => window.clearTimeout(timer);
  }, [loading]);
  useEffect(() => {
    // durante a mesa o fundo animado global sai de cena (GPU so pro tabuleiro)
    if (!activeMesa) return;
    document.body.dataset.aqStage = "table";
    return () => {
      delete document.body.dataset.aqStage;
    };
  }, [activeMesa]);
  useAmbientAudio(scenePreferences.ambiance, soundOn && activeMesa);
  // com a tela coberta, o tabuleiro quase para de desenhar
  const coberto = quadroOpen || Boolean(selectedHandout);
  useEffect(() => {
    if (!coberto) return;
    document.body.dataset.aqCovered = "1";
    return () => {
      delete document.body.dataset.aqCovered;
    };
  }, [coberto]);
  const [somOpen, setSomOpen] = useState(false);
  const segredos = useSegredos(activeMesa ? salaAtiva?.id ?? null : null, currentUserId);
  const [efeitosMente, setEfeitosMente] = useState(true);
  useEffect(() => {
    try {
      setEfeitosMente(window.localStorage.getItem("aq:efeitos-mente") !== "0");
    } catch {
      /* sem storage: ligado */
    }
  }, []);
  const mudarEfeitosMente = (value: boolean) => {
    setEfeitosMente(value);
    try {
      window.localStorage.setItem("aq:efeitos-mente", value ? "1" : "0");
    } catch {
      /* vale so nesta visita */
    }
  };
  const som = useTrilha({ salaId: activeMesa ? salaAtiva?.id ?? null : null, mestre: role === "mestre", ligado: soundOn, combate: combat.active });

  useEffect(() => {
    const handleFullscreenChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else {
      void document.documentElement.requestFullscreen().catch(() => undefined);
    }
  }, []);

  const openHandoutById = useCallback(
    (handoutId: string) => {
      const found = handouts.find((entry) => entry.id === handoutId);
      if (found) setSelectedHandout(found);
    },
    [handouts],
  );

  const playCombatFx = useCallback((event: CinematicCombatPayload) => {
    setCombatFx(event);
    // camera enquadra atacante e alvo; som do golpe no momento do impacto
    window.dispatchEvent(new CustomEvent("aq-camera-focus", { detail: { tokenIds: [event.attackerTokenId, event.targetTokenId], reason: "combat" } }));
    playSfx(event.hit ? "hit" : "miss", { delayMs: event.hit ? 260 : 180 });
    if (event.crit) playSfx("crit", { delayMs: 420 });
    // combate acontece DENTRO do tabuleiro: avanço do atacante + impacto + dano
    window.dispatchEvent(
      new CustomEvent("aq-combat-lunge", {
        detail: { attackerId: event.attackerTokenId, targetId: event.targetTokenId, hit: event.hit },
      }),
    );
    window.dispatchEvent(
      new CustomEvent("aq-combat-float", {
        detail: {
          tokenId: event.targetTokenId,
          text: event.hit ? `-${event.appliedDamage}` : "ESQUIVOU",
          tone: event.hit ? "damage" : "miss",
        },
      }),
    );
    window.setTimeout(() => {
      setCombatFx((current) => (current?.id === event.id ? null : current));
    }, 2600);
  }, []);

  const playTurnBanner = useCallback((name: string, tokenId?: string) => {
    setTurnBanner(name);
    playSfx("turn");
    if (tokenId) window.dispatchEvent(new CustomEvent("aq-camera-focus", { detail: { tokenIds: [tokenId], reason: "turn" } }));
    window.setTimeout(() => {
      setTurnBanner((current) => (current === name ? null : current));
    }, 2600);
  }, []);

  const playDiceFx = useCallback((event: DiceFxPayload) => {
    setDiceFx(event);
    window.setTimeout(() => {
      setDiceFx((current) => (current?.id === event.id ? null : current));
    }, 3600);
  }, []);

  useEffect(() => {
    if (!salaAtiva?.id || !activeMesa) {
      combatChannelRef.current = null;
      return;
    }

    // canal privado (so membros da sala entram e enviam, conferido pelo banco);
    // se o banco ainda nao tem a migracao 20261223, volta para o canal publico
    let disposed = false;
    let fellBack = false;
    const salaId = salaAtiva.id;
    const build = (isPrivate: boolean) => supabase
      .channel(`combat-fx:${salaId}`, isPrivate ? { config: { private: true } } : undefined)
      .on("broadcast", { event: "cinematic_attack" }, ({ payload }) => {
        const safe = sanitizeCombatPayload(payload);
        if (safe) playCombatFx(safe);
      })
      .on("broadcast", { event: "token_hidden" }, ({ payload }) => {
        const tokenId = (payload as { tokenId?: unknown } | null)?.tokenId;
        if (typeof tokenId !== "string" || tokenId.length > 80) return;
        // qualquer cliente pode mandar broadcast: confirma no banco antes de tirar o token.
        // Com a RLS nova o token oculto nao volta na consulta; sem ela, volta marcado como oculto.
        void (async () => {
          const { data, error } = await supabase.from("tokens").select("id, visible_to_players").eq("id", tokenId).maybeSingle();
          if (error) return;
          if (!data || (data as { visible_to_players?: boolean | null }).visible_to_players === false) {
            window.dispatchEvent(new CustomEvent("aq-token-hidden", { detail: { tokenId } }));
          }
        })();
      })
      .on("broadcast", { event: "cinematic_roll" }, ({ payload }) => {
        // payload vem de outro cliente: valida antes de animar
        const safe = sanitizeDiceEvent(payload);
        if (safe) playDiceFx(safe);
      })
      .on("broadcast", { event: "turn_announce" }, ({ payload }) => {
        const data = (payload ?? {}) as { name?: unknown; tokenId?: unknown };
        const name = typeof data.name === "string" ? data.name.slice(0, 60) : "";
        const tokenId = typeof data.tokenId === "string" ? data.tokenId.slice(0, 80) : undefined;
        if (name) playTurnBanner(name, tokenId);
      })
      .on("broadcast", { event: "map_ping" }, ({ payload }) => {
        const safe = sanitizePing(payload);
        if (safe) window.dispatchEvent(new CustomEvent("aq-map-ping", { detail: safe }));
      })
      .on("broadcast", { event: "token_move" }, ({ payload }) => {
        window.dispatchEvent(new CustomEvent("aq:remote-token-move", { detail: payload }));
      })
      .on("broadcast", { event: "token_say" }, ({ payload }) => {
        // fala do mestre por um token; o mapa so mostra se o token estiver visivel aqui
        const d = (payload ?? {}) as { tokenId?: unknown; text?: unknown };
        if (roleRef.current === "mestre" || typeof d.tokenId !== "string" || d.tokenId.length > 80 || typeof d.text !== "string") return;
        // limite: no maximo uma fala por segundo vinda do canal
        const now = Date.now();
        if (now - lastSayAtRef.current < 1000) return;
        lastSayAtRef.current = now;
        window.dispatchEvent(new CustomEvent("aq:token-say", { detail: { tokenId: d.tokenId, text: d.text.slice(0, 140) } }));
      })
      .on("broadcast", { event: "spell_cast" }, ({ payload }) => {
        const spell = sanitizeSpellCast(payload);
        const now = Date.now();
        if (!spell || now - lastSpellAtRef.current < 1500) return;
        lastSpellAtRef.current = now;
        setSpellFx(spell);
        if (spell.tokenId) window.dispatchEvent(new CustomEvent("aq:token-ritual", { detail: { tokenId: spell.tokenId, element: spell.element } }));
      })
      .on("broadcast", { event: "threat_reveal" }, ({ payload }) => {
        // o canal nao prova quem mandou: o mestre ignora e cada aparelho aceita
        // no maximo uma aparicao a cada 8 s (ninguem prende a tela de outro)
        if (roleRef.current === "mestre") return;
        const now = Date.now();
        if (now - lastRevealAtRef.current < 8000) return;
        const tokenId = (payload as { tokenId?: unknown } | null)?.tokenId;
        if (typeof tokenId === "string" && tokenId.length <= 80) {
          lastRevealAtRef.current = now;
          showThreatRef.current(tokenId);
        }
      })
      .on("broadcast", { event: "test_request" }, ({ payload }) => {
        if (roleRef.current === "mestre") return;
        const req = sanitizeTestRequest(payload);
        const mine = myFichaIdRef.current;
        if (!req || !mine) return;
        if (req.fichaIds && !req.fichaIds.includes(mine)) return;
        setTestPrompt(req);
      })
      .on("broadcast", { event: "test_result" }, ({ payload }) => {
        if (roleRef.current !== "mestre") return;
        const res = sanitizeTestResult(payload);
        const active = testActiveRef.current;
        // broadcast nao prova quem enviou: so aceita resposta do pedido ativo e de quem foi chamado
        if (!res || !active || res.requestId !== active.id) return;
        if (active.fichaIds && !active.fichaIds.includes(res.fichaId)) return;
        setTestResults((cur) => [...cur.filter((r) => r.fichaId !== res.fichaId), res]);
      })
      .on("broadcast", { event: "ficha_request" }, ({ payload }) => {
        if (roleRef.current !== "mestre") return;
        const fichaId = typeof (payload as { fichaId?: unknown } | null)?.fichaId === "string" ? (payload as { fichaId: string }).fichaId.slice(0, 80) : null;
        if (fichaId) window.dispatchEvent(new CustomEvent("aq:ficha-request", { detail: { fichaId } }));
      })
      .on("broadcast", { event: "ficha_decision" }, ({ payload }) => {
        const d = (payload ?? {}) as { fichaId?: unknown; accepted?: unknown };
        if (typeof d.fichaId === "string" && typeof d.accepted === "boolean") window.dispatchEvent(new CustomEvent("aq:ficha-decision", { detail: { fichaId: d.fichaId, accepted: d.accepted } }));
      })
      .on("broadcast", { event: "group_moved" }, ({ payload }) => {
        // so uma dica: a cena de cada um sai do proprio token, lido no banco
        const cenaId = (payload as { cenaId?: unknown } | null)?.cenaId;
        window.dispatchEvent(new CustomEvent("aq:group-moved", { detail: { cenaId: typeof cenaId === "string" ? cenaId.slice(0, 80) : null } }));
      })
      .on("broadcast", { event: "files_changed" }, () => {
        // so um "releia": o que cada um ve continua vindo do banco
        window.dispatchEvent(new CustomEvent("aq:files-changed"));
      })
      .on("broadcast", { event: "damage_request" }, ({ payload }) => {
        // so o mestre recebe; nada e aplicado sem o clique dele
        if (roleRef.current !== "mestre") return;
        const safe = sanitizeDamageRequest(payload);
        if (safe) setDamageRequests((current) => (current.some((r) => r.id === safe.id) ? current : [...current, safe].slice(-6)));
      })
      .on("broadcast", { event: "combat_state" }, ({ payload }) => {
        // reserva para bancos sem a tabela combat_states: o broadcast nao
        // identifica quem envia, entao so vale enquanto o banco nao responde,
        // e o mestre nunca aceita estado vindo de outro aparelho
        if (roleRef.current === "mestre" || combatDbOkRef.current !== false) return;
        const safe = sanitizeCombatState(payload);
        if (!safe || safe.updatedAt > Date.now() + 60_000) return;
        setCombat((current) => (safe.updatedAt >= current.updatedAt ? safe : current));
      });

    let channel = build(true);
    let attempts = 0;
    let retryTimer: number | undefined;
    // quem acabou de entrar pode chegar antes de virar membro: tenta o privado
    // algumas vezes antes de cair no publico (senao ficaria separado da mesa)
    const subscribe = (ch: ReturnType<typeof build>, isPrivate: boolean) =>
      ch.subscribe((status, error) => {
        if (!isPrivate || disposed || fellBack) return;
        if (status === "SUBSCRIBED") {
          attempts = 0;
          return;
        }
        if (status !== "CHANNEL_ERROR" && status !== "TIMED_OUT") return;
        // internet caiu: o canal entra de novo sozinho. So recusa de permissao conta;
        // sem isto, 9 s fora do ar mandavam a pessoa para um canal separado do da mesa
        if (!/unauthorized|permission/i.test(error?.message ?? "")) return;
        attempts += 1;
        void supabase.removeChannel(ch);
        if (attempts < 4) {
          retryTimer = window.setTimeout(() => {
            if (disposed) return;
            channel = build(true);
            combatChannelRef.current = channel;
            subscribe(channel, true);
          }, 1500 * attempts);
          return;
        }
        if (!ALLOW_PUBLIC_TABLE_CHANNEL) {
          // falha fechada: sem canal privado, a mesa fica sem tempo real
          combatChannelRef.current = null;
          console.error("[mesa] canal privado recusado; tempo real da mesa desligado");
          return;
        }
        fellBack = true;
        console.warn("[mesa] canal privado recusado (rode a migracao 20261223); usando o canal publico");
        channel = build(false);
        combatChannelRef.current = channel;
        subscribe(channel, false);
      });
    subscribe(channel, true);

    combatChannelRef.current = channel;

    return () => {
      disposed = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      combatChannelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [activeMesa, playCombatFx, playDiceFx, playTurnBanner, salaAtiva?.id]);

  const publishTurnAnnounce = useCallback(
    (name: string, tokenId?: string) => {
      playTurnBanner(name, tokenId);
      void combatChannelRef.current?.send({
        type: "broadcast",
        event: "turn_announce",
        payload: { name, tokenId },
      });
    },
    [playTurnBanner],
  );

  // ── combate: ordem, rodadas e vez ────────────────────────────────────────
  const turnOrder = useMemo(() => initiativeOrder(tokens, fichasMap), [tokens, fichasMap]);
  const combatKey = salaAtiva?.id ? `aq:combat:${salaAtiva.id}` : null;

  // o mestre retoma o combate se recarregar a pagina
  useEffect(() => {
    if (role !== "mestre" || !combatKey) return;
    try {
      const saved = sanitizeCombatState(JSON.parse(window.localStorage.getItem(combatKey) || "null"));
      if (saved) setCombat(saved);
    } catch {
      /* sem armazenamento local: comeca fora de combate */
    }
  }, [combatKey, role]);

  const commitCombat = useCallback(
    (next: Omit<CombatState, "updatedAt">) => {
      const stamped: CombatState = { ...next, updatedAt: Date.now() };
      setCombat(stamped);
      try {
        if (combatKey) window.localStorage.setItem(combatKey, JSON.stringify(stamped));
      } catch {
        /* ignora: o estado segue valendo nesta aba */
      }
      const salaId = salaAtiva?.id;
      if (!salaId) return;
      void (async () => {
        // fonte da verdade: tabela combat_states (so o mestre escreve, pela RLS)
        const { error } = await supabase.from("combat_states").upsert({
          sala_id: salaId,
          active: stamped.active,
          round: stamped.round,
          turn_token_id: stamped.turnTokenId,
          // dono da vez definido pelo mestre: e o que o banco confere no fim de vez
          turn_owner_id: turnOrder.find((entry) => entry.token.id === stamped.turnTokenId)?.ficha?.user_id ?? null,
          updated_at: new Date(stamped.updatedAt).toISOString(),
        });
        if (error) {
          combatDbOkRef.current = false;
          void combatChannelRef.current?.send({ type: "broadcast", event: "combat_state", payload: stamped });
        } else {
          combatDbOkRef.current = true;
        }
      })();
    },
    [combatKey, salaAtiva?.id, turnOrder],
  );

  // le o estado do combate do banco e acompanha as mudancas
  useEffect(() => {
    const salaId = salaAtiva?.id;
    if (!salaId || !activeMesa) return;
    let alive = true;
    const toState = (row: any): CombatState | null =>
      row && typeof row.active === "boolean"
        ? sanitizeCombatState({ active: row.active, round: row.round, turnTokenId: row.turn_token_id ?? null, updatedAt: Date.parse(row.updated_at) || 0 })
        : null;
    const onRow = (row: any) => {
      if (!row) return;
      if (roleRef.current === "mestre") {
        // pedido de fim de vez validado pelo banco (request_turn_end)
        const reqToken = typeof row.end_request_token_id === "string" ? row.end_request_token_id : null;
        const key = reqToken && row.end_request_at ? `${reqToken}@${row.end_request_at}` : null;
        if (key && key !== handledEndRequestRef.current) {
          handledEndRequestRef.current = key;
          if (combatRef.current.active && combatRef.current.turnTokenId === reqToken) {
            window.dispatchEvent(new CustomEvent("aq:combat-advance"));
          }
        }
        return;
      }
      const state = toState(row);
      if (state) setCombat((current) => (state.updatedAt >= current.updatedAt ? state : current));
    };

    const loadCombat = async () => {
      const { data, error } = await supabase.from("combat_states").select("*").eq("sala_id", salaId).maybeSingle();
      if (!alive) return;
      combatDbOkRef.current = !error;
      if (!error && data) {
        if (roleRef.current === "mestre") {
          // pedido antigo nao conta como novo
          if (data.end_request_token_id && data.end_request_at) handledEndRequestRef.current = `${data.end_request_token_id}@${data.end_request_at}`;
        } else {
          onRow(data);
        }
      }
    };
    void loadCombat();
    const offResync = onResync(() => void loadCombat());

    const channel = supabase
      .channel(`combat-state:${salaId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "combat_states", filter: `sala_id=eq.${salaId}` }, (payload) => onRow((payload as any).new))
      .subscribe();

    return () => {
      alive = false;
      offResync();
      supabase.removeChannel(channel);
    };
  }, [activeMesa, salaAtiva?.id]);

  // token oculto nao revela nome nem posicao no anuncio
  const announceEntry = useCallback(
    (entry: OrderEntry) => {
      const hidden = entry.token.visible_to_players === false;
      publishTurnAnnounce(hidden ? "Ameaça oculta" : entryName(entry), hidden ? undefined : entry.token.id);
    },
    [publishTurnAnnounce],
  );

  const isDeadEntry = (entry: OrderEntry) =>
    (Array.isArray(entry.token.conditions) ? entry.token.conditions : []).some((c) => /^(morto|dead)$/i.test(c));

  const advanceTurn = useCallback(
    (dir: 1 | -1) => {
      const cur = combatRef.current;
      if (!cur.active || !turnOrder.length) return;
      let idx = turnOrder.findIndex((entry) => entry.token.id === cur.turnTokenId);
      let round = cur.round;
      // pula quem esta morto (no maximo uma volta)
      for (let step = 0; step < turnOrder.length; step += 1) {
        idx += dir;
        if (idx >= turnOrder.length) { idx = 0; round += 1; }
        if (idx < 0) { idx = turnOrder.length - 1; round = Math.max(1, round - 1); }
        if (!isDeadEntry(turnOrder[idx])) break;
      }
      const entry = turnOrder[idx];
      commitCombat({ active: true, round, turnTokenId: entry.token.id });
      if (dir === 1) announceEntry(entry);
    },
    [announceEntry, commitCombat, turnOrder],
  );

  const postSystemMessage = useCallback(
    async (content: string) => {
      if (!salaAtiva?.id) return;
      const payload: Record<string, unknown> = { content, sala_id: salaAtiva.id, type: "roll", author_name: "Iniciativa" };
      if (currentUserId) payload.user_id = currentUserId;
      const { error } = await supabase.from("messages").insert([payload]);
      if (error) await supabase.from("messages").insert([{ content, sala_id: salaAtiva.id }]);
    },
    [currentUserId, salaAtiva?.id],
  );

  // rola para todos pelas regras do sistema de cada ficha; grava e avisa no chat
  const rollAllInitiative = useCallback(async () => {
    if (!turnOrder.length) return [] as Array<{ entry: OrderEntry; total: number }>;
    setRollingInit(true);
    playSfx("diceThrow");
    try {
      // cada ficha rola pela regra do proprio sistema; quem nao tem regra (Ordem 2) fica com o valor do mestre
      const results = turnOrder.flatMap((entry) => {
        const roll = rollInitiative(entry.token, entry.ficha);
        return roll ? [{ entry, ...roll }] : [];
      });
      const manual = turnOrder.filter((entry) => !results.some((r) => r.entry.token.id === entry.token.id));
      await Promise.all(results.map(({ entry, total }) => supabase.from("tokens").update({ initiative: total }).eq("id", entry.token.id)));
      setTokens((current) => current.map((token) => {
        const hit = results.find((r) => r.entry.token.id === token.id);
        return hit ? { ...token, initiative: hit.total } : token;
      }));
      const shown = results
        .filter(({ entry }) => entry.token.visible_to_players !== false)
        .sort((a, b) => b.total - a.total)
        .map(({ entry, total, detail }) => `${entryName(entry)} ${total} (${detail})`);
      const manualShown = manual.filter((entry) => entry.token.visible_to_players !== false).map((entry) => entryName(entry));
      const note = manualShown.length ? ` — Ordem 2 sem regra de iniciativa, o mestre define: ${manualShown.join(", ")}` : "";
      if (shown.length || note) void postSystemMessage(`Iniciativa: ${shown.join(" · ")}${note}`);
      return [...results.map(({ entry, total }) => ({ entry, total })), ...manual.map((entry) => ({ entry, total: entry.initiative }))];
    } finally {
      setRollingInit(false);
    }
  }, [postSystemMessage, turnOrder]);

  const startCombat = useCallback(async () => {
    if (!turnOrder.length) return;
    let first = turnOrder[0];
    if (turnOrder.every((entry) => !entry.initiative)) {
      const results = await rollAllInitiative();
      const best = [...results].sort((a, b) => b.total - a.total || entryName(a.entry).localeCompare(entryName(b.entry)))[0];
      if (best) first = best.entry;
    }
    commitCombat({ active: true, round: 1, turnTokenId: first.token.id });
    announceEntry(first);
  }, [announceEntry, commitCombat, rollAllInitiative, turnOrder]);

  const endCombat = useCallback(() => {
    commitCombat({ active: false, round: 1, turnTokenId: null });
  }, [commitCombat]);

  useEffect(() => {
    if (role !== "mestre") return;
    const onAdvance = () => advanceTurn(1);
    window.addEventListener("aq:combat-advance", onAdvance);
    return () => window.removeEventListener("aq:combat-advance", onAdvance);
  }, [advanceTurn, role]);

  // aro dourado no token da vez
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("aq-turn-token", { detail: { tokenId: combat.active ? combat.turnTokenId : null } }));
  }, [combat.active, combat.turnTokenId]);

  const isMyEntry = useCallback(
    (entry: OrderEntry) => Boolean(entry.token.ficha_id && (entry.token.ficha_id === fichaEscolhidaId || (currentUserId && entry.ficha?.user_id === currentUserId))),
    [currentUserId, fichaEscolhidaId],
  );

  // ---- turno guiado: acoes gastas, condicoes com prazo, vez dos monstros ----
  const tokensRef = useRef<Token[]>(tokens);
  tokensRef.current = tokens;
  const turnOrderRef = useRef(turnOrder);
  turnOrderRef.current = turnOrder;
  const turnSeenRef = useRef("");
  const prevTurnRef = useRef<string | null>(null);
  const [bleedingFor, setBleedingFor] = useState<string | null>(null);

  const patchTokenConditions = useCallback((tokenId: string, conditions: string[]) => {
    setTokens((list) => list.map((t) => (t.id === tokenId ? { ...t, conditions } : t)));
    setSelectedToken((sel) => (sel && sel.id === tokenId ? { ...sel, conditions } : sel));
    void (async () => {
      const { error } = await withFreshSession(() => supabase.from("tokens").update({ conditions }).eq("id", tokenId));
      if (error) console.warn("[combate] nao salvou as condicoes do token", error.message);
    })();
  }, []);

  // com os ataques abertos, tocar noutro token no mapa escolhe o alvo (nao troca a selecao)
  const attackArmedRef = useRef(false);
  useEffect(() => {
    const onArmed = (event: Event) => {
      const open = Boolean((event as CustomEvent<{ open?: boolean }>).detail?.open);
      attackArmedRef.current = open;
      if (open) document.body.dataset.aqAiming = "true";
      else delete document.body.dataset.aqAiming;
    };
    window.addEventListener("aq:attack-builder", onArmed);
    return () => {
      window.removeEventListener("aq:attack-builder", onArmed);
      delete document.body.dataset.aqAiming;
    };
  }, []);
  const selectedRef = useRef<Token | null>(null);
  selectedRef.current = selectedToken;
  const selectOrTarget = useCallback((token: Token | null) => {
    const sel = selectedRef.current;
    if (token && attackArmedRef.current && token.ficha_id && sel && sel.id !== token.id) {
      window.dispatchEvent(new CustomEvent("aq:combat-target", { detail: { tokenId: token.id } }));
      return;
    }
    setSelectedToken(token);
  }, []);

  patchTokenConditionsRef.current = patchTokenConditions;

  // so mostra o que este aparelho ja enxerga (token oculto para o jogador nao aparece)
  showThreatRef.current = (tokenId: string) => {
    const token = tokensRef.current.find((t) => t.id === tokenId);
    if (!token) return;
    const ficha = token.ficha_id ? fichasMap[token.ficha_id] : null;
    const imgs = ficha?.dados?.token_images;
    const img = imgs?.portrait || imgs?.side || token.avatar_url || ficha?.avatar_url || ficha?.dados?.avatar_url || imgs?.top || "";
    setThreatReveal({ key: Date.now(), name: ficha?.nome_personagem || token.nome || "Algo", img });
    playSfx("reveal");
  };
  useEffect(() => {
    if (role !== "mestre") return;
    const onReveal = (event: Event) => {
      const tokenId = (event as CustomEvent<{ tokenId?: string }>).detail?.tokenId;
      if (!tokenId) return;
      showThreatRef.current(tokenId);
      void combatChannelRef.current?.send({ type: "broadcast", event: "threat_reveal", payload: { tokenId } });
    };
    window.addEventListener("aq:threat-reveal", onReveal);
    return () => window.removeEventListener("aq:threat-reveal", onReveal);
  }, [role]);
  useEffect(() => {
    if (!threatReveal) return;
    const timer = window.setTimeout(() => setThreatReveal(null), 4600);
    return () => window.clearTimeout(timer);
  }, [threatReveal]);

  // fala no chat vira balao no mapa. Jogador: sobre o proprio personagem,
  // achado pela conta que gravou a mensagem (nunca pelo nome exibido).
  // Mestre: este aparelho manda qual token esta falando (o selecionado dele).
  const selectedTokenRef = useRef<Token | null>(null);
  selectedTokenRef.current = selectedToken;
  const salaOwnerRef = useRef<string | null>(null);
  salaOwnerRef.current = salaAtiva?.user_id ?? null;
  useEffect(() => {
    const onInsert = (event: Event) => {
      const m = (event as CustomEvent<{ content?: unknown; type?: unknown; user_id?: unknown }>).detail;
      if (!m || typeof m.content !== "string" || m.type === "roll" || typeof m.user_id !== "string") return;
      const text = m.content.trim();
      if (!text || text.length > 300) return;
      if (m.user_id === salaOwnerRef.current) {
        // fala do mestre: so o aparelho do proprio mestre decide o token e avisa os outros
        if (m.user_id !== currentUserIdRef.current) return;
        const tokenId = selectedTokenRef.current?.id;
        if (!tokenId) return;
        window.dispatchEvent(new CustomEvent("aq:token-say", { detail: { tokenId, text } }));
        // token escondido dos jogadores: a fala fica so na tela do mestre
        const tok = tokensRef.current.find((t) => t.id === tokenId);
        if (!tok || tok.visible_to_players === false) return;
        void combatChannelRef.current?.send({ type: "broadcast", event: "token_say", payload: { tokenId, text: text.slice(0, 140) } });
        return;
      }
      const own = tokensRef.current.find((t) => t.ficha_id && fichasMapRef.current[t.ficha_id]?.user_id === m.user_id && fichasMapRef.current[t.ficha_id]?.dados?.tipo_entidade !== "monstro");
      if (own) window.dispatchEvent(new CustomEvent("aq:token-say", { detail: { tokenId: own.id, text } }));
    };
    window.addEventListener("aq:chat-insert", onInsert);
    return () => window.removeEventListener("aq:chat-insert", onInsert);
  }, []);
  const currentUserIdRef = useRef<string | null>(null);
  currentUserIdRef.current = currentUserId;
  const fichasMapRef = useRef(fichasMap);
  fichasMapRef.current = fichasMap;

  const isMonsterEntry = useCallback((entry: OrderEntry | null | undefined) => entry?.ficha?.dados?.tipo_entidade === "monstro", []);

  // abre os ataques da criatura ja mirando no personagem mais perto
  const startMonsterAttack = useCallback((entry: OrderEntry) => {
    setSelectedToken(entry.token);
    const from = entry.token;
    let best: Token | null = null;
    let bestD = Infinity;
    for (const t of tokensRef.current) {
      if (t.id === from.id || !t.ficha_id) continue;
      const f = fichasMap[t.ficha_id];
      if (!f || f.dados?.tipo_entidade === "monstro") continue;
      const d = Math.hypot((t.x ?? 0) - (from.x ?? 0), (t.y ?? 0) - (from.y ?? 0));
      if (d < bestD) { bestD = d; best = t; }
    }
    if (!best) return;
    const targetId = best.id;
    const attackerId = from.id;
    // espera o painel montar com o token novo (ele zera o alvo ao trocar);
    // o evento diz para qual atacante e, e um pedido antigo e cancelado
    if (monsterTimerRef.current) window.clearTimeout(monsterTimerRef.current);
    monsterTimerRef.current = window.setTimeout(() => {
      monsterTimerRef.current = undefined;
      window.dispatchEvent(new CustomEvent("aq:combat-target", { detail: { tokenId: targetId, attackerId } }));
    }, 260);
  }, [fichasMap]);
  const monsterTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!combat.active || !combat.turnTokenId) {
      turnSeenRef.current = "";
      prevTurnRef.current = null;
      setBleedingFor(null);
      return;
    }
    const key = `${combat.round}:${combat.turnTokenId}`;
    if (turnSeenRef.current === key) return;
    const joining = turnSeenRef.current === "";
    turnSeenRef.current = key;
    // a lista de iniciativa cobre o painel do token: a faixa do turno assume ao comecar
    if (joining) setInitiativeOpen(false);
    const prevId = prevTurnRef.current;
    prevTurnRef.current = combat.turnTokenId;

    const order = turnOrderRef.current;
    const entry = order.find((e) => e.token.id === combat.turnTokenId) ?? null;
    if (!entry) return;
    window.dispatchEvent(new CustomEvent("aq-camera-focus", { detail: { tokenIds: [entry.token.id], reason: "turn", force: true } }));

    if (role !== "mestre") {
      if (isMyEntry(entry)) setSelectedToken(entry.token);
      return;
    }

    // so o mestre grava, e so quando a vez anda para a frente (voltar nao conta rodada)
    const prevIdx = prevId ? order.findIndex((e) => e.token.id === prevId) : -1;
    const idx = order.findIndex((e) => e.token.id === entry.token.id);
    // "para a frente" pula os mortos, como o avancar de turno faz
    let forward = false;
    if (!joining && prevIdx >= 0 && order.length > 0 && idx >= 0) {
      for (let k = 1; k <= order.length; k += 1) {
        const at = (prevIdx + k) % order.length;
        if (at === idx) { forward = true; break; }
        if (!isDeadEntry(order[at])) break;
      }
    }
    const sameToken = prevId === entry.token.id;
    let endedTags: string[] | null = null;
    if (forward && prevId) {
      const prevTok = tokensRef.current.find((t) => t.id === prevId);
      if (prevTok) {
        const { next } = endTurnTags(prevTok.conditions);
        // combatente sozinho: fim e inicio da vez viram uma gravacao so
        if (sameToken) endedTags = next;
        else if (!sameTags(prevTok.conditions, next)) patchTokenConditions(prevId, next);
      }
    }
    if (!joining) {
      const base = endedTags ?? entry.token.conditions ?? [];
      const fresh = startTurnTags(base);
      if (!sameTags(entry.token.conditions, fresh)) patchTokenConditions(entry.token.id, fresh);
      setBleedingFor(gameConditions(base).some((c) => c.name.toLowerCase() === "sangrando") ? entry.token.id : null);
    }
    if (isMonsterEntry(entry)) startMonsterAttack(entry);
    else setSelectedToken(entry.token);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [combat.active, combat.round, combat.turnTokenId, role]);

  const turnEntry = useMemo(
    () => (combat.active && combat.turnTokenId ? turnOrder.find((e) => e.token.id === combat.turnTokenId) ?? null : null),
    [combat.active, combat.turnTokenId, turnOrder],
  );

  // o banco confere se o token da vez e de uma ficha deste jogador antes de aceitar
  // repassa o movimento local de token para os outros aparelhos
  useEffect(() => {
    const onMoved = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      void combatChannelRef.current?.send({ type: "broadcast", event: "token_move", payload: detail });
    };
    window.addEventListener("aq:token-moved", onMoved);
    return () => window.removeEventListener("aq:token-moved", onMoved);
  }, []);

  // barra do celular: abrir um painel fecha os outros (nada empilhado)
  const closeOtherPanels = (keep: "chat" | "ficha" | "turno" | "cena" | "menu" | "teste" | "notas" | "quadro") => {
    if (keep !== "quadro") setQuadroOpen(false);
    if (keep !== "teste") setTestOpen(false);
    if (keep !== "notas") setNotesOpen(false);
    window.dispatchEvent(new CustomEvent("aq:close-panels", { detail: { keep } }));
    if (keep !== "turno") setInitiativeOpen(false);
    if (keep !== "menu") setShellOpen(false);
    if (keep !== "ficha") setFichaDrawerId(null);
    setSelectedToken(null);
  };

  const sendDamageRequest = useCallback((request: SafeDamageRequest) => {
    void combatChannelRef.current?.send({ type: "broadcast", event: "damage_request", payload: request });
  }, []);

  // mestre aprova o dano pedido por um jogador: le a ficha atual e aplica
  // o alvo vem dos tokens da cena do mestre, nunca do que o jogador mandou
  const resolveDamageTarget = useCallback(
    (request: SafeDamageRequest) => {
      const token = tokens.find((entry) => entry.id === request.targetTokenId);
      if (!token?.ficha_id) return null;
      return { token, fichaId: token.ficha_id, name: fichasMap[token.ficha_id]?.nome_personagem || token.nome || "Alvo" };
    },
    [fichasMap, tokens],
  );

  // pedidos de dano sao aplicados um de cada vez: dois golpes seguidos no mesmo
  // alvo liam a mesma vida e o segundo apagava o primeiro
  const damageQueueRef = useRef<Promise<void>>(Promise.resolve());
  const resolveDamageRequest = useCallback((request: SafeDamageRequest, apply: boolean) => {
    setDamageRequests((current) => current.filter((r) => r.id !== request.id));
    if (!apply) return Promise.resolve();
    const run = damageQueueRef.current.then(() => applyDamageRequest(request)).catch(() => undefined);
    damageQueueRef.current = run;
    return run;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const applyDamageRequestRef = useRef<(request: SafeDamageRequest) => Promise<void>>(async () => {});
  const applyDamageRequest = (request: SafeDamageRequest) => applyDamageRequestRef.current(request);
  applyDamageRequestRef.current = async (request: SafeDamageRequest) => {
    const target = resolveDamageTarget(request);
    if (!target) {
      alert("O alvo deste pedido não está na cena atual; nada foi aplicado.");
      return;
    }
    const change = await applyToSheet(target.token, { recurso: request.resource, operation: request.operation, amount: request.amount, reduction: request.mitigation });
    if (change.ok === false) alert(change.denied ? "Não foi possível aplicar: esta ficha não está ligada à mesa." : change.message);
  };

  // cura pedida pela ficha aberta: escolhe quem recebe e aplica (ou pede ao mestre)
  const [healPick, setHealPick] = useState<{ reqId: string; nome: string; recurso: CombatResourceKey; alcance: number | null; acao: string; reply: (target: unknown) => void } | null>(null);
  const healOptions = (): HealOption[] => {
    if (!healPick) return [];
    const list: HealOption[] = [];
    const caster = tokens.find((t) => t.ficha_id && t.ficha_id === fichaDrawerIdRef.current);
    for (const token of tokens) {
      const ficha = token.ficha_id ? fichasMap[token.ficha_id] : null;
      if (!ficha) continue;
      const self = token.ficha_id === fichaDrawerIdRef.current;
      if (self && list.some((o) => o.self)) continue;
      if (role !== "mestre" && !self && (token.visible_to_players === false || ficha.dados?.tipo_entidade === "monstro")) continue;
      const res = getCombatResource(ficha.dados, healPick.recurso, ficha.sistema_preset);
      // em combate a distancia conta; fora dele, da tempo de chegar perto
      const dist = !self && caster && healPick.alcance !== null ? tokenDistanceMeters(caster, token, scenePreferences.gridSize) : 0;
      const bloqueio = healPick.alcance !== null && dist > healPick.alcance ? `longe: ${String(dist).replace(".", ",")} m` : undefined;
      list.push({ tokenId: token.id, nome: ficha.nome_personagem || token.nome || "Personagem", avatar: ficha.avatar_url || null, atual: res.atual, max: res.max, self, bloqueio });
    }
    return list.sort((a, b) => Number(b.self) - Number(a.self));
  };
  const openHealPick = (data: Record<string, unknown>, reply: (message: Record<string, unknown>) => void) => {
    if (typeof data.reqId !== "string") return;
    const reqId = data.reqId;
    // em combate, curar segue o turno: so na vez, de pe e com a acao livre
    const caster = tokensRef.current.find((t) => t.ficha_id && t.ficha_id === fichaDrawerIdRef.current);
    const ficha = caster?.ficha_id ? fichasMap[caster.ficha_id] : null;
    const emCombate = combatRef.current.active && Boolean(caster && ficha);
    const acao = actionsForSystem(ficha?.sistema_preset)[0];
    if (emCombate && caster && ficha) {
      const quem = ficha.nome_personagem || caster.nome || "Este personagem";
      const vida = getCombatResource(ficha.dados, "vida", ficha.sistema_preset);
      const impede =
        combatRef.current.turnTokenId !== caster.id
          ? `Ainda não é a vez de ${quem}. Curar gasta a ação do turno.`
          : vida.max > 0 && vida.atual <= 0
            ? `${quem} está a 0 de vida e não consegue agir. Outra pessoa precisa curar.`
            : usedActions(caster.conditions).has(acao.key)
              ? `${quem} já gastou a ação "${acao.label}" neste turno.`
              : null;
      if (impede) {
        reply({ type: "aq:heal-target-reply", reqId, target: null });
        reply({ type: "aq:heal-result", text: `${impede} Nada foi gasto.`, erro: true });
        return;
      }
    }
    setHealPick({
      alcance: emCombate ? healRangeMeters(typeof data.texto === "string" ? data.texto.slice(0, 600) : "") : null,
      acao: emCombate ? acao.label : "",
      reqId,
      nome: String(data.nome ?? "Cura").slice(0, 60),
      recurso: data.recurso === "sanidade" || data.recurso === "pe" ? data.recurso : "vida",
      reply: (target) => reply({ type: "aq:heal-target-reply", reqId, target }),
    });
  };
  /** atacar ou curar em combate gasta a acao principal; ataques extras seguem liberados */
  const mainActionTags = (token: Token, tags: string[]) => {
    if (!combatRef.current.active || combatRef.current.turnTokenId !== token.id) return tags;
    const key = actionsForSystem(token.ficha_id ? fichasMap[token.ficha_id]?.sistema_preset : null)[0].key;
    return usedActions(tags).has(key) ? tags : toggleAction(tags, key);
  };
  const spendMainAction = (tokenId: string) => {
    const token = tokensRef.current.find((t) => t.id === tokenId);
    if (!token) return;
    const tags = mainActionTags(token, conditionTags(token.conditions));
    if (!sameTags(token.conditions, tags)) patchTokenConditionsRef.current?.(token.id, tags);
  };
  const applyHeal = async (data: Record<string, unknown>, reply: (message: Record<string, unknown>) => void) => {
    const token = tokensRef.current.find((t) => t.id === data.tokenId);
    const amount = Math.floor(Number(data.amount));
    const recurso: CombatResourceKey = data.recurso === "sanidade" || data.recurso === "pe" ? data.recurso : "vida";
    const caster = fichaDrawerIdRef.current ? fichasMap[fichaDrawerIdRef.current]?.nome_personagem || "Alguém" : "Alguém";
    if (!token?.ficha_id || !(amount >= 0 && amount <= 9999)) {
      reply({ type: "aq:heal-result", text: "O alvo saiu da cena; a cura não foi aplicada.", erro: true });
      return;
    }
    const casterToken = tokensRef.current.find((t) => t.ficha_id && t.ficha_id === fichaDrawerIdRef.current);
    if (casterToken) spendMainAction(casterToken.id);
    const nome = fichasMap[token.ficha_id]?.nome_personagem || token.nome || "Alvo";
    const change = await applyToSheet(token, { recurso, operation: "heal", amount });
    if (change.ok) {
      reply({ type: "aq:heal-result", text: `${nome}: ${change.nome} ${change.before} → ${change.after}${change.aviso ? `. ${change.aviso}` : ""}` });
    } else if (change.ok === false && change.denied && role !== "mestre") {
      sendDamageRequest({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, targetFichaId: token.ficha_id, targetTokenId: token.id, amount, mitigation: 0, attackerName: caster, targetName: nome, note: String(data.nome ?? "").slice(0, 60), resource: recurso, operation: "heal" });
      reply({ type: "aq:heal-result", text: `Cura de ${amount} em ${nome}: esperando o mestre aceitar.` });
    } else if (change.ok === false) {
      reply({ type: "aq:heal-result", text: change.message, erro: true });
    }
  };
  const healRef = useRef({ openHealPick, applyHeal, mainActionTags });
  healRef.current = { openHealPick, applyHeal, mainActionTags };

  // dano automatico: cada pedido com alvo na cena e aplicado assim que chega
  // o pedido vem por broadcast (nao prova quem mandou): o automatico so vale
  // para monstro do mestre; personagens continuam pedindo o clique em Aplicar
  useEffect(() => {
    if (role !== "mestre" || !autoDamage || !damageRequests.length) return;
    for (const request of damageRequests) {
      if (autoHandledRef.current.has(request.id)) continue;
      const target = resolveDamageTarget(request);
      if (!target || request.operation === "heal" || fichasMap[target.fichaId]?.dados?.tipo_entidade !== "monstro") continue;
      autoHandledRef.current.add(request.id);
      void resolveDamageRequest(request, true);
    }
  }, [autoDamage, damageRequests, fichasMap, resolveDamageRequest, resolveDamageTarget, role]);

  const endMyTurn = useCallback(() => {
    const salaId = salaAtiva?.id;
    if (!salaId || !combatRef.current.turnTokenId) return;
    void (async () => {
      const { error } = await supabase.rpc("request_turn_end", { p_sala: salaId });
      if (error) window.alert(`Não foi possível encerrar a vez: ${error.message}`);
    })();
  }, [salaAtiva?.id]);

  // mestre oculta token: avisa os jogadores para tirarem da mesa na hora
  useEffect(() => {
    if (role !== "mestre") return;
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<{ tokenId?: string; visible?: boolean }>).detail;
      if (!detail?.tokenId || detail.visible !== false) return;
      void combatChannelRef.current?.send({ type: "broadcast", event: "token_hidden", payload: { tokenId: detail.tokenId } });
    };
    window.addEventListener("aq-token-visibility-changed", onChange as EventListener);
    return () => window.removeEventListener("aq-token-visibility-changed", onChange as EventListener);
  }, [role]);

  const chatAuthor = useMemo(() => {
    if (role === "mestre") return "Mestre";
    return fichas.find((entry) => entry.id === fichaEscolhidaId)?.nome_personagem;
  }, [fichaEscolhidaId, fichas, role]);

  useEffect(() => {
    const handlePingRequest = (event: Event) => {
      const detail = (event as CustomEvent<{ x: number; y: number }>).detail;
      if (!detail) return;
      const ping = {
        id: `ping-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        x: detail.x,
        y: detail.y,
        author: chatAuthor ?? "Aventureiro",
      };
      window.dispatchEvent(new CustomEvent("aq-map-ping", { detail: ping }));
      void combatChannelRef.current?.send({ type: "broadcast", event: "map_ping", payload: ping });
    };
    window.addEventListener("aq-map-ping-request", handlePingRequest as EventListener);
    return () => window.removeEventListener("aq-map-ping-request", handlePingRequest as EventListener);
  }, [chatAuthor]);

  const publishDiceFx = useCallback(
    (event: DiceFxPayload) => {
      playDiceFx(event);
      void combatChannelRef.current?.send({
        type: "broadcast",
        event: "cinematic_roll",
        payload: event,
      });
    },
    [playDiceFx],
  );

  const publishCombatFx = useCallback(
    (event: CinematicCombatPayload) => {
      playCombatFx(event);
      void combatChannelRef.current?.send({
        type: "broadcast",
        event: "cinematic_attack",
        payload: event,
      });
    },
    [playCombatFx],
  );

  const fichaSelecionada = selectedToken?.ficha_id ? fichasMap[selectedToken.ficha_id] ?? null : null;
  const fichaHref = (fichaId: string) => `/fichas/${fichaId}${salaAtiva?.id ? `?mesa=${encodeURIComponent(salaAtiva.id)}` : ""}`;

  // ficha em gaveta dentro da mesa (iframe da propria pagina da ficha, modo embutido)
  const [fichaDrawerId, setFichaDrawerId] = useState<string | null>(null);
  // fechou ou trocou a ficha: a pergunta da ficha anterior nao vale mais
  useEffect(() => setHealPick(null), [fichaDrawerId]);
  const canOpenFicha = useCallback(
    (fichaId: string) => role === "mestre" || fichaId === fichaEscolhidaId || (Boolean(currentUserId) && (fichasMap[fichaId] as any)?.user_id === currentUserId),
    [currentUserId, fichaEscolhidaId, fichasMap, role],
  );

  useEffect(() => {
    const handleOpen = (event: Event) => {
      const fichaId = (event as CustomEvent<{ fichaId?: string }>).detail?.fichaId;
      if (typeof fichaId === "string" && canOpenFicha(fichaId)) setFichaDrawerId(fichaId);
    };
    // a ficha embutida (mesma origem) pede para a mesa animar e transmitir os dados
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; event?: unknown } | null;
      if (!data || typeof data !== "object") return;
      if (data.type === "aq:dice") {
        const safe = sanitizeDiceEvent(data.event);
        if (safe) publishDiceFx(safe);
      } else if (data.type === "aq:spell") {
        const raw = sanitizeSpellCast((data as { spell?: unknown }).spell);
        // quem conjurou: o token da ficha aberta na gaveta
        const caster = raw ? tokensRef.current.find((t) => t.ficha_id && t.ficha_id === fichaDrawerIdRef.current) : null;
        const spell = raw ? { ...raw, tokenId: caster?.id } : null;
        if (spell) {
          setSpellFx(spell);
          if (spell.tokenId) window.dispatchEvent(new CustomEvent("aq:token-ritual", { detail: { tokenId: spell.tokenId, element: spell.element } }));
          // conjurador escondido dos jogadores: a animacao fica so na tela do mestre
          // (ficha do mestre sem token na cena tambem fica so com ele)
          const shareable = caster ? caster.visible_to_players !== false : roleRef.current !== "mestre";
          if (shareable) void combatChannelRef.current?.send({ type: "broadcast", event: "spell_cast", payload: spell });
        }
      } else if (data.type === "aq:heal-target" || data.type === "aq:heal-apply") {
        const sheet = event.source as Window | null;
        const reply = (message: Record<string, unknown>) => sheet?.postMessage(message, window.location.origin);
        if (data.type === "aq:heal-target") healRef.current.openHealPick(data as Record<string, unknown>, reply);
        else void (damageQueueRef.current = damageQueueRef.current.then(() => healRef.current.applyHeal(data as Record<string, unknown>, reply)).catch(() => undefined));
      } else if (data.type === "aq:heal") {
        // item de cura usado na ficha aberta: numero sobe no token e quem estava caido levanta
        const heal = data as { amount?: unknown; revived?: unknown };
        const token = tokensRef.current.find((t) => t.ficha_id && t.ficha_id === fichaDrawerIdRef.current);
        if (!token || typeof heal.amount !== "number" || !Number.isFinite(heal.amount)) return;
        window.dispatchEvent(new CustomEvent("aq-combat-float", { detail: { tokenId: token.id, text: `+${Math.max(0, Math.min(9999, Math.floor(heal.amount)))}`, tone: "heal" } }));
        const tags = conditionTags(token.conditions);
        const next = healRef.current.mainActionTags(token, heal.revived === true ? tags.filter((c) => !/^caido(@\d+)?$/i.test(c)) : tags);
        if (!sameTags(tags, next)) patchTokenConditionsRef.current?.(token.id, next);
      } else if (data.type === "aq:close-ficha") {
        setFichaDrawerId(null);
      }
    };
    window.addEventListener("aq:open-ficha", handleOpen);
    window.addEventListener("message", handleMessage);
    return () => {
      window.removeEventListener("aq:open-ficha", handleOpen);
      window.removeEventListener("message", handleMessage);
    };
  }, [canOpenFicha, publishDiceFx]);

  useEffect(() => {
    if (!fichaDrawerId) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setFichaDrawerId(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fichaDrawerId]);
  const mesasDisponiveis = useMemo(() => salas.filter((sala) => sala.status !== "arquivada"), [salas]);
  const mesasNaoAtivas = useMemo(() => mesasDisponiveis.filter((sala) => sala.id !== salaAtiva?.id), [mesasDisponiveis, salaAtiva?.id]);
  const mesasFinalizadas = useMemo(() => salas.filter((sala) => sala.status === "arquivada"), [salas]);

  const roster = useMemo(() => {
    return tokens
      .filter((token) => token.ficha_id)
      .map((token) => {
        const ficha = token.ficha_id ? fichasMap[token.ficha_id] : null;
        return { token, ficha, vida: ficha?.dados?.status?.vida, pe: ficha?.dados?.status?.pe, sanidade: ficha?.dados?.status?.sanidade };
      });
  }, [fichasMap, tokens]);

  const combatTargets = useMemo<CombatTargetOption[]>(() => {
    return tokens
      .filter((entry) => entry.id !== selectedToken?.id && Boolean(entry.ficha_id))
      .map((entry) => {
        const ficha = entry.ficha_id ? fichasMap[entry.ficha_id] : null;
        return ficha ? { token: entry, ficha } : null;
      })
      .filter((entry): entry is CombatTargetOption => Boolean(entry));
  }, [fichasMap, selectedToken?.id, tokens]);

  const rememberRecentSession = (sala: Sala) => {
    const entry: RecentSession = {
      id: sala.id,
      nome_sala: sala.nome,
      codigo: roomCode(sala.id),
      ultimo_acesso: new Date().toISOString(),
    };
    const next = [entry, ...readRecentSessions().filter((session) => session.id !== sala.id)].slice(0, 5);
    window.localStorage.setItem(RECENT_SESSIONS_KEY, JSON.stringify(next));
    setRecentSessions(next);
  };

  const visibleRoster = useMemo(() => {
    if (role === "mestre") return roster;
    return roster.filter(({ token, ficha }) => {
      if (fichaEscolhidaId && token.ficha_id === fichaEscolhidaId) return true;
      if (currentUserId && ficha?.user_id === currentUserId) return true;
      return false;
    });
  }, [currentUserId, fichaEscolhidaId, role, roster]);

  const myFichaId = useMemo(() => {
    if (role === "mestre") return null;
    if (fichaEscolhidaId) return fichaEscolhidaId;
    const own = roster.find(({ ficha }) => currentUserId && ficha?.user_id === currentUserId);
    return own?.token.ficha_id ?? null;
  }, [currentUserId, fichaEscolhidaId, role, roster]);
  myFichaIdRef.current = myFichaId;
  fichaDrawerIdRef.current = fichaDrawerId;

  // mente fragil: Sanidade (PD no Ordem 2) baixa distorce a mesa so para este jogador
  const mindState = useMemo<"baixa" | "zero" | null>(() => {
    if (!myFichaId) return null;
    const f = fichasMap[myFichaId];
    const res = f?.sistema_preset === "ordem_paranormal_2" ? f?.dados?.op2?.pd : f?.dados?.status?.sanidade;
    const max = Number(res?.max);
    if (!res || !(max > 0)) return null;
    const ratio = Number(res.atual) / max;
    return ratio <= 0 ? "zero" : ratio <= 0.25 ? "baixa" : null;
  }, [fichasMap, myFichaId]);
  useEffect(() => {
    if (mindState) document.body.dataset.aqMente = mindState;
    else delete document.body.dataset.aqMente;
    return () => { delete document.body.dataset.aqMente; };
  }, [mindState]);

  const testPlayers = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<{ fichaId: string; nome: string; sistema: string }> = [];
    for (const { token, ficha } of roster) {
      if (!ficha || !token.ficha_id || ficha.dados?.tipo_entidade === "monstro" || seen.has(token.ficha_id)) continue;
      seen.add(token.ficha_id);
      out.push({ fichaId: token.ficha_id, nome: ficha.nome_personagem || token.nome, sistema: ficha.sistema_preset });
    }
    return out;
  }, [roster]);
  const segredoPessoas = useMemo(() => {
    if (role !== "mestre") return salaAtiva?.user_id ? [{ userId: salaAtiva.user_id, nome: "Mestre" }] : [];
    const nomes = new Map<string, string[]>();
    for (const p of testPlayers) {
      const dono = fichasMap[p.fichaId]?.user_id;
      if (dono && dono !== currentUserId) nomes.set(dono, [...(nomes.get(dono) ?? []), p.nome]);
    }
    return Array.from(nomes, ([userId, lista]) => ({ userId, nome: lista.join(" e ") }));
  }, [currentUserId, fichasMap, role, salaAtiva?.user_id, testPlayers]);
  // mestre: aviso de que um jogador escreveu, sem mostrar o texto na tela
  const [segredoAviso, setSegredoAviso] = useState<{ id: string; nome: string } | null>(null);
  const novoSegredo = role === "mestre" ? segredos.recebidosNovos[0] ?? null : null;
  useEffect(() => {
    if (!novoSegredo) return setSegredoAviso(null);
    setSegredoAviso({ id: novoSegredo.id, nome: segredoPessoas.find((p) => p.userId === novoSegredo.autor_id)?.nome ?? "Um jogador" });
    playSfx("ping");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [novoSegredo?.id]);
  const minhaMente = useMemo(() => {
    const ficha = myFichaId ? fichasMap[myFichaId] : null;
    return ficha && myFichaId ? { fichaId: myFichaId, ...getCombatResource(ficha.dados, "sanidade", ficha.sistema_preset) } : null;
  }, [fichasMap, myFichaId]);
  const testSkills = useMemo(() => skillsForSystems(Array.from(new Set(testPlayers.map((p) => p.sistema)))), [testPlayers]);

  const sendTestRequest = (req: { skill: string; dt: number | null; fichaIds: string[] | null; note: string }) => {
    const full: TestRequest = { id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `t${Date.now()}`, ...req };
    setTestActive(full);
    setTestResults([]);
    void combatChannelRef.current?.send({ type: "broadcast", event: "test_request", payload: full });
  };

  const rollTestPrompt = () => {
    const req = testPrompt;
    const fichaId = myFichaId;
    setTestPrompt(null);
    if (!req || !fichaId || !salaAtiva?.id) return;
    const ficha = fichasMap[fichaId] ?? null;
    const nome = ficha?.nome_personagem || chatAuthor || "Personagem";
    const r = rollSkillTest(ficha, req.skill, req.dt);
    const verdict = r.crit ? "crítico" : r.fumble ? "desastre" : r.success === null ? "" : r.success ? "passou" : "falhou";
    const result: TestResult = { requestId: req.id, fichaId, nome, total: r.total, success: r.success, crit: r.crit, fumble: r.fumble };
    void combatChannelRef.current?.send({ type: "broadcast", event: "test_result", payload: result });
    const content = `Teste pedido · ${req.skill}${req.dt !== null ? ` (DT ${req.dt})` : ""}: ${r.total}${verdict ? ` — ${verdict}` : ""} [${r.detail}]`;
    const salaId = salaAtiva.id;
    void (async () => {
      const { data } = await supabase.auth.getUser();
      const payload: Record<string, unknown> = { content, sala_id: salaId, type: "roll", author_name: nome };
      if (data?.user?.id) payload.user_id = data.user.id;
      const { error } = await supabase.from("messages").insert([payload]);
      if (error) console.warn("[teste] nao gravou no chat", error.message);
    })();
  };


  const ensureSession = async () => {
    const { session: current, timedOut } = await getSessionWithTimeout(5000);
    if (timedOut) throw new Error("O servidor não respondeu. Verifique a conexão ou se o projeto do Supabase está ativo, e recarregue.");
    const data = { session: current };
    if (!data.session) throw new Error("NO_SESSION");
    setCurrentUserId(data.session.user.id);

    const expiresAt = data.session.expires_at ? data.session.expires_at * 1000 : 0;
    if (!expiresAt || expiresAt - Date.now() < 60_000) {
      const refreshed = await supabase.auth.refreshSession();
      if (refreshed.error || !refreshed.data.session) throw refreshed.error ?? new Error("NO_SESSION");
      setHasSession(true);
      setCurrentUserId(refreshed.data.session.user.id);
      return refreshed.data.session;
    }

    setHasSession(true);
    return data.session;
  };

  const runFresh = async <T,>(action: () => PromiseLike<{ data?: T | null; error?: { message?: string } | null }>) => {
    await ensureSession();
    const result = await action();
    if (!result.error || !isJwtExpired(result.error)) return result;
    await ensureSession();
    return action();
  };

  const redirectLogin = () => {
    setHasSession(false);
    router.replace(`/login?next=${encodeURIComponent("/mesa")}`);
  };

  const ensureMembership = async (salaId: string, memberRole: "mestre" | "jogador") => {
    try {
      const { error } = await runFresh(() => supabase.from("sala_membros").upsert([{ sala_id: salaId, role: memberRole }], { onConflict: "sala_id,user_id" }));
      if (error) console.warn("[MesaClient] sala_membros:", error.message);
    } catch (error) {
      console.warn("[MesaClient] sala_membros indisponivel:", error);
    }
  };

  const claimSalaIfNeeded = async (sala: Sala | null) => {
    if (!sala?.id || sala.user_id) return sala;

    try {
      const session = await ensureSession();
      const { data, error } = await runFresh<Sala>(() =>
        supabase.from("salas").update({ user_id: session.user.id }).eq("id", sala.id).is("user_id", null).select().single(),
      );
      if (error || !data) return sala;
      const claimed = data as Sala;
      setSalaAtiva(claimed);
      setSalas((current) => current.map((entry) => (entry.id === claimed.id ? claimed : entry)));
      void ensureMembership(claimed.id, "mestre");
      return claimed;
    } catch (error) {
      console.warn("[MesaClient] nao foi possivel assumir sala antiga:", error);
      return sala;
    }
  };

  const loadSalas = async () => {
    try {
      const { data, error } = await runFresh<Sala[]>(() => supabase.from("salas").select("*"));
      if (error) throw error;
      setMesaError("");
      setSalas((data ?? []) as Sala[]);
    } catch (error) {
      console.error("Erro ao carregar salas:", error);
      setMesaError(errorMessage(error) || "Não foi possível carregar as sessões.");
      if (isJwtExpired(error)) redirectLogin();
    } finally {
      setLoading(false);
    }
  };

  const loadFichas = async () => {
    try {
      const { data, error } = await runFresh<FichaListItem[]>(() => supabase.from("fichas").select("id, user_id, nome_personagem, sistema_preset").order("nome_personagem"));
      if (error) throw error;
      setFichas((data ?? []) as FichaListItem[]);
    } catch (error) {
      console.error("Erro ao carregar fichas:", error);
      if (isJwtExpired(error)) redirectLogin();
    }
  };

  // a cena do jogador e a do token dele. Com copias em mais de uma cena, vale a dica do mestre, depois onde ja estava
  const cenaDoMeuPersonagem = async (salaId: string, dica?: string | null) => {
    const { data: auth } = await supabase.auth.getSession();
    const eu = auth.session?.user.id;
    const todos = eu ? await lerPersonagens(salaId) : null;
    const minhas = (todos ?? []).filter((m) => m.userId === eu).map((m) => m.cenaId);
    if (!minhas.length) return null;
    const escolha = [dica, cenaLembrada(salaId)].find((id) => id && minhas.includes(id)) ?? minhas[0];
    lembrarCena(salaId, escolha);
    return escolha;
  };

  const loadCenas = async (salaId: string) => {
    try {
      const { data, error } = await runFresh<Cena[]>(() => supabase.from("cenas").select("*").eq("sala_id", salaId));
      if (error) throw error;
      const next = ordenarCenas((data ?? []) as Cena[]);
      // jogador abre onde o personagem dele esta
      const minha = role === "mestre" ? null : await cenaDoMeuPersonagem(salaId);
      setMesaError("");
      setCenas(next);
      setCenaAtiva((current) => next.find((cena) => cena.id === (minha ?? current?.id)) ?? next.find((cena) => cena.id === current?.id) ?? next[0] ?? null);
    } catch (error) {
      console.error("Erro ao carregar cenas:", error);
      setMesaError(errorMessage(error) || "Não foi possível carregar cenas desta sessão.");
      if (isJwtExpired(error)) redirectLogin();
    }
  };

  const persistScenePreferences = (preferences: SceneViewPreferences) => {
    if (!cenaAtiva?.id || role !== "mestre") return;
    const patch = scenePatch(preferences);
    const signature = JSON.stringify(patch);
    if (signature === lastPersistedRef.current) return;
    if (persistTimerRef.current) clearTimeout(persistTimerRef.current);

    persistTimerRef.current = setTimeout(async () => {
      lastPersistedRef.current = signature;
      const { error } = await runFresh(() => supabase.from("cenas").update(patch).eq("id", cenaAtiva.id));
      if (error) console.error("Erro ao sincronizar mapa da cena:", error);
    }, 140);
  };

  const updateScenePreferences = (patch: Partial<SceneViewPreferences>) => {
    setScenePreferences((current) => {
      const next = normalizeScenePreferences({ ...current, ...patch });
      persistScenePreferences(next);
      return next;
    });
  };

  const updateCenaMapaLocal = (url: string | null) => {
    const activeCenaId = cenaAtiva?.id;
    if (!activeCenaId) return;

    setCenaAtiva((current) => (current?.id === activeCenaId ? { ...current, mapa_url: url } : current));
    setCenas((current) => current.map((cena) => (cena.id === activeCenaId ? { ...cena, mapa_url: url } : cena)));
  };

  useEffect(() => {
    let active = true;
    setRecentSessions(readRecentSessions());
    void ensureSession()
      .then(() => {
        if (!active) return;
        setAuthReady(true);
        setLoading(false);
      })
      .catch((error) => {
        if (!active) return;
        setHasSession(false);
        setAuthReady(true);
        setLoading(false);
        if (isJwtExpired(error)) redirectLogin();
      });

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setHasSession(Boolean(session));
      setCurrentUserId(session?.user?.id ?? null);
      setAuthReady(true);
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
      if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!authReady || !hasSession) return;

    void loadSalas();
    void loadFichas();
    const channel = supabase.channel("salas_realtime").on("postgres_changes", { event: "*", schema: "public", table: "salas" }, () => void loadSalas()).subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [authReady, hasSession]);

  // primeiro vira membro, depois abre a mesa: antes disso o banco nao mostra as cenas,
  // e quem entrava pela primeira vez ficava parado na lista de sessoes
  const entrandoRef = useRef(false);
  const entrarNaMesa = async (sala: Sala) => {
    if (entrandoRef.current) return;
    entrandoRef.current = true;
    setRole("jogador");
    await ensureMembership(sala.id, "jogador");
    setSalaAtiva(sala);
    setJoinedAsPlayer(true);
    rememberRecentSession(sala);
    entrandoRef.current = false;
  };

  // o banco acha a sala pelo codigo e registra o membro; bancos sem essa funcao usam a lista
  const entrarPorCodigo = async (code: string): Promise<boolean> => {
    const { data, error } = await supabase.rpc("aq_join_room", { p_codigo: code });
    let sala = (data as Sala[] | null)?.[0] ?? null;
    if (error) {
      const { data: lista } = await supabase.from("salas").select("*");
      sala = findSalaByCode((lista ?? []) as Sala[], code);
    }
    if (!sala) return false;
    setSalas((current) => (current.some((entry) => entry.id === sala.id) ? current : [sala, ...current]));
    await entrarNaMesa(sala);
    return true;
  };

  const inviteTriedRef = useRef(false);
  useEffect(() => {
    if (!inviteCode || !hasSession || loading || joinedAsPlayer || inviteTriedRef.current) return;
    inviteTriedRef.current = true;
    void entrarPorCodigo(inviteCode).then((ok) => {
      if (!ok) setJoinError("Este convite não abriu nenhuma sessão. Confira o código com o mestre.");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasSession, inviteCode, joinedAsPlayer, loading]);

  useEffect(() => {
    if (!salaAtiva?.id || !hasSession) {
      setCenas([]);
      setCenaAtiva(null);
      return;
    }

    if (role === "mestre" && !salaAtiva.user_id) {
      void claimSalaIfNeeded(salaAtiva).then((claimed) => claimed?.id && void loadCenas(claimed.id));
    } else {
      void loadCenas(salaAtiva.id);
    }

    const channel = supabase
      .channel(`mesa_cenas_${salaAtiva.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "cenas", filter: `sala_id=eq.${salaAtiva.id}` }, () => void loadCenas(salaAtiva.id))
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [salaAtiva?.id, salaAtiva?.user_id, role, hasSession]);

  useEffect(() => {
    setScenePreferences((current) => {
      const next = sceneToPreferences(cenaAtiva, current);
      lastPersistedRef.current = cenaAtiva ? JSON.stringify(scenePatch(next)) : "";
      return next;
    });
  }, [cenaAtiva?.id, cenaAtiva?.grid_size, cenaAtiva?.grid_opacity, cenaAtiva?.show_grid, cenaAtiva?.map_scale, cenaAtiva?.map_offset_x, cenaAtiva?.map_offset_y, cenaAtiva?.snap_to_grid]);

  useEffect(() => {
    if (!activeMesa || !cenaAtiva?.nome) return;
    setSceneIntro(cenaAtiva.nome);
    const timer = window.setTimeout(() => setSceneIntro(null), 2300);
    return () => window.clearTimeout(timer);
    // dispara apenas na troca de cena (nome usado so para exibicao)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMesa, cenaAtiva?.id]);

  useEffect(() => setRoomNameDraft(salaAtiva?.nome ?? ""), [salaAtiva?.id, salaAtiva?.nome]);
  useEffect(() => setShellOpen(!activeMesa), [activeMesa]);

  useEffect(() => {
    const handleMapOffset = (event: Event) => {
      const detail = (event as CustomEvent<{ x: number; y: number }>).detail;
      if (!detail) return;
      updateScenePreferences({ mapOffsetX: detail.x, mapOffsetY: detail.y });
    };
    window.addEventListener("aq-map-offset", handleMapOffset as EventListener);
    return () => window.removeEventListener("aq-map-offset", handleMapOffset as EventListener);
  }, [cenaAtiva?.id, role, scenePreferences.toolMode]);

  const criarSala = async () => {
    try {
      const session = await ensureSession();
      const nome = newRoomNameDraft.trim() || `Sessão ${salas.length + 1}`;
      const { data, error } = await runFresh<Sala>(() => supabase.from("salas").insert([{ nome, user_id: session.user.id }]).select().single());
      if (error || !data) throw error ?? new Error("Falha ao criar sala.");
      setRole("mestre");
      setSalas((current) => [data as Sala, ...current]);
      setNewRoomNameDraft("");
      void ensureMembership((data as Sala).id, "mestre");
      void runFresh<Cena>(() =>
        supabase
          .from("cenas")
          .insert([{ sala_id: (data as Sala).id, nome: "Setor 1", ...scenePatch(DEFAULT_SCENE_VIEW_PREFERENCES) }])
          .select()
          .single(),
      ).catch((sceneError) => console.warn("[MesaClient] primeira cena pendente:", sceneError));
    } catch (error: any) {
      if (errorMessage(error) === "NO_SESSION") {
        redirectLogin();
        return;
      }
      alert(`Falha ao criar sala: ${error?.message ?? "sessão inválida"}`);
      if (isJwtExpired(error)) redirectLogin();
    }
  };

  // aventura pronta: sessao com mapa, criaturas escondidas, pistas e roteiro
  const [montandoAventura, setMontandoAventura] = useState(false);
  const abrirAventura = async () => {
    if (montandoAventura) return;
    setMontandoAventura(true);
    try {
      const session = await ensureSession();
      const criada = await criarAventura(casaVarela, session.user.id, (salaId, nome, modelo) => buildCreatureFichaPayload(session.user.id, salaId, nome, modelo));
      const { data, error } = await runFresh<Sala>(() => supabase.from("salas").select("*").eq("id", criada.id).single());
      if (error || !data) throw error ?? new Error("a sessão foi criada, mas não abriu; recarregue a página");
      setSalas((current) => (current.some((entry) => entry.id === criada.id) ? current : [data as Sala, ...current]));
      setRole("mestre");
      setSalaAtiva(data as Sala);
    } catch (error: any) {
      if (errorMessage(error) === "NO_SESSION" || isJwtExpired(error)) {
        redirectLogin();
        return;
      }
      alert(`Não foi possível montar a aventura: ${error?.message ?? "erro desconhecido"}`);
    } finally {
      setMontandoAventura(false);
    }
  };

  const ensurePrimeiraCena = async (salaId: string) => {
    const { data, error } = await runFresh<Cena[]>(() => supabase.from("cenas").select("*").eq("sala_id", salaId));
    if (error) throw error;
    const lista = ordenarCenas((data ?? []) as Cena[]);
    const ultima = cenaLembrada(salaId);
    const existing = lista.find((cena) => cena.id === ultima) ?? lista[0];
    if (existing) return existing;

    const { data: created, error: createError } = await runFresh<Cena>(() =>
      supabase
        .from("cenas")
        .insert([{ sala_id: salaId, nome: "Setor 1", ...scenePatch(DEFAULT_SCENE_VIEW_PREFERENCES) }])
        .select()
        .single(),
    );
    if (createError || !created) throw createError ?? new Error("Falha ao criar cena inicial.");
    return created as Cena;
  };

  const abrirSalaComoMestre = async (sala: Sala) => {
    try {
      const activeSala = await claimSalaIfNeeded(sala);
      const targetSala = activeSala ?? sala;
      const primeiraCena = await ensurePrimeiraCena(targetSala.id);
      setRole("mestre");
      setJoinedAsPlayer(false);
      setSalaAtiva(targetSala);
      setCenaAtiva(primeiraCena);
      setShellOpen(false);
      void ensureMembership(targetSala.id, "mestre");
    } catch (error: any) {
      alert(`Falha ao abrir mesa: ${error?.message ?? "erro desconhecido"}`);
      if (isJwtExpired(error)) redirectLogin();
    }
  };

  const renomearSala = async () => {
    if (!salaAtiva?.id || !roomNameDraft.trim()) return;
    const activeSala = await claimSalaIfNeeded(salaAtiva);
    const { data, error } = await runFresh<Sala>(() => supabase.from("salas").update({ nome: roomNameDraft.trim() }).eq("id", activeSala?.id ?? salaAtiva.id).select().single());
    if (error || !data) {
      alert(`Falha ao renomear sessao: ${error?.message ?? "erro desconhecido"}`);
      return;
    }
    setSalaAtiva(data as Sala);
    setSalas((current) => current.map((sala) => (sala.id === data.id ? (data as Sala) : sala)));
  };

  const iniciarEdicaoSala = (sala: Sala) => {
    setEditingRoomId(sala.id);
    setEditingRoomName(sala.nome);
  };

  const cancelarEdicaoSala = () => {
    setEditingRoomId(null);
    setEditingRoomName("");
  };

  const salvarEdicaoSala = async (sala: Sala) => {
    const nome = editingRoomName.trim();
    if (!nome) return;

    const activeSala = await claimSalaIfNeeded(sala);
    const targetId = activeSala?.id ?? sala.id;
    const { data, error } = await runFresh<Sala>(() => supabase.from("salas").update({ nome }).eq("id", targetId).select().single());
    if (error || !data) {
      alert(`Falha ao renomear sessao: ${error?.message ?? "erro desconhecido"}`);
      return;
    }

    const updated = data as Sala;
    setSalas((current) => current.map((entry) => (entry.id === updated.id ? updated : entry)));
    setSalaAtiva((current) => (current?.id === updated.id ? updated : current));
    cancelarEdicaoSala();
  };

  const excluirSala = async (sala: Sala) => {
    const confirmar = window.confirm(`Excluir a sessão "${sala.nome}"? Cenas e tokens dessa sessão também serão removidos.`);
    if (!confirmar) return;

    await runFresh(() => supabase.from("tokens").delete().eq("sala", sala.id));
    await runFresh(() => supabase.from("cenas").delete().eq("sala_id", sala.id));
    await runFresh(() => supabase.from("sala_membros").delete().eq("sala_id", sala.id)).catch(() => ({ data: null, error: null }));

    const { error } = await runFresh(() => supabase.from("salas").delete().eq("id", sala.id));
    if (error) {
      alert(`Falha ao excluir sessao: ${error.message}`);
      return;
    }

    setSalas((current) => current.filter((entry) => entry.id !== sala.id));
    if (salaAtiva?.id === sala.id) {
      setSalaAtiva(null);
      setCenaAtiva(null);
      setCenas([]);
      setTokens([]);
      setSelectedToken(null);
      setRoomNameDraft("");
      cancelarEdicaoSala();
    }
  };

  useEffect(() => {
    const onBoard = (event: Event) => {
      const detail = (event as CustomEvent<{ cenaId: string; ids: string[] }>).detail;
      if (!detail || detail.cenaId !== cenaAtiva?.id) return;
      setBoardHandoutIds(detail.ids);
    };
    window.addEventListener("aq:board-handouts", onBoard);
    return () => window.removeEventListener("aq:board-handouts", onBoard);
  }, [cenaAtiva?.id]);

  // mostrar/esconder um arquivo: vale para a estante e para o papel no mapa
  const alternarHandoutVisivel = async (handout: Handout) => {
    if (role !== "mestre" || handout.tipo === ROTEIRO_TIPO) return;
    const next = !handout.visible_to_players;
    const { error } = await runFresh(() => supabase.from("handouts").update({ visible_to_players: next }).eq("id", handout.id));
    if (error) {
      alert(`Não foi possível ${next ? "mostrar" : "esconder"} o arquivo: ${error.message}`);
      return;
    }
    // a leitura das pecas de arquivo ja segue o proprio arquivo; esta coluna e so para o mestre ver
    const { error: itemsError } = await runFresh(() => supabase.from("map_items").update({ visible_to_players: next }).filter("payload->>handout_id", "eq", handout.id));
    if (itemsError) console.error("[mesa] papel no mapa nao acompanhou a visibilidade:", itemsError.message);
    void combatChannelRef.current?.send({ type: "broadcast", event: "files_changed", payload: {} });
  };

  const prenderHandoutNoMapa = (handout: { id: string; titulo: string; visible_to_players?: boolean | null }) => {
    window.dispatchEvent(new CustomEvent("aq:place-handout", { detail: { handoutId: handout.id, titulo: handout.titulo, visible: Boolean(handout.visible_to_players) } }));
  };

  const tirarHandoutDoMapa = async (handout: Handout) => {
    if (role !== "mestre" || !cenaAtiva?.id) return;
    const { error } = await runFresh(() => supabase.from("map_items").delete().eq("cena_id", cenaAtiva.id).filter("payload->>handout_id", "eq", handout.id));
    if (error) alert(`Não foi possível tirar do mapa: ${error.message}`);
  };

  const criarHandout = async (draft: HandoutDraft) => {
    if (role !== "mestre" || !salaAtiva?.id) return;
    setHandoutSaving(true);
    setHandoutFormError("");
    try {
      // bucket privado: a pasta e a mesa; o arquivo guarda o caminho, e cada um pede um link assinado
      const upload = async (file: File | null, label: string) => {
        if (!file) return null;
        const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
        const path = `${salaAtiva.id}/${crypto.randomUUID()}.${ext}`;
        const { error: upError } = await supabase.storage.from("arquivos").upload(path, file, { contentType: file.type || undefined });
        if (upError) throw new Error(`${label}: ${upError.message}`);
        return `${HANDOUT_IMAGE_PREFIX}${path}`;
      };
      const imageUrl = await upload(draft.image, "imagem da frente");
      const imageBackUrl = await upload(draft.imageBack, "imagem do verso");
      const { data, error } = await runFresh(() =>
        supabase
          .from("handouts")
          .insert({ sala_id: salaAtiva.id, cena_id: null, titulo: draft.titulo.trim().slice(0, 80), tipo: draft.tipo, content: draft.content.trim() || null, image_url: imageUrl, image_back_url: imageBackUrl, uv_text: draft.uvText.trim() || null, visible_to_players: draft.visible })
          .select()
          .single(),
      );
      if (error || !data) throw new Error(error?.message ?? "sem resposta do servidor");
      const created = data as Handout;
      if (draft.placeOnMap && cenaAtiva?.id) prenderHandoutNoMapa(created);
      setHandoutFormOpen(false);
      setHandoutShelfOpen(true);
    } catch (error: any) {
      setHandoutFormError(`Não foi possível criar o arquivo (${error?.message ?? "erro"}).`);
    } finally {
      setHandoutSaving(false);
    }
  };

  const excluirHandout = async (handout: Handout) => {
    if (role !== "mestre") return;
    const confirmar = window.confirm(`Excluir "${handout.titulo}" dos achados? A peça vinculada no mapa também será removida.`);
    if (!confirmar) return;

    await runFresh(() => supabase.from("map_items").delete().filter("payload->>handout_id", "eq", handout.id)).catch(() => ({ data: null, error: null }));
    const { error } = await runFresh(() => supabase.from("handouts").delete().eq("id", handout.id));

    if (error) {
      alert(`Falha ao excluir documento: ${error.message}`);
      return;
    }

    if (selectedHandout?.id === handout.id) setSelectedHandout(null);
    void combatChannelRef.current?.send({ type: "broadcast", event: "files_changed", payload: {} });
  };

  const finalizarSala = async (sala: Sala) => {
    const confirmar = window.confirm(`Finalizar a mesa "${sala.nome}"? Jogadores não poderão mais entrar por convite, mas os dados ficam preservados.`);
    if (!confirmar) return;

    const { data, error } = await runFresh<Sala>(() => supabase.from("salas").update({ status: "arquivada" }).eq("id", sala.id).select().single());
    if (error || !data) {
      alert(`Falha ao finalizar mesa: ${error?.message ?? "confira se a coluna status existe no Supabase"}`);
      return;
    }

    const archived = data as Sala;
    setSalas((current) => current.map((entry) => (entry.id === archived.id ? archived : entry)));
    if (salaAtiva?.id === archived.id) {
      setSalaAtiva(null);
      setCenaAtiva(null);
      setCenas([]);
      setTokens([]);
      setSelectedToken(null);
      setRoomNameDraft("");
      cancelarEdicaoSala();
      setShellOpen(true);
    }
  };

  const criarCena = async () => {
    if (!salaAtiva?.id) return;
    const activeSala = await claimSalaIfNeeded(salaAtiva);
    const usados = new Set(cenas.map((cena) => cena.nome));
    let numero = cenas.length + 1;
    while (usados.has(`Setor ${numero}`)) numero += 1;
    const { data, error } = await runFresh<Cena>(() =>
      supabase.from("cenas").insert([{ sala_id: activeSala?.id ?? salaAtiva.id, nome: `Setor ${numero}`, ...scenePatch(DEFAULT_SCENE_VIEW_PREFERENCES) }]).select().single(),
    );
    if (error || !data) {
      alert(`Falha ao criar cena: ${error?.message ?? "erro desconhecido"}`);
      return;
    }
    setCenaAtiva(data as Cena);
    setCenas((current) => [...current, data as Cena]);
  };

  const criarTokenDaFicha = async () => {
    if (!salaAtiva?.id || !cenaAtiva?.id || !fichaParaTokenId) return;
    const ficha = fichas.find((entry) => entry.id === fichaParaTokenId);
    if (!ficha) return;
    const nome = tokenLabel.trim() || ficha.nome_personagem || "Entidade";
    const { error } = await runFresh(() =>
      supabase.from("tokens").insert([{ cena_id: cenaAtiva.id, sala: salaAtiva.id, ficha_id: ficha.id, nome, x: 100 + tokens.length * 70, y: 100 + tokens.length * 70, cor: "#e0b15a" }]),
    );
    if (error) {
      alert(`Falha ao criar token: ${error.message}`);
      return;
    }
    await runFresh(() => supabase.from("fichas").update({ sala_id: salaAtiva.id }).eq("id", ficha.id));
    setFichaParaTokenId("");
    setTokenLabel("");
  };

  // carrega os monstros importados pelo mestre
  useEffect(() => {
    if (role !== "mestre" || !currentUserId) return;
    let alive = true;
    void (async () => {
      const { data, error } = await supabase
        .from("monster_templates")
        .select("id, nome, categoria, avatar_url, token_side_url, hp, defesa, notas")
        .eq("owner_id", currentUserId)
        .order("categoria")
        .order("nome");
      if (alive && !error && Array.isArray(data)) setMyMonsters(data as MonsterTemplate[]);
    })();
    return () => {
      alive = false;
    };
  }, [currentUserId, role]);

  // importa imagens do aparelho do mestre: cada imagem vira um monstro dele
  const importMonsterImages = async (fileList: FileList | null) => {
    if (!fileList || !currentUserId) return;
    // .jfif e outras extensoes nem sempre chegam com o tipo certo: aceita pela extensao tambem
    const mimeOf = (file: File) => {
      if (/^image\/(png|jpe?g|webp|gif)$/.test(file.type)) return file.type;
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
      return ({ jfif: "image/jpeg", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" } as Record<string, string>)[ext] ?? "";
    };
    const files = Array.from(fileList).filter((file) => mimeOf(file) && file.size <= 8 * 1024 * 1024);
    if (!files.length) {
      alert("Nenhuma imagem válida (PNG, JPG, WEBP ou GIF de até 8 MB).");
      return;
    }
    // sem a tabela, as imagens subiriam e se perderiam: confere antes
    const { error: semTabela } = await supabase.from("monster_templates").select("id").limit(1);
    if (semTabela) {
      alert(/monster_templates/.test(semTabela.message) ? "Falta rodar o SQL dos seus monstros no Supabase (aetherquest_meus_monstros.sql). Nada foi enviado." : `Não foi possível abrir o seu bestiário: ${semTabela.message}`);
      return;
    }
    setImportingMonsters({ done: 0, total: files.length });
    const created: MonsterTemplate[] = [];
    let failed = 0;
    for (const [index, file] of files.entries()) {
      try {
        const mime = mimeOf(file);
        const ext = mime === "image/jpeg" ? "jpg" : mime.split("/")[1];
        const path = `bestiario/${currentUserId}/${Date.now()}-${index}.${ext}`;
        const { error: upError } = await supabase.storage.from("avatares").upload(path, file, { contentType: mime });
        if (upError) throw upError;
        const url = supabase.storage.from("avatares").getPublicUrl(path).data.publicUrl;
        // no mapa vai a criatura sem fundo; se nao der para recortar, vai a imagem enviada
        let semFundo = url;
        const { blob } = await removeBackground(file);
        if (blob) {
          const cutPath = `bestiario/${currentUserId}/${Date.now()}-${index}-recorte.${cutoutExt(blob)}`;
          const { error: cutError } = await supabase.storage.from("avatares").upload(cutPath, blob, { contentType: blob.type });
          if (!cutError) semFundo = supabase.storage.from("avatares").getPublicUrl(cutPath).data.publicUrl;
        }
        const row = {
          owner_id: currentUserId,
          nome: monsterNameFromFile(file.name),
          sistema: "ordem_paranormal",
          categoria: monsterCategoryFromPath((file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name),
          avatar_url: url,
          token_side_url: semFundo,
          hp: 20,
          max_hp: 20,
          defesa: 14,
          notas: "Importado pelo mestre. PV e Defesa provisórios: ajuste pela ficha oficial.",
        };
        const { data, error } = await supabase.from("monster_templates").insert([row]).select("id, nome, categoria, avatar_url, token_side_url, hp, defesa, notas").single();
        if (error || !data) throw error ?? new Error("sem retorno");
        created.push(data as MonsterTemplate);
      } catch (error) {
        failed += 1;
        console.warn("[bestiario] falha ao importar", file.name, error);
      }
      setImportingMonsters({ done: index + 1, total: files.length });
    }
    setMyMonsters((current) => [...current, ...created].sort((a, b) => a.categoria.localeCompare(b.categoria) || a.nome.localeCompare(b.nome)));
    setImportingMonsters(null);
    if (monsterFilesRef.current) monsterFilesRef.current.value = "";
    if (monsterFolderRef.current) monsterFolderRef.current.value = "";
    if (failed) alert(`${created.length} monstros importados, ${failed} falharam. Confira se a migração dos buckets de imagem foi aplicada.`);
  };

  const removeMyMonster = async (id: string) => {
    const { error } = await supabase.from("monster_templates").delete().eq("id", id);
    if (error) {
      alert(`Não foi possível remover: ${error.message}`);
      return;
    }
    setMyMonsters((current) => current.filter((entry) => entry.id !== id));
    setMonsterPresetId((current) => (current === `tpl:${id}` ? "" : current));
  };

  const criarMonstroNaCena = async () => {
    if (!salaAtiva?.id || !cenaAtiva?.id || creatingMonster) return;

    setCreatingMonster(true);
    try {
      const session = await ensureSession();
      const monster = BESTIARY_ALL.find((entry) => entry.id === monsterPresetId) ?? null;
      const template = monsterPresetId.startsWith("tpl:") ? myMonsters.find((entry) => `tpl:${entry.id}` === monsterPresetId) ?? null : null;
      const nome = monsterName.trim() || monster?.nome || template?.nome || `Criatura ${tokens.length + 1}`;
      const fichaPayload = buildCreatureFichaPayload(session.user.id, salaAtiva.id, nome, monster);
      if (template) {
        fichaPayload.dados = { ...fichaPayload.dados, ...templateFichaDados(template) };
        (fichaPayload as any).avatar_url = template.token_side_url || template.avatar_url || null;
      }

      const { data: fichaCriada, error: fichaError } = await runFresh<FichaListItem>(() =>
        supabase.from("fichas").insert([fichaPayload]).select("id, user_id, nome_personagem, sistema_preset").single(),
      );

      if (fichaError || !fichaCriada) {
        throw fichaError ?? new Error("Não foi possível criar a ficha do monstro.");
      }

      const offset = tokens.length * 42;
      const { error: tokenError } = await runFresh(() =>
        supabase.from("tokens").insert([
          {
            cena_id: cenaAtiva.id,
            sala: salaAtiva.id,
            ficha_id: fichaCriada.id,
            nome,
            x: 180 + offset,
            y: 180 + offset,
            cor: monster ? monster.art.glow : template ? ELEMENT_COLORS[template.categoria.toLowerCase()] ?? "#d7b46a" : "#d7b46a",
            // Grande ocupa 2 casas, Enorme 3, Colossal 4
            ...(monster?.tokenSize && monster.tokenSize > 1 ? { size: monster.tokenSize } : {}),
          },
        ]),
      );

      if (tokenError) {
        throw tokenError;
      }

      setFichas((current) => [fichaCriada as FichaListItem, ...current]);
      setMonsterName("");
      setFichaParaTokenId((fichaCriada as FichaListItem).id);
      setShellOpen(false);
    } catch (error: any) {
      alert(`Falha ao criar monstro: ${error?.message ?? "erro desconhecido"}`);
      if (isJwtExpired(error)) redirectLogin();
    } finally {
      setCreatingMonster(false);
    }
  };

  const entrarComoJogador = async () => {
    if (!hasSession) {
      router.push(`/login?next=${encodeURIComponent(`/mesa?convite=${normalizeCode(joinCode)}`)}`);
      return;
    }
    setJoinError((await entrarPorCodigo(joinCode)) ? "" : "Não encontramos uma sala com esse código.");
  };

  // jogador: liga a ficha a sala (so o dono consegue) e pede ao mestre para entrar com ela
  const requestFichaEntry = async (fichaId: string) => {
    if (!salaAtiva?.id || !fichaId) return;
    void ensureMembership(salaAtiva.id, "jogador");
    const { error } = await runFresh(() => supabase.from("fichas").update({ sala_id: salaAtiva.id }).eq("id", fichaId));
    if (error) console.warn("Nao foi possivel vincular ficha a sala:", error.message);
    const token = tokens.find((entry) => entry.ficha_id === fichaId);
    if (token) {
      // ja esta na cena: so seleciona
      setSelectedToken(token);
      setShellOpen(false);
      return;
    }
    setFichaRequestState("pending");
    void combatChannelRef.current?.send({ type: "broadcast", event: "ficha_request", payload: { fichaId } });
  };

  const vincularFichaComoJogador = async () => {
    await requestFichaEntry(fichaEscolhidaId);
  };

  // mestre: o pedido traz so o id; a ficha e lida no banco e precisa estar ligada a esta sala
  useEffect(() => {
    if (role !== "mestre" || !salaAtiva?.id) return;
    const salaId = salaAtiva.id;
    const onRequest = (event: Event) => {
      const fichaId = (event as CustomEvent<{ fichaId?: string }>).detail?.fichaId;
      if (!fichaId) return;
      void (async () => {
        const { data } = await supabase.from("fichas").select("id, nome_personagem, sistema_preset, sala_id").eq("id", fichaId).maybeSingle();
        const row = data as { id: string; nome_personagem: string; sistema_preset: string; sala_id: string | null } | null;
        if (!row || row.sala_id !== salaId) return;
        setFichaRequests((current) => (current.some((r) => r.fichaId === row.id) ? current : [...current, { id: `${row.id}-${Date.now()}`, fichaId: row.id, nome: row.nome_personagem || "Personagem", sistema: row.sistema_preset }].slice(-6)));
      })();
    };
    window.addEventListener("aq:ficha-request", onRequest);
    return () => window.removeEventListener("aq:ficha-request", onRequest);
  }, [role, salaAtiva?.id]);

  // jogador: resposta do mestre ao pedido da propria ficha
  useEffect(() => {
    if (role === "mestre") return;
    const onDecision = (event: Event) => {
      const d = (event as CustomEvent<{ fichaId: string; accepted: boolean }>).detail;
      if (!d || d.fichaId !== fichaEscolhidaId || !salaAtiva?.id) return;
      // o aviso e so uma dica: confere no banco se o personagem esta mesmo na sala
      const salaId = salaAtiva.id;
      void (async () => {
        const { data } = await supabase.from("tokens").select("id").eq("ficha_id", d.fichaId).eq("sala", salaId).limit(1);
        const placed = Array.isArray(data) && data.length > 0;
        if (d.accepted && !placed) return;
        if (!d.accepted && placed) return;
        setFichaRequestState(placed ? "accepted" : "refused");
        // entrou na cena em que o mestre esta, que pode nao ser a que o jogador via
        if (placed) window.dispatchEvent(new CustomEvent("aq:group-moved", { detail: { cenaId: null } }));
        if (placed) setShellOpen(false);
      })();
    };
    window.addEventListener("aq:ficha-decision", onDecision);
    return () => window.removeEventListener("aq:ficha-decision", onDecision);
  }, [fichaEscolhidaId, role, salaAtiva?.id]);

  // perto do grupo; sem grupo ainda, onde o mestre esta olhando. Sempre numa casa livre
  const lugarParaEntrar = (jaPostos: Array<{ x: number; y: number }> = []) => {
    const g = scenePreferences.gridSize || 50;
    const grupo = tokens.filter((t) => t.ficha_id && t.visible_to_players !== false && fichasMap[t.ficha_id] && fichasMap[t.ficha_id].dados?.tipo_entidade !== "monstro" && fichasMap[t.ficha_id].user_id !== currentUserId);
    let base = { x: 800, y: 450 };
    if (jaPostos.length) base = jaPostos[0];
    else if (grupo.length) base = { x: grupo[grupo.length - 1].x, y: grupo[grupo.length - 1].y };
    else window.dispatchEvent(new CustomEvent("aq:view-center", { detail: { reply: (p: { x: number; y: number }) => { base = p; } } }));
    // o boneco ocupa mais que uma casa pequena: pula casas para ninguem ficar em cima de ninguem
    const passo = g * Math.max(1, Math.ceil(100 / g));
    const snap = { x: Math.round(base.x / g) * g, y: Math.round(base.y / g) * g };
    for (let ring = 0; ring < 8; ring += 1) {
      for (let dx = -ring; dx <= ring; dx += 1) {
        for (let dy = -ring; dy <= ring; dy += 1) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
          const p = { x: snap.x + dx * passo, y: snap.y + dy * passo };
          if (![...tokens, ...jaPostos].some((t) => Math.abs(t.x - p.x) < passo * 0.9 && Math.abs(t.y - p.y) < passo * 0.9)) return p;
        }
      }
    }
    return snap;
  };

  // mestre aceita: coloca o personagem na cena ativa e avisa o jogador
  const cenaAtivaIdRef = useRef<string | null>(null);
  cenaAtivaIdRef.current = cenaAtiva?.id ?? null;
  // ── cenas: o jogador segue o proprio token; o mestre passeia sozinho e traz o grupo quando quer ──
  useEffect(() => {
    if (role === "mestre" && salaAtiva?.id && cenaAtiva?.id) lembrarCena(salaAtiva.id, cenaAtiva.id);
  }, [cenaAtiva?.id, role, salaAtiva?.id]);

  useEffect(() => {
    if (role === "mestre" || !salaAtiva?.id) return;
    const salaId = salaAtiva.id;
    let alive = true;
    const seguir = async (dica: string | null) => {
      const minha = await cenaDoMeuPersonagem(salaId, dica);
      if (!alive || !minha) return;
      const { data } = await supabase.from("cenas").select("*").eq("id", minha).maybeSingle();
      if (!alive || !data) return;
      if (cenaAtivaIdRef.current === minha) return;
      setSelectedToken(null);
      setCenaAtiva(data as Cena);
    };
    const onMoved = (event: Event) => void seguir((event as CustomEvent<{ cenaId?: string | null }>).detail?.cenaId ?? null);
    window.addEventListener("aq:group-moved", onMoved);
    // perdeu o aviso enquanto estava fora do ar: confere ao voltar
    const off = onResync(() => void seguir(null));
    return () => {
      alive = false;
      off();
      window.removeEventListener("aq:group-moved", onMoved);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, salaAtiva?.id]);

  const [grupo, setGrupo] = useState<MembroDoGrupo[]>([]);
  const [levando, setLevando] = useState(false);
  const fichasAqui = tokens.map((t) => t.ficha_id ?? "").sort().join();
  useEffect(() => {
    if (role !== "mestre" || !activeMesa || !salaAtiva?.id) return setGrupo([]);
    let alive = true;
    void lerPersonagens(salaAtiva.id).then((lista) => {
      if (alive && lista) setGrupo(lista.filter((m) => m.userId !== currentUserId));
    });
    return () => {
      alive = false;
    };
  }, [activeMesa, cenaAtiva?.id, currentUserId, fichasAqui, role, salaAtiva?.id]);
  // quem ja tem token nesta cena nao conta como "fora"
  const grupoFora = useMemo(() => {
    const aqui = new Set(grupo.filter((m) => m.cenaId === cenaAtiva?.id).map((m) => m.fichaId));
    return grupo.filter((m, i) => m.cenaId !== cenaAtiva?.id && !aqui.has(m.fichaId) && grupo.findIndex((o) => o.fichaId === m.fichaId && o.cenaId !== cenaAtiva?.id) === i);
  }, [cenaAtiva?.id, grupo]);

  const levarGrupo = async (quem: MembroDoGrupo[]) => {
    if (!cenaAtiva?.id || levando || !quem.length) return;
    if (combat.active && !window.confirm("Há um combate em andamento. Quem mudar de cena sai da ordem de turnos. Trazer mesmo assim?")) return;
    setLevando(true);
    const cenaId = cenaAtiva.id;
    const postos: Array<{ x: number; y: number }> = [];
    const falhas: string[] = [];
    for (const m of quem) {
      const lugar = lugarParaEntrar(postos);
      const { data, error } = await runFresh<Array<{ id: string }>>(() => supabase.from("tokens").update({ cena_id: cenaId, ...lugar }).eq("id", m.tokenId).select("id"));
      if (error || !data?.length) falhas.push(m.nome);
      else {
        postos.push(lugar);
        setGrupo((current) => current.map((o) => (o.tokenId === m.tokenId ? { ...o, cenaId } : o)));
      }
    }
    setLevando(false);
    if (postos.length) {
      window.dispatchEvent(new CustomEvent("aq:group-moved", { detail: { cenaId } }));
      void combatChannelRef.current?.send({ type: "broadcast", event: "group_moved", payload: { cenaId } });
    }
    if (falhas.length) alert(`Não foi possível trazer: ${falhas.join(", ")}.`);
  };

  const decideFichaRequest = async (request: { id: string; fichaId: string; nome: string }, accept: boolean) => {
    setFichaRequests((current) => current.filter((r) => r.id !== request.id));
    if (accept && salaAtiva?.id && cenaAtiva?.id && !tokens.some((t) => t.ficha_id === request.fichaId)) {
      const lugar = lugarParaEntrar();
      const { error } = await runFresh(() =>
        supabase.from("tokens").insert([{ cena_id: cenaAtiva.id, sala: salaAtiva.id, ficha_id: request.fichaId, nome: request.nome, ...lugar, cor: "#e0b15a" }]),
      );
      if (error) {
        alert(`Não foi possível colocar ${request.nome} na cena: ${error.message}`);
        return;
      }
    }
    void combatChannelRef.current?.send({ type: "broadcast", event: "ficha_decision", payload: { fichaId: request.fichaId, accepted: accept } });
  };

  const [criandoPronto, setCriandoPronto] = useState("");
  const usarPersonagemPronto = async (pronto: PersonagemPronto) => {
    if (criandoPronto) return;
    setCriandoPronto(pronto.id);
    try {
      const session = await ensureSession();
      const { data, error } = await runFresh<FichaListItem>(() => supabase.from("fichas").insert([montarPersonagem(pronto, session.user.id, salaAtiva?.id ?? null)]).select("id, user_id, nome_personagem, sistema_preset").single());
      if (error || !data) throw error ?? new Error("o banco não devolveu a ficha");
      setFichas((current) => [data as FichaListItem, ...current]);
      setFichaEscolhidaId((data as FichaListItem).id);
      await requestFichaEntry((data as FichaListItem).id);
    } catch (error: any) {
      alert(`Não foi possível criar ${pronto.nome}: ${error?.message ?? "erro desconhecido"}`);
      if (isJwtExpired(error)) redirectLogin();
    } finally {
      setCriandoPronto("");
    }
  };

  const criarFichaJogadorRapida = async () => {
    try {
      const session = await ensureSession();
      const preset = PRESETS.ordem_paranormal;
      const firstClass = preset.classes?.[0];
      const firstRace = preset.racas?.[0];
      const firstOrigin = preset.origens?.[0];
      const firstPath = firstClass?.caminhos?.[0];
      const progressValue = preset.progressMin ?? 1;
      const payload = {
        user_id: session.user.id,
        nome_personagem: "Novo Personagem",
        sistema_preset: "ordem_paranormal",
        sala_id: salaAtiva?.id ?? null,
        avatar_url: null,
        dados: {
          nex: progressValue,
          progressao: progressValue,
          classe: firstClass?.nome ?? "",
          classe_custom: "",
          trilha: firstPath?.nome ?? "",
          trilha_custom: "",
          origem: firstOrigin?.nome ?? "",
          origem_custom: "",
          raca: firstRace?.nome ?? "",
          raca_custom: "",
          deslocamento: firstRace?.deslocamento ?? "9m",
          idade: "",
          altura: "",
          gostos: "",
          avatar_url: "",
          token_images: { portrait: "", top: "", side: "" },
          atributos: { forca: 1, agilidade: 1, destreza: 1, vigor: 1, intelecto: 1, presenca: 1, sabedoria: 1, carisma: 1 },
          rolagens_status: Object.fromEntries((preset.statusRolls ?? []).map((entry) => [entry.key, 0])),
          status: {
            vida: { atual: 10, max: 10 },
            sanidade: { atual: 10, max: 10 },
            pe: { atual: 10, max: 10 },
          },
          habilidades: [],
          armas: [],
          pericias: {},
          defesa: { passiva: 10, bloqueio: 0, esquiva: 0 },
        },
      };
      const { data, error } = await runFresh<FichaListItem>(() => supabase.from("fichas").insert([payload]).select("id, user_id, nome_personagem, sistema_preset").single());
      if (error || !data) throw error ?? new Error("Falha ao criar ficha.");
      setFichas((current) => [data as FichaListItem, ...current]);
      setFichaEscolhidaId((data as FichaListItem).id);
      // ficha nova ja vai como pedido para o mestre
      if (role !== "mestre") await requestFichaEntry((data as FichaListItem).id);
    } catch (error: any) {
      alert(`Falha ao criar ficha: ${error?.message ?? "erro desconhecido"}`);
      if (isJwtExpired(error)) redirectLogin();
    }
  };

  const copyInvite = async () => {
    if (!salaAtiva?.id) return;
    const link = `${window.location.origin}/mesa?convite=${roomCode(salaAtiva.id)}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 1600);
    } catch {
      alert(link);
    }
  };

  const sair = async () => {
    setSigningOut(true);
    await supabase.auth.signOut();
    window.location.href = "/login";
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <SigilLoader label="Abrindo o portal da mesa" />
      </div>
    );
  }

  return (
    <main className={`aq-page overflow-x-hidden ${inter.className} ${osdFont.variable}`}>
      {activeMesa && cenaAtiva && salaAtiva ? (
        <>
          <VTTCanvas salaId={salaAtiva?.id} handouts={handouts} cenaId={cenaAtiva.id} mapaUrl={cenaAtiva.mapa_url ?? undefined} selectedTokenId={selectedToken?.id ?? null} onSelectToken={selectOrTarget} onInspectHandout={openHandoutById} onFichasMapChange={setFichasMap} onTokensChange={setTokens} scenePreferences={scenePreferences} canEditScene={role === "mestre"} canOpenFicha={canOpenFicha} />
          <SceneNav salaId={salaAtiva.id} onSelectCena={setCenaAtiva} cenaAtivaId={cenaAtiva.id} canEdit={role === "mestre"} />
          {role === "mestre" ? <VTTControls cenaId={cenaAtiva.id} salaId={salaAtiva.id} preferences={scenePreferences} onPreferencesChange={updateScenePreferences} onMapUrlChange={updateCenaMapaLocal} /> : null}
          <TokenPanel token={selectedToken} fichaData={fichaSelecionada} salaId={salaAtiva.id} combatTargets={combatTargets} gridSize={scenePreferences.gridSize} onClose={() => setSelectedToken(null)} onTokenUpdate={setSelectedToken} onCinematicCombat={(event) => { publishCombatFx(event); spendMainAction(event.attackerTokenId); }} onDamageRequest={sendDamageRequest} isMaster={role === "mestre"} />
          {role === "mestre" && testOpen ? (
            <TestComposer skills={testSkills} players={testPlayers} active={testActive} results={testResults} onSend={sendTestRequest} onClose={() => setTestOpen(false)} />
          ) : null}
          {role !== "mestre" && testPrompt ? <TestPrompt request={testPrompt} onRoll={rollTestPrompt} onDismiss={() => setTestPrompt(null)} /> : null}
          {quadroOpen ? <QuadroCaso salaId={salaAtiva.id} handouts={handouts} onOpenHandout={setSelectedHandout} onClose={() => setQuadroOpen(false)} /> : null}
          <HandoutViewer handout={selectedHandout} onClose={() => setSelectedHandout(null)} onDelete={role === "mestre" ? excluirHandout : undefined} />
          <Chat salaId={salaAtiva.id} authorName={chatAuthor} onCinematicRoll={publishDiceFx} canRollSecret={role === "mestre"} onSecretRoll={playDiceFx} segredosNovos={segredos.recebidosNovos.length} segredos={currentUserId ? <SegredosTab api={segredos} userId={currentUserId} mestre={role === "mestre"} pessoas={segredoPessoas} /> : null} />
          {role === "jogador" && minhaMente && efeitosMente ? <MenteFx key={minhaMente.fichaId} atual={minhaMente.atual} max={minhaMente.max} /> : null}
          {role === "jogador" && segredos.recebidosNovos.length ? (
            <SussurroOverlay segredo={segredos.recebidosNovos[segredos.recebidosNovos.length - 1]} onRead={() => segredos.marcarLido([segredos.recebidosNovos[segredos.recebidosNovos.length - 1].id])} />
          ) : null}
          {role === "mestre" && grupoFora.length ? (
            <GrupoBar key={cenaAtiva.id} fora={grupoFora} nomeDaCena={(id) => cenas.find((c) => c.id === id)?.nome ?? "outra cena"} levando={levando} onLevar={(quem) => void levarGrupo(quem)} />
          ) : null}
          {role === "mestre" && segredoAviso ? (
            <button type="button" className="aq-seg-aviso" onClick={() => { setSegredoAviso(null); closeOtherPanels("chat"); window.dispatchEvent(new CustomEvent("aq:open-chat", { detail: { tab: "segredos" } })); }}>
              <b>{segredoAviso.nome}</b> contou um segredo. <u>Ler</u>
            </button>
          ) : null}
          <TurnStrip
            combat={combat}
            order={turnOrder}
            isMaster={role === "mestre"}
            isMine={isMyEntry}
            onNext={() => advanceTurn(1)}
            onPrev={() => advanceTurn(-1)}
            onEnd={endCombat}
            onOpenEditor={() => setInitiativeOpen(true)}
            onEndMyTurn={endMyTurn}
            onFocus={(tokenId) => window.dispatchEvent(new CustomEvent("aq-camera-focus", { detail: { tokenIds: [tokenId], reason: "turn", force: true } }))}
          >
            <CombatHud
              entry={turnEntry}
              canAct={role === "mestre" || Boolean(turnEntry && isMyEntry(turnEntry))}
              isMaster={role === "mestre"}
              bleeding={Boolean(turnEntry && bleedingFor === turnEntry.token.id)}
              isMonster={isMonsterEntry(turnEntry)}
              onPatch={patchTokenConditions}
              onBleedDone={() => setBleedingFor(null)}
              onOpenToken={(e) => setSelectedToken(e.token)}
              onMonsterAttack={startMonsterAttack}
            />
          </TurnStrip>
          {initiativeOpen && role === "mestre" ? (
            <InitiativeTracker
              tokens={tokens}
              fichasMap={fichasMap}
              salaId={salaAtiva.id}
              onSelectToken={selectOrTarget}
              selectedTokenId={selectedToken?.id ?? null}
              onClose={() => setInitiativeOpen(false)}
              combat={combat}
              rolling={rollingInit}
              onRollAll={() => void rollAllInitiative()}
              onStart={() => void startCombat()}
              onNext={() => advanceTurn(1)}
              onEnd={endCombat}
            />
          ) : null}
          {role === "mestre" && fichaRequests.length ? (
            <div className="aq-damage-requests aq-ficha-requests" role="region" aria-label="Jogadores pedindo para entrar">
              {fichaRequests.map((request) => (
                <div key={request.id} className="aq-damage-request">
                  <span>
                    Jogador quer entrar com <b>{request.nome}</b> <em className="opacity-60">({request.sistema === "ordem_paranormal_2" ? "Ordem 2" : "Ordem 1"})</em>
                  </span>
                  <div>
                    <button type="button" className="aq-damage-apply" onClick={() => void decideFichaRequest(request, true)}>Aceitar</button>
                    <button type="button" onClick={() => void decideFichaRequest(request, false)}>Recusar</button>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
          {role === "mestre" && damageRequests.length ? (
            <div className="aq-damage-requests" role="region" aria-label="Danos e curas aguardando o mestre">
              <label className="aq-damage-auto">
                <input type="checkbox" checked={autoDamage} onChange={(event) => toggleAutoDamage(event.target.checked)} />
                Aceitar sempre o dano dos jogadores em monstros
              </label>
              {damageRequests.map((request) => {
                const target = resolveDamageTarget(request);
                return (
                <div key={request.id} className="aq-damage-request">
                  <span>
                    {/* nome do atacante e so o que o jogador declarou; o alvo vem da cena */}
                    <b>{request.attackerName}</b> (jogador) {request.operation === "heal" ? "quer curar" : "acertou"} <b>{target ? target.name : "token fora da cena"}</b>: <strong data-heal={request.operation === "heal" || undefined}>{request.operation === "heal" ? "+" : ""}{request.amount}</strong> {request.operation === "heal" ? `de ${request.resource === "vida" ? "vida" : request.resource === "pe" ? "PE" : "mente"}` : `de dano${request.resource === "sanidade" ? " mental" : ""}`}{request.note ? ` (${request.note})` : ""}
                  </span>
                  <div>
                    <button type="button" className="aq-damage-apply" disabled={!target} onClick={() => void resolveDamageRequest(request, true)}>Aplicar</button>
                    <button type="button" onClick={() => void resolveDamageRequest(request, false)}>Ignorar</button>
                  </div>
                </div>
                );
              })}
            </div>
          ) : null}
          {combatFx?.hit && combatFx.element ? (
            <div key={`flash-${combatFx.id}`} className="aq-el-flash" aria-hidden="true" style={{ "--el-glow": ELEMENTS[combatFx.element].glow } as React.CSSProperties} />
          ) : null}
          {combatFx ? (
            <div className="pointer-events-none fixed inset-x-0 bottom-[calc(12vh+7.5rem)] z-[120] flex justify-center px-4">
              <div
                className="aq-combat-toast"
                data-hit={combatFx.hit}
                data-crit={Boolean(combatFx.crit)}
                data-element={combatFx.element ?? undefined}
                style={combatFx.element ? ({ "--el": ELEMENTS[combatFx.element].color, "--el-glow": ELEMENTS[combatFx.element].glow } as React.CSSProperties) : undefined}
              >
                {combatFx.element ? <span className="aq-combat-toast-el">{ELEMENTS[combatFx.element].label}</span> : null}
                <span className="aq-combat-toast-names">{combatFx.attackerName} <span className="opacity-60">→</span> {combatFx.targetName}</span>
                <span className="aq-combat-toast-result">
                  {combatFx.hit ? `${combatFx.attackTotal} vs DEF ${combatFx.defense} · ${combatFx.appliedDamage} de dano` : `${combatFx.attackTotal} vs DEF ${combatFx.defense} · errou`}
                </span>
                {combatFx.crit ? <span className="aq-combat-toast-crit">Crítico!</span> : null}
                {combatFx.damageNote ? <span className="aq-combat-toast-note">{combatFx.damageNote}</span> : null}
              </div>
            </div>
          ) : null}
          <MesaFootage label={[cenaAtiva?.nome, combat.active ? `rodada ${combat.round}` : null].filter(Boolean).join(" · ").toUpperCase()} recording={combat.active} />
          <DiceRoll3D event={diceFx} />
          {fichaDrawerId && salaAtiva ? (
            <div className="aq-ficha-drawer" role="dialog" aria-label="Ficha do personagem">
              <button type="button" className="aq-ficha-drawer-scrim" aria-label="Fechar ficha" onClick={() => setFichaDrawerId(null)} />
              <aside className="aq-ficha-drawer-panel">
                <div className="aq-ficha-drawer-bar">
                  <span className="aq-ficha-drawer-title">{(fichasMap[fichaDrawerId] as any)?.nome_personagem || "Ficha"}</span>
                  <a href={fichaHref(fichaDrawerId)} className="aq-ficha-drawer-link" title="Abrir em página inteira">Página inteira</a>
                  <button type="button" className="aq-ficha-drawer-close" onClick={() => setFichaDrawerId(null)} aria-label="Fechar ficha"><X size={16} /></button>
                </div>
                <iframe key={fichaDrawerId} title="Ficha" className="aq-ficha-drawer-frame" src={`/fichas/${fichaDrawerId}?mesa=${encodeURIComponent(salaAtiva.id)}&embed=1`} />
              </aside>
            </div>
          ) : null}
          {!conectado ? <div className="aq-offline" role="status">Sem conexão. Voltando à mesa…</div> : null}
          {role === "jogador" && !myFichaId && !shellOpen ? (
            <div className="aq-enter-hint" role="status">
              {fichaRequestState === "pending" ? (
                <span>Aguardando o mestre aceitar sua ficha…</span>
              ) : (
                <>
                  <span>Você ainda não tem personagem nesta cena.</span>
                  <button type="button" onClick={() => setShellOpen(true)}>Escolher ficha</button>
                </>
              )}
            </div>
          ) : null}
          {somOpen ? <SomPanel som={som} mestre={role === "mestre"} ligado={soundOn} onLigado={setSoundOn} onClose={() => setSomOpen(false)} efeitos={role === "jogador" ? { ligado: efeitosMente, onLigado: mudarEfeitosMente } : undefined} /> : null}
          {healPick && fichaDrawerId ? (
            <HealTarget
              title={healPick.nome}
              note={healPick.alcance !== null ? `Alcance ${String(healPick.alcance).replace(".", ",")} m · gasta a ação ${healPick.acao}` : undefined}
              resource={healPick.recurso === "vida" ? "PV" : healPick.recurso === "pe" ? "PE" : "mente"}
              options={healOptions()}
              onPick={(o) => { healPick.reply(o.self ? { self: true } : { tokenId: o.tokenId, nome: o.nome }); setHealPick(null); }}
              onClose={() => { healPick.reply(null); setHealPick(null); }}
            />
          ) : null}
          {myFichaId && !fichaDrawerId ? (
            <button type="button" className="aq-my-ficha-btn" onClick={() => setFichaDrawerId(myFichaId)} aria-label="Abrir minha ficha">
              <ScrollText size={16} /> <span>Ficha</span>
            </button>
          ) : null}
          {mindState ? (
            <div className="aq-mind" data-level={mindState} aria-hidden="true">
              {mindState === "zero" ? ["NÃO OLHE", "ELES SABEM", "ATRÁS DE VOCÊ", "ACORDE"].map((w, i) => (
                <span key={w} style={{ "--i": i } as React.CSSProperties}>{w}</span>
              )) : null}
            </div>
          ) : null}
          {spellFx ? <SpellFx key={spellFx.id} spell={spellFx} onDone={() => setSpellFx(null)} /> : null}
          {notesOpen && role === "mestre" && salaAtiva && currentUserId ? (
            <GmNotes storageKey={`aq:notas:${currentUserId}:${salaAtiva.id}`} salaNome={salaAtiva.nome} onClose={() => setNotesOpen(false)} />
          ) : null}
          {reportOpen && salaAtiva ? <SessionReport salaId={salaAtiva.id} salaNome={salaAtiva.nome} cenaNome={cenaAtiva?.nome} onClose={() => setReportOpen(false)} /> : null}
          {threatReveal ? (
            <button type="button" key={threatReveal.key} className="aq-reveal" onClick={() => setThreatReveal(null)} aria-label={`Aparição: ${threatReveal.name}. Toque para fechar`}>
              <span className="aq-reveal-osd" aria-hidden="true"><span className="aq-login-rec" />REC · SINAL INSTÁVEL</span>
              {threatReveal.img ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="aq-reveal-img" src={threatReveal.img} alt="" />
              ) : (
                <span className="aq-reveal-img aq-reveal-noimg" aria-hidden="true">?</span>
              )}
              <span className="aq-reveal-kicker">Ameaça</span>
              <span className={`${cinzel.className} aq-reveal-name`}>{threatReveal.name}</span>
            </button>
          ) : null}
          {turnBanner ? (
            <div className="pointer-events-none fixed inset-x-0 top-[34vh] z-[78] flex justify-center px-4">
              <div className="aq-turn-banner">
                <span className="aq-kicker">Ordem de combate</span>
                <span className={`${cinzel.className} aq-turn-name`}>Turno de {turnBanner}</span>
              </div>
            </div>
          ) : null}
          {sceneIntro ? (
            <div className="aq-scene-intro pointer-events-none fixed inset-0 z-[76] flex items-center justify-center">
              <div className="aq-scene-intro-card">
                <span className="aq-kicker">Cena</span>
                <span className={`${cinzel.className} aq-scene-intro-name`}>{sceneIntro}</span>
              </div>
            </div>
          ) : null}
        </>
      ) : null}

      {activeMesa ? (
        <div className="aq-hud-topbar">
          <button onClick={() => router.push("/")} className="aq-hud-icon" aria-label="Voltar"><ArrowLeft size={17} /></button>
          <div className="aq-hud-brand">
            <div className="truncate text-[9px] font-black uppercase tracking-[0.18em] text-[var(--aq-title)]">{salaAtiva?.nome || (role === "mestre" ? "Mesa do mestre" : "Mesa do jogador")}</div>
          </div>
          <button onClick={() => setSomOpen((current) => !current)} className="aq-hud-icon" aria-label="Som da mesa" aria-expanded={somOpen} title="Som e música">{soundOn ? <Volume2 size={16} /> : <VolumeX size={16} />}</button>
          {role === "mestre" ? <button onClick={() => setInitiativeOpen((current) => !current)} className="aq-hud-icon" aria-label="Iniciativa" aria-pressed={initiativeOpen} title="Ordem de combate"><Swords size={16} /></button> : null}
          {handouts.length > 0 || role === "mestre" ? (
            <button type="button" onClick={() => setHandoutShelfOpen((current) => !current)} className="aq-hud-icon aq-files-btn" aria-expanded={handoutShelfOpen} aria-label={`Arquivos da mesa (${handouts.length})`} title="Arquivos">
              <ScrollText size={16} />
              {handouts.length > 0 ? <b>{handouts.length}</b> : null}
            </button>
          ) : null}
          <button onClick={toggleFullscreen} className="aq-hud-icon" aria-label={isFullscreen ? "Sair de tela cheia" : "Tela cheia"} title={isFullscreen ? "Sair de tela cheia" : "Tela cheia"}>{isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>
          <button onClick={() => setShellOpen((current) => !current)} className="aq-hud-menu">{shellOpen ? <X size={15} /> : <Menu size={15} />}{shellOpen ? "Fechar" : "Menu"}</button>
        </div>
      ) : null}

      {activeMesa && shellOpen ? <button className="fixed inset-0 z-40 bg-[rgba(0,0,0,0.28)]" onClick={() => setShellOpen(false)} aria-label="Fechar painel" /> : null}

      {!activeMesa ? (
        <section className={`aq-session-lobby aq-cases ${osdFont.variable}`}>
          {/* arquivo de sessoes: cada mesa e uma pasta de investigacao sobre a mesa PS1 */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="aq-archive-bg" src="/home/desk.webp" alt="" aria-hidden="true" />
          <div className="aq-cases-vignette" aria-hidden="true" />

          <header className="aq-cases-head">
            <p className="aq-cases-osd" aria-hidden="true"><span className="aq-login-rec" />ARQUIVO DE SESSÕES</p>
            <h1 className={`${cinzel.className} aq-cases-title`}>Sessões</h1>
            <div className="aq-cases-role" role="tablist" aria-label="Entrar como">
              <button type="button" role="tab" aria-selected={role !== "jogador"} data-active={role !== "jogador"} onClick={() => { setRole("mestre"); setJoinedAsPlayer(false); }}>
                <Eye size={15} /> Mestre
              </button>
              <button type="button" role="tab" aria-selected={role === "jogador"} data-active={role === "jogador"} onClick={() => { setRole("jogador"); setSalaAtiva(null); setCenaAtiva(null); }}>
                <Users size={15} /> Jogador
              </button>
            </div>
          </header>

          {mesaError ? <Alert variant="error" title="Erro na Mesa" description={mesaError} className="mb-5" /> : null}

          {role === "mestre" || !role ? (
            <>
              <h2 className="aq-cases-shelf">Em andamento <small>{mesasDisponiveis.length}</small></h2>
              <div className="aq-cases-grid">
                {/* pasta em branco: abrir uma sessao nova */}
                <div className="aq-case aq-case-new" style={{ "--r": "-1.2deg", "--i": 0 } as React.CSSProperties}>
                  <span className="aq-case-tab">Nova sessão</span>
                  <div className="aq-case-body">
                    <label className="aq-case-field">
                      <span>Nome da sessão</span>
                      <input
                        value={newRoomNameDraft}
                        onChange={(event) => setNewRoomNameDraft(event.target.value)}
                        onKeyDown={(event) => { if (event.key === "Enter") void criarSala(); }}
                        placeholder={`Sessão ${salas.length + 1}`}
                        maxLength={60}
                      />
                    </label>
                    <button type="button" className="aq-case-stampbtn" onClick={() => void criarSala()}>
                      <Plus size={15} /> Abrir sessão
                    </button>
                  </div>
                </div>

                <div className="aq-case aq-case-adv" style={{ "--r": "1.1deg", "--i": 1 } as React.CSSProperties}>
                  <span className="aq-case-tab">Aventura pronta</span>
                  <div className="aq-case-body">
                    <h3 className="aq-case-name">{casaVarela.titulo}</h3>
                    <p className="aq-case-adv-text">{casaVarela.chamada}</p>
                    <button type="button" className="aq-case-stampbtn" onClick={() => void abrirAventura()} disabled={montandoAventura}>
                      <ScrollText size={15} /> {montandoAventura ? "Montando a mesa…" : "Montar e abrir"}
                    </button>
                  </div>
                </div>

                {mesasDisponiveis.map((sala, index) => {
                  const numero = String(salas.indexOf(sala) + 1).padStart(2, "0");
                  return (
                    <article key={sala.id} className="aq-case" style={{ "--r": `${[1.6, -0.8, 2.2, -1.8, 0.9, -2.4][index % 6]}deg`, "--i": index + 1 } as React.CSSProperties}>
                      <span className="aq-case-tab">Sessão nº {numero}</span>
                      <div className="aq-case-body">
                        {editingRoomId === sala.id ? (
                          <div className="aq-case-edit">
                            <label className="aq-case-field">
                              <span>Novo nome</span>
                              <input value={editingRoomName} onChange={(event) => setEditingRoomName(event.target.value)} placeholder={sala.nome} autoFocus />
                            </label>
                            <div className="aq-case-actions">
                              <button type="button" onClick={() => void salvarEdicaoSala(sala)}>Salvar</button>
                              <button type="button" onClick={cancelarEdicaoSala} aria-label="Cancelar"><X size={13} /></button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <button type="button" className="aq-case-open" onClick={() => void abrirSalaComoMestre(sala)} aria-label={`Abrir a sessão ${sala.nome}`}>
                              <span className="aq-case-name">{sala.nome}</span>
                              <span className="aq-case-line">Código {roomCode(sala.id)}</span>
                              <span className="aq-case-line">Responsável: você</span>
                              <span className="aq-case-stamp" data-kind="open">Em andamento</span>
                            </button>
                            <div className="aq-case-actions">
                              <button type="button" onClick={() => iniciarEdicaoSala(sala)} aria-label="Renomear sessão" title="Renomear"><Pencil size={13} /></button>
                              <button type="button" onClick={() => void finalizarSala(sala)} aria-label="Arquivar sessão" title="Arquivar"><Archive size={13} /></button>
                            </div>
                          </>
                        )}
                        <i className="aq-case-clip" aria-hidden="true" />
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          ) : null}

          {role === "jogador" ? (
            <>
              <h2 className="aq-cases-shelf">Entrar numa sessão</h2>
              <div className="aq-cases-grid">
                <div className="aq-case aq-case-new" style={{ "--r": "-1deg", "--i": 0 } as React.CSSProperties}>
                  <span className="aq-case-tab">Convocação</span>
                  <div className="aq-case-body">
                    <label className="aq-case-field">
                      <span>Código que o mestre passou</span>
                      <input
                        placeholder="EX: A1B2C3D4"
                        value={joinCode}
                        onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
                        onKeyDown={(event) => { if (event.key === "Enter") void entrarComoJogador(); }}
                        maxLength={16}
                      />
                    </label>
                    <button type="button" className="aq-case-stampbtn" onClick={() => void entrarComoJogador()}>
                      <KeyRound size={15} /> Entrar na sessão
                    </button>
                    {joinError ? <p className="aq-case-error" role="alert">{joinError}</p> : null}
                  </div>
                </div>
                {recentSessions.map((session, index) => (
                  <article key={session.id} className="aq-case" style={{ "--r": `${[1.4, -1.6, 2][index % 3]}deg`, "--i": index + 1 } as React.CSSProperties}>
                    <span className="aq-case-tab">Recente</span>
                    <div className="aq-case-body">
                      <button
                        type="button"
                        className="aq-case-open"
                        onClick={() => { setJoinCode(session.codigo); void entrarPorCodigo(session.codigo).then((ok) => setJoinError(ok ? "" : "Essa sessão recente não está mais em curso.")); }}
                      >
                        <span className="aq-case-name">{session.nome_sala}</span>
                        <span className="aq-case-line">Código {session.codigo}</span>
                        <span className="aq-case-stamp" data-kind="open">Voltar à sessão</span>
                      </button>
                      <i className="aq-case-clip" aria-hidden="true" />
                    </div>
                  </article>
                ))}
              </div>
            </>
          ) : null}

          {mesasFinalizadas.length ? (
            <>
              <h2 className="aq-cases-shelf">Arquivados <small>{mesasFinalizadas.length}</small></h2>
              <div className="aq-cases-grid aq-cases-closed">
                {mesasFinalizadas.map((sala, index) => (
                  <article key={sala.id} className="aq-case" data-closed="true" style={{ "--r": `${[-1.4, 1.2, -2, 0.6][index % 4]}deg`, "--i": index } as React.CSSProperties}>
                    <span className="aq-case-tab">Sessão nº {String(salas.indexOf(sala) + 1).padStart(2, "0")}</span>
                    <div className="aq-case-body">
                      <div className="aq-case-open" aria-disabled="true">
                        <span className="aq-case-name">{sala.nome}</span>
                        <span className="aq-case-line">Código {roomCode(sala.id)}</span>
                        <span className="aq-case-stamp" data-kind="closed">Arquivado</span>
                      </div>
                      {role === "mestre" ? (
                        <div className="aq-case-actions">
                          <button type="button" onClick={() => void excluirSala(sala)} aria-label="Excluir sessão" title="Excluir"><Trash2 size={13} /></button>
                        </div>
                      ) : null}
                    </div>
                  </article>
                ))}
              </div>
            </>
          ) : null}
        </section>
      ) : null}

      <div className={activeMesa ? `${shellOpen ? "block" : "hidden"} aq-shell-sheet fixed inset-x-3 bottom-3 z-50 max-h-[72svh] lg:inset-x-auto lg:bottom-5 lg:left-4 lg:top-20 lg:max-h-none lg:w-[340px]` : "hidden"}>
        <div className={activeMesa ? "aq-scrollbar pointer-events-auto max-h-[72svh] overflow-y-auto aq-vtt-surface p-4 lg:h-full lg:max-h-none" : "aq-panel pointer-events-auto p-5 md:p-6"}>
          {!activeMesa ? <div className="flex items-start justify-between gap-4">
            <div>
              <div className="aq-kicker">Bridge Deck</div>
              <h1 className={`${cinzel.className} mt-2 text-2xl font-black tracking-[0.06em] text-[var(--aq-title)] lg:text-3xl`}>Mesa Tatica</h1>
              <p className="mt-2 text-xs leading-relaxed text-[var(--aq-text-muted)]">Sessão online, cenas e tokens em tempo real.</p>
            </div>
          </div> : null}

          {mesaError ? (
            <Alert 
              variant="error" 
              title="Erro na Mesa" 
              description={mesaError}
              className="mt-4"
            />
          ) : null}
          
          {!hasSession && authReady ? (
            <Alert 
              variant="info" 
              description="Entre com login para carregar sessões da mesa."
              className="mt-4"
            />
          ) : null}

          {activeMesa && salaAtiva ? (
            <button type="button" className="aq-report-open" onClick={() => { setShellOpen(false); setReportOpen(true); }}>
              <ScrollText size={15} /> Relatório do caso
            </button>
          ) : null}

          <div className={activeMesa ? "flex justify-end" : "mt-4 flex flex-wrap gap-2"}>
            {!activeMesa ? <>
            <Button 
              variant={role === "mestre" ? "primary" : "secondary"}
              onClick={() => { setRole("mestre"); setJoinedAsPlayer(false); }}
            >
              <Eye size={14} className="mr-1" /> Mestre
            </Button>
            
            <Button 
              variant={role === "jogador" ? "primary" : "secondary"}
              onClick={() => setRole("jogador")}
            >
              <Users size={14} className="mr-1" /> Jogador
            </Button>
            </> : null}
            
            {activeMesa ? (
              <Button 
                variant="danger" 
                onClick={sair} 
                disabled={signingOut}
                className="ml-auto"
              >
                <X size={14} className="mr-1" />
                {signingOut ? "Saindo..." : "Sair"}
              </Button>
            ) : null}
          </div>

          {role === "mestre" ? (
            <div className="mt-4 space-y-3">
              {salaAtiva ? (
                <Card>
                  <CardHeader className="border-b border-aq-strong/30">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold uppercase tracking-wider">Mesa Ativa</h3>
                        <p className="text-xs text-aq-text-muted mt-1">{salaAtiva.nome}</p>
                      </div>
                      <Button 
                        variant="danger" 
                        size="sm"
                        onClick={() => void finalizarSala(salaAtiva)}
                      >
                        <Archive size={14} className="mr-1" /> Finalizar
                      </Button>
                    </div>
                  </CardHeader>
                  
                  <CardContent className="space-y-3 pt-4">
                    <Input
                      label="Nome da Campanha"
                      value={roomNameDraft}
                      onChange={(e) => setRoomNameDraft(e.target.value)}
                      placeholder="Digite o nome"
                    />
                    
                    <div className="border border-aq-accent/30 bg-aq-accent/5 rounded-lg p-3">
                      <p className="text-xs font-semibold uppercase tracking-wider text-aq-accent mb-2">
                        Código de Convite
                      </p>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-lg font-black text-aq-accent">
                          {roomCode(salaAtiva.id)}
                        </span>
                        <Button 
                          variant="secondary" 
                          size="sm"
                          onClick={copyInvite}
                        >
                          <Copy size={14} className="mr-1" />
                          {copiedInvite ? "Copiado!" : "Copiar"}
                        </Button>
                      </div>
                    </div>

                    {role === "mestre" ? (
                      <label className="aq-damage-auto aq-damage-auto-menu">
                        <input type="checkbox" checked={autoDamage} onChange={(event) => toggleAutoDamage(event.target.checked)} />
                        <span>
                          Aceitar sempre o dano dos jogadores em monstros
                          <small>Vale só nesta sala. Dano em outros personagens continua esperando você tocar em Aplicar.</small>
                        </span>
                      </label>
                    ) : null}
                    
                    <div className="flex gap-2">
                      <Button 
                        variant="secondary"
                        onClick={renomearSala}
                        className="flex-1"
                      >
                        <Pencil size={14} className="mr-1" /> Salvar
                      </Button>
                      <Button 
                        variant="primary"
                        onClick={criarCena}
                        disabled={!salaAtiva}
                        className="flex-1"
                      >
                        <Plus size={14} className="mr-1" /> Cena
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ) : null}

              {/* trocar de campanha e na tela inicial; dentro da sessao a lista so atrapalha */}
              {!activeMesa ? (
              <Card>
                <CardHeader className="border-b border-aq-strong/30 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold uppercase tracking-wider">Campanhas</h3>
                    <p className="text-xs text-aq-text-muted mt-1">Mesas arquivadas ficam fora dos convites</p>
                  </div>
                  <Button 
                    variant="primary" 
                    size="sm"
                    onClick={criarSala}
                  >
                    <Plus size={14} className="mr-1" /> Nova
                  </Button>
                </CardHeader>
                
                <CardContent className="space-y-2 pt-4">
                  {mesasNaoAtivas.length ? (
                    mesasNaoAtivas.map((sala) => (
                      <div 
                        key={sala.id}
                        className="group flex items-center justify-between gap-2 p-3 rounded-lg border border-aq-strong/30 hover:border-aq-accent/50 hover:bg-aq-accent/5 transition-all cursor-pointer"
                        onClick={() => setSalaAtiva(sala)}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-aq-text truncate">
                            {sala.nome}
                          </p>
                          <p className="text-xs font-mono text-aq-accent mt-1">
                            {roomCode(sala.id)}
                          </p>
                        </div>
                        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <Button 
                            variant="secondary" 
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSalaAtiva(sala);
                            }}
                            aria-label={`Editar ${sala.nome}`}
                          >
                            <Pencil size={14} />
                          </Button>
                          <Button 
                            variant="danger" 
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              void finalizarSala(sala);
                            }}
                            aria-label={`Arquivar ${sala.nome}`}
                          >
                            <Archive size={14} />
                          </Button>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="text-center py-4 text-xs text-aq-text-muted">
                      Nenhuma outra mesa ativa
                    </div>
                  )}
                </CardContent>
              </Card>
              ) : null}

              {/* contadores de cenas/tokens/mapa removidos: nao ajudavam a jogar */}

              <Card>
                <CardHeader className="border-b border-aq-strong/30">
                  <h3 className="text-sm font-semibold uppercase tracking-wider">Controle da Cena</h3>
                  <p className="mt-1 text-xs text-aq-text-muted">Coloque personagens prontos ou crie ameacas com ficha completa.</p>
                </CardHeader>
                <CardContent className="space-y-3 pt-4">
                  <Select
                    label="Escolher Ficha"
                    placeholder="Selecione uma ficha"
                    options={fichas.map((ficha) => ({
                      value: ficha.id,
                      label: `${ficha.nome_personagem} (${ficha.sistema_preset})`,
                    }))}
                    value={fichaParaTokenId}
                    onChange={(v) => setFichaParaTokenId(String(v))}
                  />
                  
                  <Input
                    label="Nome no Mapa"
                    placeholder="Nome do token"
                    value={tokenLabel}
                    onChange={(e) => setTokenLabel(e.target.value)}
                  />
                  
                  <Button 
                    onClick={criarTokenDaFicha} 
                    disabled={!fichaParaTokenId || !cenaAtiva}
                    className="w-full"
                  >
                    <Plus size={14} className="mr-1" /> Colocar Ficha
                  </Button>

                  <div className="aq-bestiary-card">
                    <div className="flex items-start gap-3">
                      <span className="aq-bestiary-icon"><Skull size={16} /></span>
                      <div className="min-w-0">
                        <div className="text-[10px] font-black uppercase tracking-[0.2em] text-[var(--aq-accent)]">Bestiario do Mestre</div>
                        <p className="mt-1 text-xs leading-relaxed text-[var(--aq-text-muted)]">
                          Cria uma ficha de monstro/NPC e já coloca o corpo no mapa.
                        </p>
                      </div>
                    </div>
                    <div className="aq-bestiary-import">
                      <span>Meus monstros{myMonsters.length ? ` (${myMonsters.length})` : ""}</span>
                      <div className="flex gap-1.5">
                        <button type="button" onClick={() => monsterFolderRef.current?.click()} disabled={Boolean(importingMonsters)}>Importar pasta</button>
                        <button type="button" onClick={() => monsterFilesRef.current?.click()} disabled={Boolean(importingMonsters)}>Imagens</button>
                      </div>
                      <input ref={monsterFilesRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden onChange={(e) => void importMonsterImages(e.target.files)} />
                      <input
                        ref={(node) => {
                          monsterFolderRef.current = node;
                          // selecao de pasta inteira (Chrome, Edge, Firefox, Safari)
                          if (node) node.setAttribute("webkitdirectory", "");
                        }}
                        type="file"
                        multiple
                        hidden
                        onChange={(e) => void importMonsterImages(e.target.files)}
                      />
                    </div>
                    {importingMonsters ? (
                      <div className="aq-bestiary-progress"><i style={{ width: `${(importingMonsters.done / importingMonsters.total) * 100}%` }} /><span>Importando {importingMonsters.done} / {importingMonsters.total}</span></div>
                    ) : null}
                    {myMonsters.length ? (
                      <div className="aq-bestiary-grid" role="listbox" aria-label="Meus monstros">
                        {myMonsters.map((tpl) => (
                          <div key={tpl.id} className="relative">
                            <button
                              type="button"
                              role="option"
                              aria-selected={monsterPresetId === `tpl:${tpl.id}`}
                              className="aq-bestiary-pick w-full"
                              data-active={monsterPresetId === `tpl:${tpl.id}`}
                              onClick={() => setMonsterPresetId((current) => (current === `tpl:${tpl.id}` ? "" : `tpl:${tpl.id}`))}
                              title={`${tpl.nome} · ${tpl.categoria}`}
                            >
                              {tpl.avatar_url ? <img src={tpl.avatar_url} alt="" loading="lazy" /> : <Skull size={28} />}
                              <span className="aq-bestiary-pick-name">{tpl.nome}</span>
                              <span className="aq-bestiary-pick-meta" style={{ color: ELEMENT_COLORS[tpl.categoria.toLowerCase()] }}>{tpl.categoria}</span>
                            </button>
                            <button type="button" className="aq-bestiary-del" onClick={() => void removeMyMonster(tpl.id)} aria-label={`Remover ${tpl.nome}`} title="Remover"><X size={11} /></button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] leading-relaxed text-[var(--aq-text-muted)]">Importe as imagens das suas criaturas: cada imagem vira um monstro, com o nome do arquivo e o elemento da pasta.</p>
                    )}
                    <div className="aq-bestiary-import"><span>Ordem Paranormal</span></div>
                    <div className="aq-bestiary-filter" role="tablist" aria-label="Filtrar por elemento">
                      {["Todos", "Sangue", "Morte", "Conhecimento", "Energia", "Medo"].map((el) => (
                        <button key={el} type="button" role="tab" aria-selected={bestiaryFilter === el} data-active={bestiaryFilter === el} onClick={() => setBestiaryFilter(el)}>{el}</button>
                      ))}
                    </div>
                    <div className="aq-bestiary-grid aq-bestiary-grid-scroll" role="listbox" aria-label="Criaturas da Ordem">
                      {ORDEM_BESTIARY.filter((m) => bestiaryFilter === "Todos" || m.elemento === bestiaryFilter).map((monster) => (
                        <button
                          key={monster.id}
                          type="button"
                          role="option"
                          aria-selected={monsterPresetId === monster.id}
                          className="aq-bestiary-pick"
                          data-active={monsterPresetId === monster.id}
                          data-threat={monster.ameaca}
                          onClick={() => setMonsterPresetId((current) => (current === monster.id ? "" : monster.id))}
                          title={`${monster.nome} · VD ${monster.vd} · ${monster.tamanho} · PV ${monster.pv} · DEF ${monster.defesa} ${monster.provisorio === false ? "(livro beta 0.2)" : "(estimados pelo VD)"}`}
                        >
                          <img src={monsterImage(monster)} alt="" loading="lazy" />
                          <span className="aq-bestiary-pick-name">{monster.nome}</span>
                          <span className="aq-bestiary-pick-meta">VD {monster.vd}{monster.tokenSize && monster.tokenSize > 1 ? ` · ${monster.tamanho}` : ""}</span>
                          {monster.provisorio === false ? <span className="aq-bestiary-pick-badge">Livro</span> : null}
                        </button>
                      ))}
                    </div>
                    {monsterPresetId ? (
                      <p className="text-[11px] leading-relaxed text-[var(--aq-text-muted)]">
                        {monsterPresetId.startsWith("tpl:")
                          ? "Entra com a sua imagem. PV e Defesa provisórios: complete pela ficha oficial."
                          : `${BESTIARY_ALL.find((m) => m.id === monsterPresetId)?.resumo ?? ""} Ficha completa: atributos, ataques e habilidades.`}
                      </p>
                    ) : null}
                    <Input
                      label="Nome da criatura"
                      placeholder={BESTIARY_ALL.find((m) => m.id === monsterPresetId)?.nome ?? myMonsters.find((m) => `tpl:${m.id}` === monsterPresetId)?.nome ?? "Ex: Infectado, Cultista, Anomalia"}
                      value={monsterName}
                      onChange={(e) => setMonsterName(e.target.value)}
                    />
                    <Button
                      variant="secondary"
                      onClick={criarMonstroNaCena}
                      disabled={!cenaAtiva || creatingMonster}
                      className="w-full"
                    >
                      <Skull size={14} className="mr-1" />
                      {creatingMonster ? "Invocando..." : monsterPresetId ? "Colocar na Cena" : "Criar Monstro na Cena"}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          ) : null}

          {role === "jogador" ? (
            <div className="mt-6 space-y-4">
              {!activeMesa ? <>
              <Card>
                <CardHeader>
                  <h3 className="text-sm font-semibold uppercase tracking-wider">Entrada Rápida</h3>
                  <p className="text-xs text-aq-text-muted mt-1">Insira as runas de convite da mesa do mestre</p>
                </CardHeader>
                <CardContent className="space-y-3 pt-4">
                  <Input
                    label="Código de Convite"
                    placeholder="Ex: ABCD1234"
                    icon={<KeyRound size={18} />}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  />
                  
                  <Button onClick={entrarComoJogador} className="w-full">
                    <Users size={14} className="mr-1" /> Entrar
                  </Button>
                  
                  {joinError && (
                    <Alert variant="error" description={joinError} />
                  )}
                </CardContent>
              </Card>
              {recentSessions.length ? (
                <div className="border border-white/10 bg-slate-950/70 p-4">
                  <div className="aq-kicker">Sessões recentes</div>
                  <div className="mt-3 grid gap-1.5">
                    {recentSessions.map((session) => (
                      <button key={session.id} onClick={() => { setJoinCode(session.codigo); void entrarPorCodigo(session.codigo).then((ok) => setJoinError(ok ? "" : "Essa sessão recente não está mais em curso.")); }} className="flex items-center justify-between border border-white/10 bg-stone-950/70 px-3 py-2 text-left transition hover:border-amber-300/30 hover:bg-amber-400/10">
                        <span className="min-w-0">
                          <span className="block truncate text-[11px] font-black uppercase tracking-[0.14em] text-[var(--aq-title)]">{session.nome_sala}</span>
                          <span className="mt-1 block font-mono text-[10px] font-black tracking-[0.2em] text-amber-300">{session.codigo}</span>
                        </span>
                        <span className="text-[9px] font-black uppercase tracking-[0.16em] text-[var(--aq-text-muted)]">Entrar</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              </> : null}
              {joinedAsPlayer ? (
                <Card>
                  <CardHeader>
                    <h3 className="text-sm font-semibold uppercase tracking-wider">Sua Ficha</h3>
                    <p className="text-xs text-aq-text-muted mt-1">Escolha ou crie o personagem; o mestre aprova a entrada</p>
                    {fichaRequestState ? (
                      <p className="aq-ficha-request-status" data-state={fichaRequestState}>
                        {fichaRequestState === "pending" ? "Aguardando o mestre aceitar sua ficha…" : fichaRequestState === "accepted" ? "O mestre aceitou: seu personagem está na cena." : "O mestre recusou esta ficha. Fale com ele ou escolha outra."}
                      </p>
                    ) : null}
                  </CardHeader>
                  <CardContent className="space-y-3 pt-4">
                    <Select
                      label="Personagem"
                      placeholder={fichas.length ? "Selecione sua ficha" : "Nenhuma ficha encontrada"}
                      options={fichas.map((ficha) => ({
                        value: ficha.id,
                        label: `${ficha.nome_personagem} (${ficha.sistema_preset})`,
                      }))}
                      value={fichaEscolhidaId}
                      onChange={(v) => setFichaEscolhidaId(String(v))}
                    />
                    
                    <div className="flex flex-wrap gap-2">
                      <Button 
                        variant="primary"
                        onClick={vincularFichaComoJogador} 
                        disabled={!fichaEscolhidaId}
                      >
                        Pedir para entrar
                      </Button>
                      
                      <Button 
                        variant="secondary"
                        onClick={criarFichaJogadorRapida}
                      >
                        <Plus size={14} className="mr-1" /> Criar Ficha
                      </Button>
                      
                      {fichaEscolhidaId && (
                        <Button 
                          variant="secondary"
                          onClick={() => router.push(fichaHref(fichaEscolhidaId))}
                        >
                          Abrir Ficha
                        </Button>
                      )}
                    </div>
                    {fichaRequestState !== "pending" && fichaRequestState !== "accepted" ? (
                      <div className="aq-prontos">
                        <h4>Primeira vez? Pegue um personagem pronto</h4>
                        {PERSONAGENS_PRONTOS.map((p) => (
                          <button key={p.id} type="button" className="aq-pronto" onClick={() => void usarPersonagemPronto(p)} disabled={Boolean(criandoPronto)}>
                            <strong>{p.nome}</strong>
                            <em>{criandoPronto === p.id ? "Preparando…" : p.papel}</em>
                            <span>{p.frase}</span>
                          </button>
                        ))}
                        <p>São de Ordem Paranormal. A ficha fica sua e você pode mudar o que quiser.</p>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {activeMesa ? (
        // celular: todas as acoes numa barra so, na zona do polegar
        <nav className="aq-mobile-dock" aria-label="Ações da mesa">
          <button type="button" onClick={() => { closeOtherPanels("chat"); window.dispatchEvent(new CustomEvent("aq:open-chat")); }}><MessageSquare size={19} /><span>Chat</span></button>
          {myFichaId ? (
            <button type="button" onClick={() => { closeOtherPanels("ficha"); setFichaDrawerId(myFichaId); }}><ScrollText size={19} /><span>Ficha</span></button>
          ) : null}
          {role === "mestre" ? (
            <button type="button" data-active={initiativeOpen} onClick={() => { closeOtherPanels("turno"); setInitiativeOpen((current) => !current); }}><Swords size={19} /><span>Turno</span></button>
          ) : null}
          {role === "mestre" ? (
            <button type="button" onClick={() => { closeOtherPanels("cena"); window.dispatchEvent(new CustomEvent("aq:open-tools")); }}><SlidersHorizontal size={19} /><span>Cena</span></button>
          ) : null}
          {role === "mestre" ? (
            <button type="button" data-active={testOpen} onClick={() => { closeOtherPanels("teste"); setTestOpen((current) => !current); }}><Dices size={19} /><span>Teste</span></button>
          ) : null}
          {role === "mestre" ? (
            <button type="button" data-active={notesOpen} onClick={() => { closeOtherPanels("notas"); setNotesOpen((current) => !current); }}><NotebookPen size={19} /><span>Notas</span></button>
          ) : null}
          <button type="button" data-active={quadroOpen} onClick={() => { closeOtherPanels("quadro"); setQuadroOpen((current) => !current); }}><Waypoints size={19} /><span>Quadro</span></button>
          <button type="button" data-active={shellOpen} onClick={() => { closeOtherPanels("menu"); setShellOpen((current) => !current); }}><Menu size={19} /><span>Menu</span></button>
        </nav>
      ) : null}

      {activeMesa && visibleRoster.length > 0 ? (
        <div className="aq-compact-roster aq-roster-dock">
          <div className="aq-scrollbar flex w-full gap-2 overflow-x-auto pb-1">
            {visibleRoster.map(({ token, ficha, vida, pe, sanidade }) => {
              const initials = (ficha?.nome_personagem ?? token.nome).slice(0, 2).toUpperCase();
              const hp = vida?.max ? Math.max(0, Math.min(1, vida.atual / vida.max)) : 0;
              const isMaster = role === "mestre";
              return (
                <button
                  key={token.id}
                  onClick={() => setSelectedToken(token)}
                  data-active={selectedToken?.id === token.id}
                  data-low={hp <= 0.25}
                  className="aq-dossier"
                  style={{ ["--hp" as string]: hp }}
                  title={`${ficha?.nome_personagem ?? token.nome} · Vida ${vida ? `${vida.atual}/${vida.max}` : "--"}${isMaster && sanidade ? ` · SAN ${sanidade.atual}/${sanidade.max}` : ""}${isMaster && pe ? ` · PE ${pe.atual}/${pe.max}` : ""}`}
                >
                  <span className="aq-dossier-ring">
                    {ficha?.avatar_url ? <img src={ficha.avatar_url} alt="" /> : <em>{initials}</em>}
                  </span>
                  <span className="aq-dossier-name">{!isMaster && ficha?.user_id === currentUserId ? "Você" : ficha?.nome_personagem ?? token.nome}</span>
                  <span className="aq-dossier-hp">{vida ? `${vida.atual}/${vida.max}` : "--"}</span>
                  {isMaster && token.ficha_id ? (
                    <span role="button" tabIndex={0} aria-label="Abrir ficha" className="aq-dossier-sheet" onClick={(event) => { event.stopPropagation(); setFichaDrawerId(token.ficha_id!); }}>
                      <ScrollText size={11} />
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {activeMesa && (handouts.length > 0 || role === "mestre") ? (
        <div className="aq-handout-dock" data-open={handoutShelfOpen}>
          <div className="aq-handout-header">
            <button type="button" onClick={() => setHandoutShelfOpen((current) => !current)} className="aq-handout-toggle" aria-expanded={handoutShelfOpen}>
              <span className="aq-handout-mark"><ScrollText size={14} /></span>
              <span className="min-w-0">
                <span className="block truncate text-[10px] font-black uppercase tracking-[0.18em] text-[var(--aq-title)]">Arquivos</span>
                <span className="block truncate text-[8px] uppercase tracking-[0.16em] text-[var(--aq-text-muted)]">{role === "mestre" ? "Você decide o que eles veem" : "Descobertos pelo grupo"}</span>
              </span>
              <span className="aq-handout-count">{handouts.length}</span>
            </button>
          </div>
          <div className="aq-handout-list aq-scrollbar">
            {role === "mestre" ? (
              <button type="button" className="aq-handout-new" onClick={() => { setHandoutFormError(""); setHandoutFormOpen(true); }}>
                <Plus size={13} /> Novo arquivo
              </button>
            ) : null}
            {handouts.length === 0 ? <p className="aq-handout-empty">Nenhum arquivo ainda.</p> : null}
            {handouts.map((handout) => {
              const onBoard = boardHandoutIds.includes(handout.id);
              return (
                <div key={handout.id} className="aq-handout-card" data-hidden={role === "mestre" && !handout.visible_to_players}>
                  <button type="button" onClick={() => setSelectedHandout(handout)} className="aq-handout-open">
                    <div className="aq-handout-thumb">
                      {handout.image_url ? <HandoutImg src={handout.image_url} alt={handout.titulo} /> : <ScrollText size={18} />}
                    </div>
                    <div className="min-w-0 text-left">
                      <div className="truncate text-[10px] font-black uppercase tracking-[0.12em] text-[var(--aq-title)]">{handout.titulo}</div>
                      <div className="mt-1 truncate text-[8px] uppercase tracking-[0.16em] text-[var(--aq-text-muted)]">
                        {handout.tipo || "documento"}
                        {role === "mestre" ? ` · ${handout.visible_to_players ? "visível" : "escondido"}${onBoard ? " · no mapa" : ""}` : ""}
                      </div>
                    </div>
                  </button>
                  {role === "mestre" ? (
                    <div className="aq-handout-actions" hidden={handout.tipo === ROTEIRO_TIPO}>
                      <button type="button" onClick={() => void alternarHandoutVisivel(handout)} className="aq-handout-act" data-on={Boolean(handout.visible_to_players)} aria-label={handout.visible_to_players ? `Esconder ${handout.titulo} dos jogadores` : `Mostrar ${handout.titulo} aos jogadores`} title={handout.visible_to_players ? "Esconder dos jogadores" : "Mostrar aos jogadores"}>
                        {handout.visible_to_players ? <Eye size={13} /> : <EyeOff size={13} />}
                      </button>
                      <button type="button" onClick={() => (onBoard ? void tirarHandoutDoMapa(handout) : prenderHandoutNoMapa(handout))} className="aq-handout-act" data-on={onBoard} aria-label={onBoard ? `Tirar ${handout.titulo} do mapa` : `Prender ${handout.titulo} no mapa`} title={onBoard ? "Tirar do mapa" : "Prender no mapa (centro da vista)"}>
                        <MapPin size={13} />
                      </button>
                      <button type="button" onClick={() => void excluirHandout(handout)} className="aq-handout-act aq-handout-act-danger" aria-label={`Excluir ${handout.titulo}`} title="Excluir">
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
      {handoutFormOpen ? (
        <HandoutForm saving={handoutSaving} error={handoutFormError} onCancel={() => setHandoutFormOpen(false)} onSave={(draft) => void criarHandout(draft)} />
      ) : null}
    </main>
  );
}
