"use client";
import { SigilLoader } from "@/src/components/ui/Sigil";
import { applyCombatResourceChange, getCombatResource, rollDiceExpression as rollFormula } from "@/src/lib/combat";
import { cutoutExt, removeBackground, type CutoutKind } from "@/src/lib/cutout";
import { healOf, healOfAbility, normalizeItems, type CarriedItem } from "@/src/lib/healing";
import { resetDeathTests, resourceName, salvarSeIgual } from "@/src/lib/sheetCombat";
import ItemList from "@/src/components/ficha/ItemList";
import SpellFx from "@/src/components/fx/SpellFx";
import { detectElement, type SpellCast } from "@/src/lib/elements";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { displayFont as cinzel, bodyFont as inter, osdFont as osd } from "@/src/lib/fonts";
import {
  ArrowLeft,
  Camera,
  Dice5,
  Dices,
  Plus,
  Search,
  Shield,
  Trash2,
  X,
} from "lucide-react";
import { PRESETS } from "@/src/lib/constants";
import Op2Sheet from "@/src/components/ficha/Op2Sheet";
import AttributePentagram, { classColor } from "@/src/components/ficha/AttributePentagram";
import { DiceRoll3D, type DiceRollEvent } from "@/src/components/vtt/DiceRoll3D";
import { OP2_PRESET_KEY, normalizeOp2, type Op2Data } from "@/src/lib/op2";
import { supabase } from "@/src/lib/supabase";
import { AttributeDefinition, AttributeMap, ChoiceOption, Skill, SystemPreset } from "@/src/lib/types";
import IdentityBriefing from "@/src/components/ficha/IdentityBriefing";
import WeaponModsEditor from "@/src/components/ficha/WeaponModsEditor";
import ChoiceLibrary from "@/src/components/ficha/ChoiceLibrary";


const DEFAULT_ATTRIBUTE_LAYOUT: AttributeDefinition[] = [
  { id: "agilidade", label: "AGI", nome: "Agilidade" },
  { id: "intelecto", label: "INT", nome: "Intelecto" },
  { id: "vigor", label: "VIG", nome: "Vigor" },
  { id: "presenca", label: "PRE", nome: "Presenca" },
  { id: "forca", label: "FOR", nome: "Forca" },
];

const DEFAULT_ATTRS: AttributeMap = {
  forca: 1,
  agilidade: 1,
  destreza: 1,
  vigor: 1,
  intelecto: 1,
  presenca: 1,
  sabedoria: 1,
  carisma: 1,
};

const DEFAULT_STATUS = {
  vida: { atual: 10, max: 10 },
  sanidade: { atual: 10, max: 10 },
  pe: { atual: 10, max: 10 },
};

const DEFAULT_DEFESA = {
  passiva: 10,
  bloqueio: 0,
  esquiva: 0,
  outros: 0,
};

type ModalType = "habilidades" | "armas" | null;
type SelectionMenuType = "sistema" | "raca" | "origem" | "classe" | "trilha" | null;

function uid() {
  return Date.now() + Math.floor(Math.random() * 1000);
}

function rollDiceExpression(formula: string) {
  const matches = Array.from(formula.matchAll(/(\d+)d(\d+)/gi));
  const rolls: number[] = [];

  matches.forEach((match) => {
    const count = Number(match[1] ?? 0);
    const sides = Number(match[2] ?? 0);
    for (let index = 0; index < count; index += 1) {
      rolls.push(Math.floor(Math.random() * sides) + 1);
    }
  });

  return {
    total: rolls.reduce((sum, value) => sum + value, 0),
    rolls,
  };
}

// recursos que a mesa muda (dano, cura, estado de combate)
/** arte do personagem: a enviada e a sem fundo; `usar` diz qual vai para o mapa */
type ArteFicha = { original: string; recorte: string | null; fundo: CutoutKind; usar: "original" | "recorte" };

function vitalsOf(dados: Record<string, any> | null | undefined) {
  return {
    status: dados?.status ?? null,
    combat_state: dados?.combat_state ?? null,
    combat_log: dados?.combat_log ?? null,
    pv: dados?.op2?.pv ?? null,
    pd: dados?.op2?.pd ?? null,
  };
}

function withVitals(dados: Record<string, any>, v: ReturnType<typeof vitalsOf>) {
  const next: Record<string, any> = { ...dados };
  if (v.status) next.status = v.status;
  if (v.combat_state !== null) next.combat_state = v.combat_state;
  if (v.combat_log) next.combat_log = v.combat_log;
  if (next.op2 && (v.pv || v.pd)) next.op2 = { ...next.op2, ...(v.pv ? { pv: v.pv } : {}), ...(v.pd ? { pd: v.pd } : {}) };
  return next;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function getPreset(presetId?: string): SystemPreset {
  return PRESETS[presetId as keyof typeof PRESETS] ?? PRESETS.ordem_paranormal;
}

function getChoiceByName(options: ChoiceOption[] = [], nome?: string) {
  return options.find((option) => option.nome === nome) ?? null;
}

function getChoiceLabel(nome?: string, customValue?: string) {
  return nome === "Personalizada" ? customValue || "Personalizada" : nome || "";
}

function getPathLabel(systemPreset?: string) {
  if (systemPreset === "ordem_paranormal") {
    return "Trilha";
  }

  if (systemPreset === "memorias_postumas") {
    return "Estilo de Luta";
  }

  return "Caminho / Arquétipo";
}

function getPathMenuTitle(systemPreset?: string) {
  if (systemPreset === "ordem_paranormal") {
    return "Trilhas";
  }

  if (systemPreset === "memorias_postumas") {
    return "Estilos de Luta";
  }

  return "Caminhos / Arquétipos";
}

function getPathOptions(classOption: ChoiceOption | null) {
  return classOption?.caminhos ?? [];
}

function buildAutoSkillMap(
  preset: SystemPreset,
  race: ChoiceOption | null,
  origin: ChoiceOption | null,
  classOption: ChoiceOption | null,
  pathOption: ChoiceOption | null,
) {
  const treino = preset.proficienciaTreino ?? 2;
  const map: Record<string, number> = {};

  [race, origin, classOption, pathOption].forEach((option) => {
    (option?.proficiencias ?? []).forEach((skill) => {
      map[skill] = Math.max(map[skill] ?? 0, treino);
    });
  });

  return map;
}

function buildDerivedAbilities(
  preset: SystemPreset,
  race: ChoiceOption | null,
  origin: ChoiceOption | null,
  classOption: ChoiceOption | null,
  pathOption: ChoiceOption | null,
) {
  const automaticas: Array<Skill & { sourceType: string }> = [];

  if (origin?.poder) {
    automaticas.push({
      id: uid(),
      nome: origin.nome,
      desc: origin.poder,
      dado: "-",
      subcat: "Origem",
      fonte: preset.nome,
      sourceType: "origem",
    });
  }

  const raceLabel = getChoiceLabel(race?.nome, race?.custom ? race?.desc : "");
  if (race && race.tags?.length) {
    automaticas.push({
      id: uid(),
      nome: raceLabel,
      desc: race.tags.join(", "),
      dado: "-",
      subcat: "Raca",
      fonte: preset.nome,
      sourceType: "raca",
    });
  }

  const flatCatalog: Skill[] = (preset.categorias_hab ?? []).flatMap((category) => {
    const source = preset[category.id];
    return Array.isArray(source) ? source : [];
  });

  const className = getChoiceLabel(classOption?.nome, classOption?.desc);
  const classGroup = classOption?.grupo?.toLowerCase() ?? "";
  const raceName = getChoiceLabel(race?.nome, race?.desc);
  const pathName = getChoiceLabel(pathOption?.nome, pathOption?.desc);

  flatCatalog.forEach((entry) => {
    const subcat = entry.subcat?.toLowerCase() ?? "";
    if (className && subcat === className.toLowerCase()) {
      automaticas.push({ ...entry, id: uid(), sourceType: "classe" });
    }
    if (raceName && subcat === raceName.toLowerCase()) {
      automaticas.push({ ...entry, id: uid(), sourceType: "raca" });
    }
    if (pathName && subcat === pathName.toLowerCase()) {
      automaticas.push({ ...entry, id: uid(), sourceType: "caminho" });
    }
    if (classGroup && subcat === classGroup) {
      automaticas.push({ ...entry, id: uid(), sourceType: "classe" });
    }
  });

  return automaticas;
}

function normalizeFicha(record: any) {
  const preset = getPreset(record?.sistema_preset);
  const fallbackClass = preset.classes?.[0]?.nome ?? "";
  const fallbackRace = preset.racas?.[0]?.nome ?? "";
  const fallbackOrigin = preset.origens?.[0]?.nome ?? "";
  const progressMin = preset.progressMin ?? 1;

  const dados = {
    ...(record?.dados ?? {}),
    avatar_url: record?.dados?.avatar_url ?? record?.avatar_url ?? "",
    idade: record?.dados?.idade ?? "",
    altura: record?.dados?.altura ?? "",
    gostos: record?.dados?.gostos ?? "",
    habilidades: Array.isArray(record?.dados?.habilidades) ? record.dados.habilidades : [],
    armas: Array.isArray(record?.dados?.armas) ? record.dados.armas : [],
    itens: normalizeItems(record?.dados?.itens),
    rolagens_status: record?.dados?.rolagens_status ?? {},
    pericias: record?.dados?.pericias ?? {},
    defesa: {
      ...DEFAULT_DEFESA,
      ...(record?.dados?.defesa ?? {}),
    },
    atributos: {
      ...DEFAULT_ATTRS,
      ...(record?.dados?.atributos ?? {}),
    },
    status: {
      ...DEFAULT_STATUS,
      ...(record?.dados?.status ?? {}),
      vida: { ...DEFAULT_STATUS.vida, ...(record?.dados?.status?.vida ?? {}) },
      sanidade: { ...DEFAULT_STATUS.sanidade, ...(record?.dados?.status?.sanidade ?? {}) },
      pe: { ...DEFAULT_STATUS.pe, ...(record?.dados?.status?.pe ?? {}) },
    },
    classe: record?.dados?.classe ?? fallbackClass,
    classe_custom: record?.dados?.classe_custom ?? "",
    trilha: record?.dados?.trilha ?? preset.classes?.[0]?.caminhos?.[0]?.nome ?? "",
    trilha_custom: record?.dados?.trilha_custom ?? "",
    origem: record?.dados?.origem ?? fallbackOrigin,
    origem_custom: record?.dados?.origem_custom ?? "",
    raca: record?.dados?.raca ?? fallbackRace,
    raca_custom: record?.dados?.raca_custom ?? "",
    progressao: record?.dados?.progressao ?? record?.dados?.nex ?? progressMin,
    deslocamento: record?.dados?.deslocamento ?? preset.racas?.[0]?.deslocamento ?? "9m",
  };

  return {
    ...record,
    sistema_preset: record?.sistema_preset ?? "ordem_paranormal",
    dados,
  };
}

function StatBar({
  label,
  value,
  max,
  fill,
  onChange,
}: {
  label: string;
  value: number;
  max: number;
  fill: string;
  onChange: (next: { atual?: number; max?: number }) => void;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-[0.24em] text-[var(--aq-text-muted)]">
        <span>{label}</span>
        <div className="flex items-center gap-2 text-[var(--aq-title)]">
          <input
            type="number"
            value={value}
            onChange={(e) => onChange({ atual: parseInt(e.target.value, 10) || 0 })}
            className="w-12 bg-transparent text-right outline-none"
          />
          <span className="text-[var(--aq-text-subtle)]">/</span>
          <input
            type="number"
            value={max}
            onChange={(e) => onChange({ max: parseInt(e.target.value, 10) || 0 })}
            className="w-12 bg-transparent text-right outline-none text-[var(--aq-text)]"
          />
        </div>
      </div>
      <div className="flex items-center gap-2 rounded-full border border-[var(--aq-border)] bg-[rgba(11,7,12,0.75)] px-2 py-1">
        <button
          onClick={() => onChange({ atual: Math.max(0, value - 1) })}
          className="px-3 text-lg font-black text-[var(--aq-text-subtle)] transition-colors hover:text-[var(--aq-accent)]"
        >
          -
        </button>
        <div className="h-4 flex-1 overflow-hidden rounded-full bg-[rgba(17,12,19,0.95)]">
          <div className="h-full rounded-full transition-all duration-300" style={{ width: `${pct}%`, background: fill }} />
        </div>
        <button
          onClick={() => onChange({ atual: Math.min(max, value + 1) })}
          className="px-3 text-lg font-black text-[var(--aq-text-subtle)] transition-colors hover:text-[var(--aq-accent)]"
        >
          +
        </button>
      </div>
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return <div className="aq-empty-state">{message}</div>;
}

export default function FichaPersonagemPage() {
  const params = useParams();
  const router = useRouter();
  const id = params?.id as string | undefined;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [recortando, setRecortando] = useState(false);

  const [ficha, setFicha] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [activeTab, setActiveTab] = useState<"pericias" | "habilidades" | "armas">("pericias");
  const [modalOpen, setModalOpen] = useState<ModalType>(null);
  const [selectionMenu, setSelectionMenu] = useState<SelectionMenuType>(null);
  const modalOpenRef = useRef<ModalType>(null);
  const selectionMenuRef = useRef<SelectionMenuType>(null);
  modalOpenRef.current = modalOpen;
  selectionMenuRef.current = selectionMenu;
  const [searchTerm, setSearchTerm] = useState("");
  const [compendiumFilter, setCompendiumFilter] = useState("all");
  const [mesaQueryId, setMesaQueryId] = useState<string | null>(null);
  const [editingSheet, setEditingSheet] = useState(false);
  const [diceFx, setDiceFx] = useState<DiceRollEvent | null>(null);
  const diceFxTimerRef = useRef<number | null>(null);
  const [rollToast, setRollToast] = useState<{ label: string; die: number; total: number; bonus: number } | null>(null);
  const rollToastTimerRef = useRef<number | null>(null);

  // ?embed=1: ficha aberta na gaveta da mesa (iframe da mesma origem)
  const [embedded, setEmbedded] = useState(false);
  useEffect(() => {
    const isEmbed = new URLSearchParams(window.location.search).get("embed") === "1" && window.parent !== window;
    setEmbedded(isEmbed);
    if (!isEmbed) return;
    document.documentElement.dataset.embed = "1";
    // Esc com o foco dentro da ficha fecha a gaveta da mesa
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // espera os outros ouvintes: se um modal consumiu o Esc, a gaveta fica
      window.setTimeout(() => {
        if (!event.defaultPrevented) window.parent.postMessage({ type: "aq:close-ficha" }, window.location.origin);
      }, 0);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      delete document.documentElement.dataset.embed;
    };
  }, []);
  const sendDice = useCallback(
    (event: DiceRollEvent) => {
      if (embedded) {
        window.parent.postMessage({ type: "aq:dice", event }, window.location.origin);
        return true;
      }
      return false;
    },
    [embedded],
  );

  useEffect(() => {
    setMesaQueryId(new URLSearchParams(window.location.search).get("mesa"));
  }, []);

  useEffect(() => {
    if (!id || id === "undefined") {
      setLoading(false);
      return;
    }

    const carregarFicha = async () => {
      try {
        const { data, error } = await supabase.from("fichas").select("*").eq("id", id).single();
        if (error) {
          throw error;
        }
        setFicha(normalizeFicha(data));
      } catch (error) {
        console.error("Erro ao carregar ficha:", error);
      } finally {
        setLoading(false);
      }
    };

    carregarFicha();
  }, [id]);

  // recursos vitais na ultima gravacao: se o jogador nao mexeu neles desde
  // entao, o salvamento automatico mantem os do banco (dano vindo da mesa)
  const savedVitalsRef = useRef<string | null>(null);
  // sempre a ficha mais nova, para quem continua depois de uma espera
  const fichaRef = useRef<any>(null);
  fichaRef.current = ficha;
  /**
   * Depois de gravar: a tela fica com a vida gravada, a menos que a mesa ja tenha
   * trazido outra mais nova (`antes` e a vida que a tela tinha ao comecar).
   */
  const assumirGravado = (antes: string, gravado: Record<string, any>, mudar: (dados: Record<string, any>) => Record<string, any> = (d) => d) =>
    setFicha((current: any) => {
      if (!current) return current;
      const igual = JSON.stringify(vitalsOf(current.dados)) === antes;
      const dados = withVitals(mudar(current.dados), vitalsOf(igual ? gravado : current.dados));
      if (igual) savedVitalsRef.current = JSON.stringify(vitalsOf(dados));
      return { ...current, dados };
    });
  // dano e cura aplicados na mesa chegam aqui na hora; so os recursos vitais
  // sao trocados, para nao apagar o que o jogador esta digitando
  useEffect(() => {
    if (!id) return;
    const channel = supabase
      .channel(`ficha_vital_${id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "fichas", filter: `id=eq.${id}` }, (payload) => {
        const remote = (payload.new as { dados?: Record<string, any> } | null)?.dados;
        if (!remote || typeof remote !== "object") return;
        setFicha((current: any) => {
          if (!current) return current;
          const cur = current.dados ?? {};
          const next: Record<string, any> = { ...cur };
          if (remote.status && JSON.stringify(remote.status) !== JSON.stringify(cur.status)) next.status = remote.status;
          if (remote.combat_state !== undefined) next.combat_state = remote.combat_state;
          if (Array.isArray(remote.combat_log)) next.combat_log = remote.combat_log;
          if (remote.op2 && cur.op2) {
            const r = remote.op2 as Record<string, any>;
            next.op2 = { ...cur.op2, ...(r.pv ? { pv: r.pv } : {}), ...(r.pd ? { pd: r.pd } : {}) };
          }
          if (JSON.stringify(next) === JSON.stringify(cur)) return current;
          // a mudanca veio da mesa, nao do jogador: sem isto o salvamento automatico
          // tomava a vida recebida por uma edicao e gravava por cima do dano seguinte
          if (JSON.stringify(vitalsOf(cur)) === savedVitalsRef.current) savedVitalsRef.current = JSON.stringify(vitalsOf(next));
          return { ...current, dados: next };
        });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [id]);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && (modalOpenRef.current || selectionMenuRef.current)) {
        // fecha so o modal aberto; a gaveta da mesa fica
        event.preventDefault();
        setModalOpen(null);
        setSelectionMenu(null);
      }
    };

    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, []);

  const preset = useMemo(() => getPreset(ficha?.sistema_preset), [ficha?.sistema_preset]);
  const isOp2 = ficha?.sistema_preset === OP2_PRESET_KEY;
  const isOrdem1 = ficha?.sistema_preset === "ordem_paranormal";
  const op2Data = useMemo(() => normalizeOp2(ficha?.dados?.op2), [ficha?.dados?.op2]);
  const setOp2 = useCallback((next: Op2Data) => {
    setFicha((current: any) => ({
      ...current,
      dados: {
        ...current.dados,
        op2: next,
        // as armas do Ordem 2 tambem aparecem nos botoes de arma do ataque na mesa
        armas: next.armas.map((arma) => ({ id: arma.id, nome: arma.nome, dano: arma.dano, habilidade: arma.pericia, alcance: arma.alcance, critico: "20/x2" })),
        // a mesa le status.vida/sanidade: PV e PD do Ordem 2
        status: { ...(current.dados?.status ?? {}), vida: { ...next.pv }, sanidade: { ...next.pd } },
      },
    }));
  }, []);
  const progressLabel = preset.progressLabel ?? "Nivel";
  const progressMin = preset.progressMin ?? 1;
  const progressMax = preset.progressMax ?? 20;
  const progressStep = preset.progressStep ?? 1;
  const resourceLabels = preset.resourceLabels ?? {
    vida: "Vida",
    pe: "PE",
    sanidade: "Sanidade",
  };
  const attributeLayout = preset.attributeLayout ?? DEFAULT_ATTRIBUTE_LAYOUT;
  const hasStatusRolls = (preset.statusRolls ?? []).length > 0;

  const selectedRace = useMemo(() => getChoiceByName(preset.racas, ficha?.dados?.raca), [ficha?.dados?.raca, preset.racas]);
  const selectedOrigin = useMemo(() => getChoiceByName(preset.origens, ficha?.dados?.origem), [ficha?.dados?.origem, preset.origens]);
  const selectedClass = useMemo(() => getChoiceByName(preset.classes, ficha?.dados?.classe), [ficha?.dados?.classe, preset.classes]);
  const availablePaths = useMemo(() => getPathOptions(selectedClass), [selectedClass]);
  const selectedPath = useMemo(() => getChoiceByName(availablePaths, ficha?.dados?.trilha), [availablePaths, ficha?.dados?.trilha]);

  const baseAttributes = ficha?.dados?.atributos ?? DEFAULT_ATTRS;
  const racialBonuses = selectedRace?.atributos ?? {};
  const effectiveAttributes: AttributeMap = useMemo(() => ({
    forca: (baseAttributes.forca ?? 0) + (racialBonuses.forca ?? 0),
    agilidade: (baseAttributes.agilidade ?? 0) + (racialBonuses.agilidade ?? 0),
    destreza: (baseAttributes.destreza ?? 0) + (racialBonuses.destreza ?? 0),
    vigor: (baseAttributes.vigor ?? 0) + (racialBonuses.vigor ?? 0),
    intelecto: (baseAttributes.intelecto ?? 0) + (racialBonuses.intelecto ?? 0),
    presenca: (baseAttributes.presenca ?? 0) + (racialBonuses.presenca ?? 0),
    sabedoria: (baseAttributes.sabedoria ?? 0) + (racialBonuses.sabedoria ?? 0),
    carisma: (baseAttributes.carisma ?? 0) + (racialBonuses.carisma ?? 0),
  }), [baseAttributes, racialBonuses]);

  const autoSkillMap = useMemo(
    () => buildAutoSkillMap(preset, selectedRace, selectedOrigin, selectedClass, selectedPath),
    [preset, selectedRace, selectedOrigin, selectedClass, selectedPath],
  );
  const automaticAbilities = useMemo(
    () => buildDerivedAbilities(preset, selectedRace, selectedOrigin, selectedClass, selectedPath),
    [preset, selectedRace, selectedOrigin, selectedClass, selectedPath],
  );

  const habilidadeCatalogo = useMemo(() => {
    const allItems = (preset.categorias_hab ?? []).flatMap((category) => {
      const source = preset[category.id];
      return Array.isArray(source)
        ? source.map((item: any) => ({
            ...item,
            categoriaId: category.id,
            categoriaNome: category.nome,
          }))
        : [];
    });

    return allItems;
  }, [preset]);

  const availableCompendiumFilters = useMemo(() => {
    const values = new Set<string>(["all"]);
    habilidadeCatalogo.forEach((item: any) => {
      if (item.subcat) {
        values.add(item.subcat);
      }
      if (item.categoriaNome) {
        values.add(item.categoriaNome);
      }
    });
    return Array.from(values);
  }, [habilidadeCatalogo]);

  const modalItems = useMemo(() => {
    const source = modalOpen === "armas" ? preset.armas ?? [] : habilidadeCatalogo;
    const query = searchTerm.trim().toLowerCase();
    return source.filter((item: any) => {
      if (modalOpen === "habilidades" && compendiumFilter !== "all") {
        const subcat = item.subcat ?? item.categoriaNome ?? "";
        if (subcat !== compendiumFilter) {
          return false;
        }
      }

      if (!query) {
        return true;
      }

      return [item.nome, item.desc, item.tipo, item.subcat, item.categoriaNome]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    });
  }, [compendiumFilter, habilidadeCatalogo, modalOpen, preset.armas, searchTerm]);

  const selectionMenuConfig = useMemo(() => {
    switch (selectionMenu) {
      case "sistema":
        return {
          title: "Sistemas",
          description: "Troque o sistema num menu próprio para manter a ficha limpa e entender o que muda antes de aplicar.",
          items: Object.entries(PRESETS).filter(([, value]) => !value.hidden).map(([key, value]) => ({
            nome: value.nome,
            grupo: key,
            desc: value.attributeAssignmentText ?? value.loreNotes?.[0]?.texto ?? "Sistema completo com atributos, perícias e progressão próprios.",
          })),
          selectedName: preset.nome,
          selectedCustom: "",
          onApply: (item: ChoiceOption) => {
            const presetKey = Object.entries(PRESETS).find(([, value]) => value.nome === item.nome)?.[0];
            if (presetKey) {
              handleSystemChange(presetKey);
            }
          },
        };
      case "raca":
        return {
          title: "Racas",
          description: "Selecione a raca em um menu dedicado e veja os detalhes antes de aplicar.",
          items: preset.racas,
          selectedName: ficha?.dados?.raca,
          selectedCustom: ficha?.dados?.raca_custom,
          onApply: (item: ChoiceOption) =>
            setFicha((current: any) => ({ ...current, dados: { ...current.dados, raca: item.nome, raca_custom: item.custom ? current.dados.raca_custom : "" } })),
        };
      case "origem":
        return {
          title: "Origens",
          description: "Cada origem abre num menu próprio com descrição, poder e perícias.",
          items: preset.origens,
          selectedName: ficha?.dados?.origem,
          selectedCustom: ficha?.dados?.origem_custom,
          onApply: (item: ChoiceOption) =>
            setFicha((current: any) => ({ ...current, dados: { ...current.dados, origem: item.nome, origem_custom: item.custom ? current.dados.origem_custom : "" } })),
        };
      case "classe":
        return {
          title: "Classes",
          description: "Escolha a classe por menu dedicado para manter a ficha limpa.",
          items: preset.classes,
          selectedName: ficha?.dados?.classe,
          selectedCustom: ficha?.dados?.classe_custom,
          onApply: (item: ChoiceOption) =>
            setFicha((current: any) => ({ ...current, dados: { ...current.dados, classe: item.nome, classe_custom: item.custom ? current.dados.classe_custom : "" } })),
        };
      case "trilha":
        return {
          title: getPathMenuTitle(ficha?.sistema_preset),
          description: "Abra apenas quando quiser escolher o estilo, trilha ou caminho ligado a classe atual.",
          items: availablePaths,
          selectedName: ficha?.dados?.trilha,
          selectedCustom: ficha?.dados?.trilha_custom,
          onApply: (item: ChoiceOption) =>
            setFicha((current: any) => ({ ...current, dados: { ...current.dados, trilha: item.nome, trilha_custom: item.custom ? current.dados.trilha_custom : "" } })),
        };
      default:
        return null;
    }
  }, [availablePaths, ficha?.dados?.classe, ficha?.dados?.classe_custom, ficha?.dados?.origem, ficha?.dados?.origem_custom, ficha?.dados?.raca, ficha?.dados?.raca_custom, ficha?.dados?.trilha, ficha?.dados?.trilha_custom, ficha?.sistema_preset, preset.attributeAssignmentText, preset.loreNotes, preset.nome, preset.classes, preset.origens, preset.racas, selectionMenu]);

  const setFichaValue = (path: string, value: any) => {
    setFicha((current: any) => {
      if (!current) {
        return current;
      }

      const next = { ...current, dados: { ...current.dados } };
      const keys = path.split(".");
      let target = next.dados;

      for (let index = 0; index < keys.length - 1; index += 1) {
        const key = keys[index];
        target[key] = { ...(target[key] ?? {}) };
        target = target[key];
      }

      target[keys[keys.length - 1]] = value;
      return next;
    });
  };

  const updateItem = (collection: "habilidades" | "armas", itemId: number, patch: Record<string, any>) => {
    setFicha((current: any) => ({
      ...current,
      dados: {
        ...current.dados,
        [collection]: current.dados[collection].map((item: any) => (item.id === itemId ? { ...item, ...patch } : item)),
      },
    }));
  };

  const removeItem = (collection: "habilidades" | "armas", itemId: number) => {
    setFicha((current: any) => ({
      ...current,
      dados: {
        ...current.dados,
        [collection]: current.dados[collection].filter((item: any) => item.id !== itemId),
      },
    }));
  };

  const createManualAbility = () => {
    setFicha((current: any) => ({
      ...current,
      dados: {
        ...current.dados,
        habilidades: [
          ...current.dados.habilidades,
          {
            id: uid(),
            nome: "Nova habilidade",
            dado: "",
            desc: "",
            subcat: "Manual",
            fonte: "Personalizada",
          },
        ],
      },
    }));
  };

  const createCustomWeapon = () => {
    setFicha((current: any) => ({
      ...current,
      dados: {
        ...current.dados,
        armas: [
          ...current.dados.armas,
          {
            id: uid(),
            nome: "Arma personalizada",
            tipo: "Custom",
            habilidade: "forca",
            dano: "1d6",
            critico: "20",
            alcance: "Adjacente",
            categoria: 0,
            desc: "",
            melhorias: "",
            maldicoes: "",
            notas: "",
          },
        ],
      },
    }));
  };

  const handleSystemChange = (nextPresetId: string) => {
    const nextPreset = getPreset(nextPresetId);
    const nextRace = nextPreset.racas?.[0]?.nome ?? "";
    const nextOrigin = nextPreset.origens?.[0]?.nome ?? "";
    const nextClass = nextPreset.classes?.[0]?.nome ?? "";
    const nextPath = nextPreset.classes?.[0]?.caminhos?.[0]?.nome ?? "";

    setFicha((current: any) => {
      const goingOp2 = nextPresetId === OP2_PRESET_KEY;
      const leavingOp2 = current?.sistema_preset === OP2_PRESET_KEY && !goingOp2;
      const op2 = normalizeOp2(current?.dados?.op2);
      // o status do Ordem 1 fica guardado enquanto a ficha usa o Ordem 2
      const status = goingOp2
        ? { ...(current?.dados?.status ?? {}), vida: { ...op2.pv }, sanidade: { ...op2.pd } }
        : leavingOp2 && current?.dados?.status_op1
          ? current.dados.status_op1
          : current?.dados?.status;
      const status_op1 = goingOp2 && current?.sistema_preset !== OP2_PRESET_KEY ? current?.dados?.status : current?.dados?.status_op1;
      return normalizeFicha({
        ...current,
        sistema_preset: nextPresetId,
        dados: {
          ...current.dados,
          op2: goingOp2 ? op2 : current?.dados?.op2,
          status,
          status_op1,
          raca: nextRace,
          raca_custom: "",
          origem: nextOrigin,
          origem_custom: "",
          classe: nextClass,
          classe_custom: "",
          trilha: nextPath,
          trilha_custom: "",
          progressao: nextPreset.progressMin ?? 1,
          nex: nextPreset.progressMin ?? 1,
          deslocamento: nextPreset.racas?.[0]?.deslocamento ?? current?.dados?.deslocamento ?? "9m",
        },
      });
    });
    setCompendiumFilter("all");
  };

  const addCompendiumItem = (item: any) => {
    if (modalOpen === "armas") {
      const novaArma = {
        id: uid(),
        nome: item.nome,
        tipo: item.tipo ?? "Equipamento",
        habilidade: item.habilidade ?? "forca",
        dano: item.dano ?? "1d6",
        critico: item.critico ?? "20",
        alcance: item.alcance ?? "Adjacente",
        categoria: item.categoria ?? 0,
        desc: item.desc ?? "",
        melhorias: "",
        maldicoes: "",
        notas: "",
      };

      setFicha((current: any) => ({
        ...current,
        dados: {
          ...current.dados,
          armas: [...current.dados.armas, novaArma],
        },
      }));
    } else {
      const novaHabilidade = {
        id: uid(),
        nome: item.nome,
        dado: item.dado ?? "",
        desc: item.desc ?? "",
        subcat: item.subcat ?? item.categoriaNome ?? "",
        fonte: item.fonte ?? preset.nome,
      };

      setFicha((current: any) => ({
        ...current,
        dados: {
          ...current.dados,
          habilidades: [...current.dados.habilidades, novaHabilidade],
        },
      }));
    }

    setModalOpen(null);
    setSearchTerm("");
    setCompendiumFilter("all");
  };

  useEffect(() => {
    if (!ficha) {
      return;
    }

    const defaultPath = selectedClass?.caminhos?.[0]?.nome ?? "";
    const hasCurrentPath = ficha.dados.trilha && availablePaths.some((option) => option.nome === ficha.dados.trilha);
    if (availablePaths.length > 0 && !hasCurrentPath) {
      setFicha((current: any) => ({
        ...current,
        dados: {
          ...current.dados,
          trilha: defaultPath,
          trilha_custom: "",
        },
      }));
    }
    if (availablePaths.length === 0 && ficha.dados.trilha) {
      setFicha((current: any) => ({
        ...current,
        dados: {
          ...current.dados,
          trilha: "",
          trilha_custom: "",
        },
      }));
    }
  }, [availablePaths, ficha, selectedClass]);

  useEffect(() => {
    if (!ficha) {
      return;
    }

    const progressValue = clamp(Number(ficha.dados.progressao ?? progressMin), progressMin, progressMax);
    const levelUnits = Math.max(1, Math.floor(progressValue / progressStep));
    const classConfig = selectedClass;
    const defenseExtra = Number(ficha.dados.defesa?.outros ?? 0);

    const rollMap = ficha.dados.rolagens_status ?? {};
    const nextVidaMax = hasStatusRolls
      ? Math.max(
          1,
          Number(preset.statusRolls?.find((entry) => entry.key === "vida")?.base ?? 0) +
            Number(rollMap.vida ?? 0) +
            Number(effectiveAttributes[preset.statusRolls?.find((entry) => entry.key === "vida")?.atributo ?? "vigor"] ?? 0),
        )
      : Math.max(
          1,
          Number(classConfig?.vidaBase ?? 10) +
            Math.max(0, levelUnits - 1) * Number(classConfig?.vidaPorNivel ?? 0) +
            effectiveAttributes.vigor * 2,
        );
    const nextPeMax = hasStatusRolls
      ? Math.max(
          0,
          Number(preset.statusRolls?.find((entry) => entry.key === "pe")?.base ?? 0) +
            Number(rollMap.pe ?? 0) +
            Number(effectiveAttributes[preset.statusRolls?.find((entry) => entry.key === "pe")?.atributo ?? "forca"] ?? 0),
        )
      : Math.max(
          0,
          Number(classConfig?.peBase ?? 0) +
            Math.max(0, levelUnits - 1) * Number(classConfig?.pePorNivel ?? 0) +
            effectiveAttributes.presenca,
        );
    const nextSanidadeMax = hasStatusRolls
      ? Math.max(
          0,
          Number(preset.statusRolls?.find((entry) => entry.key === "sanidade")?.base ?? 0) +
            Number(rollMap.sanidade ?? 0) +
            Number(effectiveAttributes[preset.statusRolls?.find((entry) => entry.key === "sanidade")?.atributo ?? "sabedoria"] ?? 0),
        )
      : Math.max(
          0,
          Number(classConfig?.sanidadeBase ?? 10) +
            Math.max(0, levelUnits - 1) * Number(classConfig?.sanidadePorNivel ?? 0) +
            effectiveAttributes.presenca,
        );

    const defesaBase = ficha.sistema_preset === "memorias_postumas" ? effectiveAttributes.destreza : effectiveAttributes.agilidade;
    const nextDefesaPassiva = 10 + defesaBase + Number(classConfig?.defesaBonus ?? 0) + defenseExtra;
    const nextBloqueio = Math.max(0, effectiveAttributes.vigor + Math.floor(Number(classConfig?.defesaBonus ?? 0) / 2));
    const nextEsquiva = Math.max(0, defesaBase + Number(classConfig?.defesaBonus ?? 0));
    const nextDeslocamento = selectedRace?.deslocamento || ficha.dados.deslocamento || "9m";

    setFicha((current: any) => {
      const currentDados = current.dados;
      const currentVida = currentDados.status.vida;
      const currentPe = currentDados.status.pe;
      const currentSanidade = currentDados.status.sanidade;
      const same =
        currentDados.progressao === progressValue &&
        currentDados.nex === progressValue &&
        currentVida.max === nextVidaMax &&
        currentPe.max === nextPeMax &&
        currentSanidade.max === nextSanidadeMax &&
        currentDados.defesa.passiva === nextDefesaPassiva &&
        currentDados.defesa.bloqueio === nextBloqueio &&
        currentDados.defesa.esquiva === nextEsquiva &&
        currentDados.deslocamento === nextDeslocamento;

      if (same) {
        return current;
      }

      return {
        ...current,
        dados: {
          ...currentDados,
          progressao: progressValue,
          nex: progressValue,
          deslocamento: nextDeslocamento,
          status: {
            ...currentDados.status,
            vida: {
              atual: clamp(currentVida.atual, 0, nextVidaMax),
              max: nextVidaMax,
            },
            pe: {
              atual: clamp(currentPe.atual, 0, nextPeMax),
              max: nextPeMax,
            },
            sanidade: {
              atual: clamp(currentSanidade.atual, 0, nextSanidadeMax),
              max: nextSanidadeMax,
            },
          },
          defesa: {
            ...currentDados.defesa,
            passiva: nextDefesaPassiva,
            bloqueio: nextBloqueio,
            esquiva: nextEsquiva,
          },
        },
      };
    });
  }, [effectiveAttributes, ficha, hasStatusRolls, preset.statusRolls, progressMax, progressMin, progressStep, selectedClass, selectedRace]);

  const salvarFicha = async () => {
    if (!id || !ficha) {
      return;
    }

    setSaving(true);
    try {
      const payload = {
        nome_personagem: ficha.nome_personagem,
        avatar_url: ficha.dados.avatar_url || null,
        sistema_preset: ficha.sistema_preset,
        dados: ficha.dados,
      };

      const { error } = await supabase.from("fichas").update(payload).eq("id", id);
      if (error) {
        throw error;
      }
      alert("Ficha sincronizada com a mesa.");
    } catch (error: any) {
      alert(`Falha ao salvar: ${error.message}`);
    } finally {
      setSaving(false);
    }
  };

  // salva sozinho: Ordem 2 sempre (PV/PD/Impeto mudam toda hora) e qualquer
  // ficha aberta na gaveta da mesa (la nao ha botao Sincronizar)
  const op2SavedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!id || !ficha || (ficha.sistema_preset !== OP2_PRESET_KEY && !embedded)) return;
    const signature = JSON.stringify([ficha.nome_personagem, ficha.dados]);
    if (op2SavedRef.current === null) {
      op2SavedRef.current = signature; // primeira carga nao salva
      savedVitalsRef.current = JSON.stringify(vitalsOf(ficha.dados));
      return;
    }
    if (signature === op2SavedRef.current) return;
    const timer = window.setTimeout(async () => {
      let dados = ficha.dados;
      const campos = { nome_personagem: ficha.nome_personagem, sistema_preset: ficha.sistema_preset };
      let falha = "";
      const antes = JSON.stringify(vitalsOf(dados));
      if (antes === savedVitalsRef.current) {
        for (let tentativa = 0; ; tentativa += 1) {
          const { data: atual } = await supabase.from("fichas").select("dados").eq("id", id).maybeSingle();
          const serverDados = (atual as { dados?: Record<string, any> } | null)?.dados;
          if (serverDados) dados = withVitals(ficha.dados, vitalsOf(serverDados));
          const salvo = await salvarSeIgual(id, serverDados ?? {}, { ...campos, dados });
          if (salvo === "ok") break;
          if (salvo === "mudou" && tentativa < 5) continue;
          falha = typeof salvo === "string" ? salvo : salvo.erro;
          break;
        }
      } else {
        // o jogador mexeu na vida aqui na ficha: vale o que ele escreveu
        const { error } = await supabase.from("fichas").update({ ...campos, dados }).eq("id", id);
        falha = error?.message ?? "";
      }
      if (falha) {
        console.warn("[ficha] autosave falhou:", falha);
        return;
      }
      op2SavedRef.current = JSON.stringify([ficha.nome_personagem, dados]);
      assumirGravado(antes, dados);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [embedded, ficha, id]);

  const deletarFicha = async () => {
    if (!id) {
      return;
    }

    const confirmDelete = window.confirm("Deseja excluir esta ficha permanentemente?");
    if (!confirmDelete) {
      return;
    }

    try {
      const { error } = await supabase.from("fichas").delete().eq("id", id);
      if (error) {
        throw error;
      }
      router.push("/fichas");
    } catch (error: any) {
      alert(`Falha ao excluir: ${error.message}`);
    }
  };

  // rolagem de teste (1d20 + bonus) com eco direto no chat da mesa vinculada
  const publishToMesa = async (content: string) => {
    const salaId = mesaQueryId || ficha?.sala_id || null;
    if (!salaId) return;
    try {
      const { data } = await supabase.auth.getUser();
      const payload: Record<string, unknown> = { content, sala_id: salaId, type: "roll", author_name: ficha?.nome_personagem || "Aventureiro" };
      if (data?.user?.id) payload.user_id = data.user.id;
      const { error } = await supabase.from("messages").insert([payload]);
      if (error) await supabase.from("messages").insert([{ content, sala_id: salaId }]);
    } catch (error) {
      console.warn("[ficha] mensagem nao publicada na mesa:", error);
    }
  };

  // usar habilidade/ritual: gasta o PE do custo ("1 PE", "2 PE"), rola o primeiro
  // dado da descricao (ex.: 2d8+2), salva a ficha e avisa no chat da mesa
  const [usoMsg, setUsoMsg] = useState<{ id: number; text: string; erro?: boolean } | null>(null);
  const [spellFx, setSpellFx] = useState<SpellCast | null>(null);
  // aviso curto no rodape da ficha (ex.: faltou PD), some sozinho
  const [avisoFicha, setAvisoFicha] = useState("");
  const [avisoCura, setAvisoCura] = useState("");
  useEffect(() => {
    if (!avisoCura) return;
    const t = window.setTimeout(() => setAvisoCura(""), 3600);
    return () => window.clearTimeout(t);
  }, [avisoCura]);
  useEffect(() => {
    if (!avisoFicha) return;
    const t = window.setTimeout(() => setAvisoFicha(""), 3200);
    return () => window.clearTimeout(t);
  }, [avisoFicha]);
  const usarHabilidade = async (habilidade: { id: number; nome?: string; dado?: string; desc?: string; subcat?: string }) => {
    if (!ficha || !id) return;
    const custoMatch = String(habilidade.dado ?? "").match(/(\d+)\s*PE/i);
    const custo = custoMatch ? Number(custoMatch[1]) : 0;
    const heal = healOfAbility(habilidade.nome ?? "", habilidade.desc ?? "");
    if (heal) return usarMagiaDeCura(habilidade.nome || "Habilidade", `${habilidade.subcat ?? ""} ${habilidade.desc ?? ""}`, custo, heal);
    const pe = ficha.dados?.status?.pe ?? { atual: 0, max: 0 };
    if (custo > 0 && Number(pe.atual) < custo) {
      setUsoMsg({ id: habilidade.id, text: `Faltam PE: precisa de ${custo}, tem ${pe.atual}.`, erro: true });
      return;
    }
    const formula = String(habilidade.desc ?? "").match(/\d+d\d+(?:\s*[+-]\s*\d+)?/i)?.[0]?.replace(/\s+/g, "");
    const roll = formula ? rollFormula(formula) : null;
    const nextPe = { ...pe, atual: Math.max(0, Number(pe.atual) - custo) };
    const nextDados = custo > 0 ? { ...ficha.dados, status: { ...ficha.dados.status, pe: nextPe } } : ficha.dados;
    if (custo > 0) {
      setFicha((current: any) => (current ? { ...current, dados: nextDados } : current));
      const { error } = await supabase.from("fichas").update({ dados: nextDados }).eq("id", id);
      if (error) {
        setUsoMsg({ id: habilidade.id, text: `Não salvou o PE: ${error.message}`, erro: true });
        return;
      }
    }
    const nome = habilidade.nome || "Habilidade";
    const partes = [custo > 0 ? `${custo} PE (PE ${nextPe.atual}/${pe.max})` : "", roll ? `${formula} = ${roll.total}` : ""].filter(Boolean).join(" · ");
    setUsoMsg({ id: habilidade.id, text: partes ? `Usou: ${partes}` : "Usou." });
    void publishToMesa(`${ficha.nome_personagem || "Agente"} usou ${nome}${partes ? `: ${partes}` : ""}.`);
    // circulo ritual na cor do elemento; dentro da mesa, ela mostra para todos
    const spell: SpellCast = {
      id: `sp-${Date.now()}`,
      element: detectElement(`${nome} ${habilidade.subcat ?? ""} ${habilidade.desc ?? ""}`),
      name: nome,
      caster: ficha.nome_personagem || "",
    };
    if (embedded) window.parent.postMessage({ type: "aq:spell", spell }, window.location.origin);
    else setSpellFx(spell);
  };

  // na mesa, a janela de fora pergunta quem recebe a cura; fora dela, e quem esta com a ficha
  type AlvoCura = { self: true } | { tokenId: string; nome: string };
  const alvoPendenteRef = useRef<{ reqId: string; resolve: (alvo: AlvoCura | null) => void } | null>(null);
  useEffect(() => {
    if (!embedded) return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== window.parent) return;
      const data = event.data as { type?: string; reqId?: string; target?: AlvoCura | null; text?: string; erro?: boolean } | null;
      if (data?.type === "aq:heal-target-reply" && alvoPendenteRef.current?.reqId === data.reqId) {
        alvoPendenteRef.current?.resolve(data.target ?? null);
        alvoPendenteRef.current = null;
      } else if (data?.type === "aq:heal-result" && typeof data.text === "string") {
        if (data.erro) setAvisoFicha(data.text);
        else setAvisoCura(data.text);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [embedded]);
  const escolherAlvo = (nome: string, recurso: string, texto: string) =>
    new Promise<AlvoCura | null>((resolve) => {
      if (!embedded) return resolve({ self: true });
      const reqId = `h-${Date.now()}`;
      alvoPendenteRef.current = { reqId, resolve };
      window.parent.postMessage({ type: "aq:heal-target", reqId, nome, recurso, texto }, window.location.origin);
    });

  // cura de item ou de magia: escolhe o alvo, cobra o custo, rola, salva e avisa a mesa
  const curandoRef = useRef(false);
  const usarCura = async (cura: {
    nome: string;
    formula: string | null;
    recurso: "vida" | "sanidade" | "pe";
    /** devolve o que falta para poder usar, ou null */
    falta: (dados: Record<string, any>) => string | null;
    gastar: (dados: Record<string, any>) => Record<string, any>;
    custoTexto: string;
    /** descricao, de onde sai o alcance */
    texto: string;
    magia?: string;
  }) => {
    if (!ficha || !id || curandoRef.current) return;
    const { nome, formula, recurso } = cura;
    const sistema = ficha.sistema_preset;
    if (!formula) {
      setAvisoFicha(`Escreva quanto ${nome} cura, por exemplo: cura 1d8+3 PV.`);
      return;
    }
    curandoRef.current = true;
    try {
      const alvo = await escolherAlvo(nome, recurso, cura.texto);
      if (!alvo) return;
      // a vida pode ter mudado na mesa agora ha pouco: parte da do banco, se ninguem mexeu nela aqui
      const roll = rollFormula(formula);
      const label = resourceName(recurso, sistema);
      const emSi = "self" in alvo;
      let next: Record<string, any> = {};
      let resumo = "";
      let ganho = 0;
      let levantou = false;
      let antes = "";
      for (let tentativa = 0; ; tentativa += 1) {
      const { data: atual, error: readError } = await supabase.from("fichas").select("dados").eq("id", id).maybeSingle();
      const server = (atual as { dados?: Record<string, any> } | null)?.dados;
      if (!server) {
        setAvisoFicha(`Não deu para usar ${nome}: ${readError?.message ?? "ficha não encontrada"}.`);
        return;
      }
      let base = fichaRef.current.dados;
      antes = JSON.stringify(vitalsOf(base));
      if (antes === savedVitalsRef.current) base = withVitals(base, vitalsOf(server));
      const falta = cura.falta(base);
      if (falta) {
        setAvisoFicha(falta);
        return;
      }
      if (emSi) {
        const antes = getCombatResource(base, recurso, sistema);
        if (antes.max <= 0 || antes.atual >= antes.max) {
          setAvisoFicha(antes.max <= 0 ? `Esta ficha não tem ${label} para curar.` : `${label} já está no máximo. Nada foi gasto.`);
          return;
        }
      }
      next = cura.gastar(base);
      if (emSi) {
        const { nextDados, entry, resource } = applyCombatResourceChange(next, { target: recurso, operation: "heal", amount: roll.total, sistema });
        next = entry.before === 0 && entry.after > 0 ? resetDeathTests(nextDados, recurso, sistema) : nextDados;
        ganho = entry.after - entry.before;
        levantou = recurso === "vida" && entry.before === 0 && entry.after > 0;
        resumo = `${label} ${entry.before} → ${entry.after}/${resource.max}`;
      }
      const salvo = await salvarSeIgual(id, server, { nome_personagem: ficha.nome_personagem, sistema_preset: sistema, dados: next });
      if (salvo === "ok") break;
      if (salvo === "mudou" && tentativa < 5) continue;
      setAvisoFicha(`Não deu para usar ${nome}: ${salvo === "negado" ? "sem permissão para salvar esta ficha" : salvo === "mudou" ? "a ficha está sendo mudada por outra pessoa, tente de novo" : salvo.erro}.`);
      return;
      }
      op2SavedRef.current = JSON.stringify([ficha.nome_personagem, next]);
      setAvisoFicha("");
      assumirGravado(antes, next, cura.gastar);
      setAvisoCura(emSi ? `${nome}: +${ganho} (${resumo})` : `${nome}: ${formula} = ${roll.total}`);
      const quem = ficha.nome_personagem || "Agente";
      void publishToMesa(`${quem} usou ${nome}${emSi ? "" : ` em ${alvo.nome}`}: cura ${formula} = ${roll.total}.${resumo ? ` ${resumo}.` : ""} ${cura.custoTexto}`.trim());
      if (cura.magia !== undefined) {
        const spell: SpellCast = { id: `sp-${Date.now()}`, element: detectElement(`${nome} ${cura.magia}`), name: nome, caster: quem };
        if (embedded) window.parent.postMessage({ type: "aq:spell", spell }, window.location.origin);
        else setSpellFx(spell);
      }
      if (embedded) {
        window.parent.postMessage(
          emSi ? { type: "aq:heal", amount: ganho, revived: levantou } : { type: "aq:heal-apply", tokenId: alvo.tokenId, amount: roll.total, recurso, nome },
          window.location.origin,
        );
      }
    } finally {
      curandoRef.current = false;
    }
  };

  const usarItem = (item: CarriedItem) => {
    const heal = healOf(item);
    if (!heal) return;
    const op2 = ficha?.sistema_preset === OP2_PRESET_KEY;
    const nome = item.nome || "item";
    const lista = (dados: Record<string, any>) => normalizeItems(op2 ? dados.op2?.itens : dados.itens);
    void usarCura({
      nome,
      ...heal,
      falta: (dados) => ((lista(dados).find((x) => x.id === item.id)?.qtd ?? 0) < 1 ? `${nome} acabou.` : null),
      gastar: (dados) => {
        const itens = lista(dados).map((x) => (x.id === item.id ? { ...x, qtd: Math.max(0, x.qtd - 1) } : x));
        return op2 ? { ...dados, op2: { ...dados.op2, itens } } : { ...dados, itens };
      },
      texto: item.desc,
      custoTexto: `Restam ${Math.max(0, item.qtd - 1)}.`,
    });
  };

  // magia ou habilidade de cura: PE no Ordem 1 e no D&D, PD no Ordem 2
  const usarMagiaDeCura = (nome: string, desc: string, custo: number, heal: NonNullable<ReturnType<typeof healOfAbility>>) => {
    const op2 = ficha?.sistema_preset === OP2_PRESET_KEY;
    const recursoCusto = op2 ? ("sanidade" as const) : ("pe" as const);
    const sigla = op2 ? "PD" : "PE";
    const tem = (dados: Record<string, any>) => getCombatResource(dados, recursoCusto, ficha?.sistema_preset);
    void usarCura({
      nome,
      formula: heal.formula,
      recurso: heal.recurso,
      falta: (dados) => (custo > 0 && tem(dados).atual < custo ? `Faltam ${sigla} para ${nome}: precisa de ${custo}, tem ${tem(dados).atual}.` : null),
      gastar: (dados) => {
        if (custo <= 0) return dados;
        const novo = { ...tem(dados), atual: Math.max(0, tem(dados).atual - custo) };
        return { ...dados, status: { ...dados.status, [recursoCusto]: novo }, ...(op2 ? { op2: { ...dados.op2, pd: novo } } : {}) };
      },
      custoTexto: custo > 0 ? `Custou ${custo} ${sigla}.` : "",
      magia: desc,
      texto: desc,
    });
  };

  // Ordem 1: rola d20 igual ao atributo e fica com o maior (atributo 0: 2d20, pior); soma treino/outros
  const rolarOrdem1 = (label: string, attrValue: number, bonus: number) => {
    const n = Math.max(0, Math.min(10, Math.floor(attrValue)));
    const count = n === 0 ? 2 : n;
    const rolls = Array.from({ length: count }, () => Math.floor(Math.random() * 20) + 1);
    const pick = n === 0 ? "min" : "max";
    const chosen = pick === "max" ? Math.max(...rolls) : Math.min(...rolls);
    const total = chosen + bonus;
    const bonusLabel = bonus ? (bonus > 0 ? `+${bonus}` : `${bonus}`) : "";
    if (diceFxTimerRef.current) window.clearTimeout(diceFxTimerRef.current);
    const fx: DiceRollEvent = {
      id: `op1-${Date.now()}`,
      author: ficha?.nome_personagem || "Agente",
      formula: `${label} · ${count}d20${n === 0 ? " (pior)" : ""}${bonusLabel}`,
      total,
      natural: chosen,
      dice: rolls.map((value) => ({ sides: 20, value })),
      pick,
    };
    if (!sendDice(fx)) {
      setDiceFx(fx);
      diceFxTimerRef.current = window.setTimeout(() => setDiceFx(null), 3600);
    }
    void publishToMesa(`Rolou ${label} (${count}d20${n === 0 ? " pior" : ""}${bonusLabel}): ${total} [${rolls.join(", ")}]`);
  };

  const rolarPericia = (label: string, attrValue: number, bonus: number) => {
    if (isOrdem1) rolarOrdem1(label, attrValue, bonus);
    else void rolarTeste(label, bonus);
  };

  const rolarTeste = async (label: string, bonus: number) => {
    const die = Math.floor(Math.random() * 20) + 1;
    const total = die + bonus;
    setRollToast({ label, die, total, bonus });
    if (rollToastTimerRef.current) window.clearTimeout(rollToastTimerRef.current);
    rollToastTimerRef.current = window.setTimeout(() => setRollToast(null), 3400);

    const salaId = mesaQueryId || ficha?.sala_id || null;
    if (!salaId) return;

    const bonusLabel = bonus >= 0 ? `+${bonus}` : `${bonus}`;
    const content = `Rolou ${label} (1d20${bonusLabel}): ${total} (d20: ${die})`;
    try {
      const { data } = await supabase.auth.getUser();
      const payload: Record<string, unknown> = {
        content,
        sala_id: salaId,
        type: "roll",
        author_name: ficha?.nome_personagem || "Aventureiro",
      };
      if (data?.user?.id) payload.user_id = data.user.id;
      const { error } = await supabase.from("messages").insert([payload]);
      if (error) await supabase.from("messages").insert([{ content, sala_id: salaId }]);
    } catch (error) {
      console.warn("[ficha] rolagem nao publicada na mesa:", error);
    }
  };

  const rolarStatusBase = (key: "vida" | "sanidade" | "pe") => {
    const rollConfig = (preset.statusRolls ?? []).find((entry) => entry.key === key);
    if (!rollConfig) {
      return;
    }

    const result = rollDiceExpression(rollConfig.formula);
    setFichaValue(`rolagens_status.${key}`, result.total);
  };

  // Retrato (Ordem 1) ou arte do poster (Ordem 2). Salva no banco na hora,
  // sem depender do botao Sincronizar.
  const handleAvatarUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    input.value = "";
    if (!file || !id || !ficha) {
      return;
    }
    if (!file.type.startsWith("image/")) {
      alert("Escolha um arquivo de imagem (PNG, JPG ou WEBP).");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      alert("Imagem muito grande. O limite é 8 MB.");
      return;
    }

    setUploading(true);
    try {
      const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
      const path = `retratos/${id}-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from("avatares").upload(path, file, { upsert: true, contentType: file.type });
      if (error) {
        throw error;
      }

      const { data } = supabase.storage.from("avatares").getPublicUrl(path);
      const publicUrl = data.publicUrl;
      // uma foto so por personagem: inteira na ficha e, se tiver fundo, recortada no mapa
      const recorte = await enviarRecorte(file);
      await salvarArte({ original: publicUrl, recorte: recorte.url, fundo: recorte.kind, usar: recorte.url ? "recorte" : "original" });
      if (recorte.url) setAvisoCura("Fundo removido para o mapa.");
    } catch (error: any) {
      alert(`Falha ao enviar a imagem: ${error?.message ?? "erro desconhecido"}`);
    } finally {
      setUploading(false);
    }
  };

  // tira o fundo no proprio aparelho e guarda a versao recortada; null = nao tinha fundo ou nao deu
  const enviarRecorte = async (source: File | string): Promise<{ url: string | null; kind: CutoutKind }> => {
    setRecortando(true);
    try {
      const { kind, blob } = await removeBackground(source);
      if (!blob) return { url: null, kind };
      const path = `retratos/${id}-${Date.now()}-recorte.${cutoutExt(blob)}`;
      const { error } = await supabase.storage.from("avatares").upload(path, blob, { upsert: true, contentType: blob.type });
      if (error) throw error;
      return { url: supabase.storage.from("avatares").getPublicUrl(path).data.publicUrl, kind };
    } finally {
      setRecortando(false);
    }
  };
  const salvarArte = async (arte: ArteFicha) => {
    const noMapa = arte.usar === "recorte" && arte.recorte ? arte.recorte : arte.original;
    const extra = { arte, sheet_art: arte.original, avatar_url: noMapa };
    const nextDados = { ...ficha.dados, ...extra };
    const { error: saveError } = await supabase.from("fichas").update({ dados: nextDados, avatar_url: noMapa }).eq("id", id);
    if (saveError) throw saveError;
    setFicha((current: any) => ({ ...current, avatar_url: noMapa, dados: { ...current.dados, ...extra } }));
    // tokens desta ficha passam a usar a mesma arte na mesa (falha aqui nao desfaz o envio)
    await supabase.from("tokens").update({ avatar_url: noMapa }).eq("ficha_id", id);
  };
  const trocarArte = async () => {
    const original = ficha.dados?.arte?.original || ficha.dados?.sheet_art || ficha.dados?.avatar_url || ficha.avatar_url;
    if (!original || recortando) return;
    const atual: ArteFicha = ficha.dados?.arte?.original === original ? ficha.dados.arte : { original, recorte: null, fundo: "nada", usar: "original" };
    try {
      if (atual.usar === "recorte") return void (await salvarArte({ ...atual, usar: "original" }));
      if (atual.recorte) return void (await salvarArte({ ...atual, usar: "recorte" }));
      const { url, kind } = await enviarRecorte(original);
      if (url) await salvarArte({ original, recorte: url, fundo: kind, usar: "recorte" });
      else setAvisoFicha(kind === "transparente" ? "Esta imagem já vem sem fundo." : "Não consegui separar o personagem do fundo com segurança. A imagem ficou como estava.");
    } catch (error: any) {
      setAvisoFicha(`Não deu para trocar a arte: ${error?.message ?? "erro desconhecido"}.`);
    }
  };

  if (!id || id === "undefined") {
    return (
      <div className="aq-page flex items-center justify-center">
        <div className="aq-panel px-8 py-10 text-center text-red-400">ID inválido na URL.</div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="aq-page flex items-center justify-center">
        <SigilLoader label="Invocando a ficha" />
      </div>
    );
  }

  if (!ficha) {
    return (
      <div className="aq-page flex items-center justify-center">
        <div className="aq-panel px-8 py-10 text-center text-red-400">Registro de ficha não localizado.</div>
      </div>
    );
  }

  return (
    <main className={`aq-page aq-dossier-page pb-20 ${inter.className}`}>
      <div className="aq-orb aq-orb-cyan" />
      <div className="aq-orb aq-orb-indigo" />
      {/* dossie aberto sobre a mesa do arquivo (fora da mesa de jogo) */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="aq-dossier-desk" src="/home/desk.webp" alt="" draggable={false} />
      <div className="aq-footage aq-dossier-footage" aria-hidden="true">
        <span className={`${osd.className} aq-footage-rec`}><i /> REC</span>
        <span className={`${osd.className} aq-footage-cam`}>CAM 05 · DOSSIÊ</span>
        <span className="aq-footage-vignette" />
      </div>

      <header className="aq-ficha-topbar sticky top-0 z-40 border-b border-[var(--aq-border-strong)] bg-[rgba(11,7,12,0.86)] backdrop-blur-xl">
        <div className="aq-shell flex items-center justify-between gap-4 px-6 py-4 md:px-8">
          <button
            onClick={() => router.push("/fichas")}
            className="aq-ficha-back flex items-center gap-2 text-xs font-black uppercase tracking-[0.28em] text-[var(--aq-accent)] transition-colors hover:text-white"
          >
            <ArrowLeft size={14} />
            Voltar ao arquivo
          </button>
          <div className="flex items-center gap-3">
            <button
              onClick={deletarFicha}
              className="rounded-full border border-red-500/30 p-3 text-red-300 transition-colors hover:border-red-400 hover:text-red-200"
              title="Excluir ficha"
              data-aq-ficha-delete
            >
              <Trash2 size={14} />
            </button>
            <button onClick={salvarFicha} disabled={saving} className="aq-button-primary disabled:opacity-60">
              {saving ? "Sincronizando..." : "Sincronizar"}
            </button>
          </div>
        </div>
      </header>

      <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={handleAvatarUpload} className="hidden" />
      {ficha.dados?.avatar_url || ficha.dados?.sheet_art || ficha.avatar_url ? (
        <div className="aq-arte-wrap">
          <div className="aq-arte">
            <span className="aq-arte-thumb"><img src={ficha.dados?.avatar_url || ficha.avatar_url || ficha.dados?.sheet_art} alt="" /></span>
            <span className="aq-arte-text">
              <strong>Arte no mapa</strong>
              {recortando ? "Tirando o fundo… na primeira vez demora um pouco mais." : ficha.dados?.arte?.usar === "recorte" ? "Sem fundo. A ficha continua com a imagem inteira." : ficha.dados?.arte?.fundo === "transparente" ? "A imagem já veio sem fundo." : "Imagem inteira, como foi enviada."}
            </span>
            {ficha.dados?.arte?.fundo === "transparente" ? null : (
              <button type="button" onClick={() => void trocarArte()} disabled={recortando || uploading}>
                {recortando ? "Recortando…" : ficha.dados?.arte?.usar === "recorte" ? "Voltar o fundo" : "Tirar o fundo"}
              </button>
            )}
          </div>
        </div>
      ) : null}
      {isOp2 ? (
        <div className="aq-shell mt-6 px-2 md:mt-8 md:px-4 xl:px-6">
          <Op2Sheet
            nome={ficha.nome_personagem ?? ""}
            // retrato da ficha primeiro; a miniatura (standee) so se nao houver retrato
            art={ficha.dados?.sheet_art || ficha.dados?.avatar_url || ficha.avatar_url || ficha.dados?.token_images?.portrait || ficha.dados?.token_images?.side || ""}
            onPickArt={() => fileInputRef.current?.click()}
            onDice={embedded ? (event) => void sendDice(event) : undefined}
            uploadingArt={uploading}
            data={op2Data}
            onChange={setOp2}
            onNameChange={(nome) => setFicha((current: any) => ({ ...current, nome_personagem: nome }))}
            onSwitchSystem={() => handleSystemChange("ordem_paranormal")}
            onPublish={(content) => void publishToMesa(content)}
            canPublish={Boolean(mesaQueryId || ficha?.sala_id)}
            onUseItem={(item) => usarItem(item)}
            onUseAbility={(h) => {
              // Ordem 2: o custo vem da descricao ("2 PD"); sem PD suficiente, nao usa
              // "recupera 5 PD" e cura, nao custo
              const heal = healOfAbility(h.nome, h.desc);
              const custo = Number((heal?.trecho ? h.desc.replace(heal.trecho, " ") : h.desc).match(/(\d+)\s*PD/i)?.[1] ?? 0);
              if (heal) return usarMagiaDeCura(h.nome || "Habilidade", h.desc, custo, heal);
              if (custo > 0 && op2Data.pd.atual < custo) {
                setAvisoFicha(`Faltam PD para ${h.nome || "esta habilidade"}: precisa de ${custo}, tem ${op2Data.pd.atual}.`);
                return;
              }
              if (custo > 0) setOp2({ ...op2Data, pd: { ...op2Data.pd, atual: op2Data.pd.atual - custo } });
              const formula = h.desc.match(/\d+d\d+(?:\s*[+-]\s*\d+)?/i)?.[0]?.replace(/\s+/g, "");
              const roll = formula ? rollFormula(formula) : null;
              const partes = [custo > 0 ? `${custo} PD (PD ${op2Data.pd.atual - custo}/${op2Data.pd.max})` : "", roll ? `${formula} = ${roll.total}` : ""].filter(Boolean).join(" · ");
              void publishToMesa(`${ficha.nome_personagem || "Agente"} usou ${h.nome || "habilidade"}${partes ? `: ${partes}` : ""}.`);
              const spell: SpellCast = { id: `sp-${Date.now()}`, element: detectElement(`${h.nome} ${h.desc}`), name: h.nome || "Habilidade", caster: ficha.nome_personagem || "" };
              if (embedded) window.parent.postMessage({ type: "aq:spell", spell }, window.location.origin);
              else setSpellFx(spell);
            }}
          />
        </div>
      ) : (
      <div className="op2-sheet op1-sheet aq-shell mt-6 space-y-6 px-2 md:mt-8 md:px-4 xl:px-6" style={{ ["--op2" as string]: classColor(ficha.dados?.classe) }}>
        <section className="op2-hero op1-hero">
          <div className="relative z-[1] flex flex-col gap-4 sm:flex-row sm:items-start">
            <button type="button" onClick={() => fileInputRef.current?.click()} className="op1-portrait" aria-label="Trocar retrato">
              {ficha.dados.sheet_art || ficha.dados.avatar_url ? <img src={ficha.dados.sheet_art || ficha.dados.avatar_url} alt="Retrato" /> : <Camera size={22} />}
              <span>{uploading ? "Enviando..." : "Retrato"}</span>
            </button>
            <div className="min-w-0 flex-1">
              <input
                value={ficha.nome_personagem ?? ""}
                onChange={(e) => setFicha((current: any) => ({ ...current, nome_personagem: e.target.value }))}
                placeholder="Sem nome"
                aria-label="Nome do personagem"
                className="op2-name"
              />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => setSelectionMenu("classe")} className="op2-perfil">
                  {(getChoiceLabel(ficha.dados.classe, ficha.dados.classe_custom) || "Escolher classe").toUpperCase()}
                </button>
                {availablePaths.length > 0 ? (
                  <button type="button" onClick={() => setSelectionMenu("trilha")} className="op1-chip">
                    {getChoiceLabel(ficha.dados.trilha, ficha.dados.trilha_custom) || `Escolher ${getPathLabel(ficha.sistema_preset).toLowerCase()}`}
                  </button>
                ) : null}
                <span className="text-[11px] font-black uppercase tracking-[0.18em] text-white/60">{progressLabel}</span>
                <input
                  type="number"
                  min={progressMin}
                  max={progressMax}
                  step={progressStep}
                  value={ficha.dados.progressao}
                  onChange={(e) => setFichaValue("progressao", parseInt(e.target.value, 10) || progressMin)}
                  className="op2-level !w-16"
                  aria-label={progressLabel}
                />
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => setSelectionMenu("origem")} className="op1-chip"><span>Origem</span>{getChoiceLabel(ficha.dados.origem, ficha.dados.origem_custom) || "Escolher"}</button>
                <button type="button" onClick={() => setSelectionMenu("raca")} className="op1-chip"><span>Raça</span>{getChoiceLabel(ficha.dados.raca, ficha.dados.raca_custom) || "Escolher"}</button>
                <button type="button" onClick={() => setSelectionMenu("sistema")} className="op1-chip"><span>Sistema</span>{preset.nome}</button>
                <button type="button" onClick={() => setEditingSheet((v) => !v)} className="op2-ghost" data-active={editingSheet} aria-pressed={editingSheet}>
                  {editingSheet ? "Concluir edição" : "Editar ficha"}
                </button>
              </div>
              {(selectedOrigin?.poder || selectedClass?.desc || selectedPath?.desc || selectedRace?.desc) ? (
                <details className="op1-powers mt-3">
                  <summary>Poderes de origem, classe e {getPathLabel(ficha.sistema_preset).toLowerCase()}</summary>
                  {selectedOrigin?.poder ? <p><strong>Origem:</strong> {selectedOrigin.poder}</p> : null}
                  {selectedRace?.desc ? <p><strong>Raça:</strong> {selectedRace.desc}</p> : null}
                  {selectedClass?.desc ? <p><strong>Classe:</strong> {selectedClass.desc}</p> : null}
                  {selectedPath?.desc ? <p><strong>{`${getPathLabel(ficha.sistema_preset)}:`}</strong> {selectedPath.desc}</p> : null}
                </details>
              ) : null}
            </div>
          </div>
        </section>

        <div className="grid gap-6 xl:grid-cols-[minmax(460px,560px)_minmax(0,1fr)] 2xl:grid-cols-[minmax(520px,620px)_minmax(0,1fr)] 2xl:gap-8">
        <section className="space-y-8">
          <div className="op2-card op1-identity">
            <h3 className="op2-h"><span style={{ background: "var(--op2)" }}>Identidade</span></h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-[11px] font-black uppercase tracking-[0.14em] text-white/55">
                Idade
                <input value={ficha.dados.idade ?? ""} onChange={(e) => setFichaValue("idade", e.target.value)} className="op2-inline mt-1 w-full" />
              </label>
              <label className="text-[11px] font-black uppercase tracking-[0.14em] text-white/55">
                Altura
                <input value={ficha.dados.altura ?? ""} onChange={(e) => setFichaValue("altura", e.target.value)} className="op2-inline mt-1 w-full" />
              </label>
              <label className="text-[11px] font-black uppercase tracking-[0.14em] text-white/55 sm:col-span-2">
                Gostos / observações
                <input value={ficha.dados.gostos ?? ""} onChange={(e) => setFichaValue("gostos", e.target.value)} className="op2-inline mt-1 w-full" />
              </label>
              {selectedClass?.custom ? (
                <input value={ficha.dados.classe_custom ?? ""} onChange={(e) => setFichaValue("classe_custom", e.target.value)} placeholder="Classe personalizada" className="op2-inline w-full" />
              ) : null}
              {selectedPath?.custom ? (
                <input value={ficha.dados.trilha_custom ?? ""} onChange={(e) => setFichaValue("trilha_custom", e.target.value)} placeholder="Caminho personalizado" className="op2-inline w-full" />
              ) : null}
              {selectedOrigin?.custom ? (
                <input value={ficha.dados.origem_custom ?? ""} onChange={(e) => setFichaValue("origem_custom", e.target.value)} placeholder="Origem personalizada" className="op2-inline w-full" />
              ) : null}
              {selectedRace?.custom ? (
                <input value={ficha.dados.raca_custom ?? ""} onChange={(e) => setFichaValue("raca_custom", e.target.value)} placeholder="Raça personalizada" className="op2-inline w-full" />
              ) : null}
            </div>
          </div>

          {attributeLayout.length === 5 ? (
            <div className="op2-card">
              <h3 className="op2-h"><span style={{ background: "var(--op2)" }}>Atributos</span><small>toque para rolar</small></h3>
              <AttributePentagram
                editing={editingSheet}
                attrs={attributeLayout.map((attribute) => ({
                  id: attribute.id,
                  label: attribute.label,
                  nome: attribute.nome,
                  value: baseAttributes[attribute.id as keyof AttributeMap] ?? 0,
                  bonus: racialBonuses[attribute.id as keyof AttributeMap] ?? 0,
                }))}
                onChange={(id, value) => setFichaValue(`atributos.${id}`, value)}
                onRoll={(attribute) => rolarPericia(attribute.nome, effectiveAttributes[attribute.id as keyof AttributeMap] ?? 0, 0)}
              />
              {preset.attributeAssignmentText ? <p className="mt-3 text-center text-xs leading-relaxed text-white/50">{preset.attributeAssignmentText}</p> : null}
            </div>
          ) : (
          <div className="op2-card flex flex-col items-center">
            <div className={`mb-6 text-center text-2xl font-black tracking-[0.24em] text-[var(--aq-title)] ${cinzel.className}`}>
              ATRIBUTOS
            </div>
            {preset.attributeAssignmentText ? (
              <p className="mb-5 text-center text-sm leading-relaxed text-[var(--aq-text-muted)]">{preset.attributeAssignmentText}</p>
            ) : null}
            <div className={`grid w-full gap-4 ${attributeLayout.length > 5 ? "md:grid-cols-3" : "md:grid-cols-5"}`}>
              {attributeLayout.map((attribute) => {
                const bonus = racialBonuses[attribute.id as keyof AttributeMap] ?? 0;
                return (
                  <div
                    key={attribute.id}
                    className="flex min-h-[120px] flex-col items-center justify-center rounded-3xl border border-[var(--aq-border-strong)] bg-[rgba(11,7,12,0.92)] p-4 text-center shadow-[0_0_24px_rgba(224,177,90,0.08)]"
                  >
                    <input
                      type="number"
                      value={baseAttributes[attribute.id as keyof AttributeMap] ?? 0}
                      onChange={(e) => setFichaValue(`atributos.${attribute.id}`, parseInt(e.target.value, 10) || 0)}
                      className="w-14 bg-transparent text-center text-4xl font-black text-[var(--aq-title)] outline-none"
                    />
                    <span className="mt-1 text-[10px] font-bold uppercase tracking-[0.24em] text-[var(--aq-text-muted)]">
                      {attribute.nome}
                    </span>
                    <div className="flex items-center gap-1 text-sm font-black text-[var(--aq-accent)]">
                      <span>{attribute.label}</span>
                      {bonus ? <span className="text-[10px] text-[var(--aq-title)]">+{bonus}</span> : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          )}

          <div className="op2-card space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <div className="aq-kicker">Deslocamento</div>
                <input value={ficha.dados.deslocamento ?? "9m"} onChange={(e) => setFichaValue("deslocamento", e.target.value)} className="aq-input mt-2" />
              </div>
              <div>
                <div className="aq-kicker">Defesa Extra</div>
                <input
                  type="number"
                  value={ficha.dados.defesa.outros ?? 0}
                  onChange={(e) => setFichaValue("defesa.outros", parseInt(e.target.value, 10) || 0)}
                  className="aq-input mt-2"
                />
              </div>
            </div>

            <StatBar
              label={resourceLabels.vida}
              value={ficha.dados.status.vida.atual}
              max={ficha.dados.status.vida.max}
              fill="linear-gradient(90deg, rgba(239,68,68,0.92), rgba(185,28,28,0.95))"
              onChange={(next) => setFichaValue("status.vida", { ...ficha.dados.status.vida, ...next })}
            />
            <StatBar
              label={resourceLabels.sanidade}
              value={ficha.dados.status.sanidade.atual}
              max={ficha.dados.status.sanidade.max}
              fill="linear-gradient(90deg, rgba(226,177,79,0.92), rgba(224,177,90,0.92))"
              onChange={(next) => setFichaValue("status.sanidade", { ...ficha.dados.status.sanidade, ...next })}
            />
            <StatBar
              label={resourceLabels.pe}
              value={ficha.dados.status.pe.atual}
              max={ficha.dados.status.pe.max}
              fill="linear-gradient(90deg, rgba(224,177,90,0.92), rgba(72,46,80,0.95))"
              onChange={(next) => setFichaValue("status.pe", { ...ficha.dados.status.pe, ...next })}
            />

            {hasStatusRolls ? (
              <div className="grid gap-3 border-t border-[var(--aq-border)] pt-4">
                <div className="aq-kicker">Rolagens Base dos Status</div>
                {(preset.statusRolls ?? []).map((roll) => (
                  <div key={roll.key} className="rounded-2xl border border-[var(--aq-border)] bg-[rgba(11,7,12,0.6)] p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-black text-[var(--aq-title)]">{roll.label}</div>
                        <div className="mt-1 text-xs text-[var(--aq-text-muted)]">{`${roll.formula} + ${roll.atributo}`}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="rounded-xl border border-[var(--aq-border)] bg-[rgba(17,12,19,0.86)] px-3 py-2 text-sm font-black text-[var(--aq-title)]">
                          +{effectiveAttributes[roll.atributo] ?? 0}
                        </div>
                        <input
                          type="number"
                          value={ficha.dados.rolagens_status?.[roll.key] ?? 0}
                          onChange={(e) => setFichaValue(`rolagens_status.${roll.key}`, parseInt(e.target.value, 10) || 0)}
                          className="aq-input w-24 text-center"
                        />
                        <button onClick={() => rolarStatusBase(roll.key)} className="aq-button-secondary !px-3 !py-2" title={`Rolar ${roll.formula}`}>
                          <Dice5 size={14} />
                        </button>
                      </div>
                    </div>
                    {roll.hint ? <p className="mt-2 text-xs text-[var(--aq-text-muted)]">{roll.hint}</p> : null}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </section>

        <section className="space-y-6">
          <div className="op2-card grid grid-cols-2 gap-3 md:grid-cols-[1.2fr_repeat(3,1fr)]">
            <div className="flex items-center gap-4 rounded-2xl border border-[var(--aq-border)] bg-[rgba(11,7,12,0.6)] p-4">
              <Shield className="text-[var(--aq-accent)]" />
              <div>
                <div className="aq-kicker">Defesa</div>
                <div className="mt-1 text-3xl font-black text-[var(--aq-title)]">{ficha.dados.defesa.passiva ?? 10}</div>
              </div>
            </div>
            {[
              { label: "Bloqueio", value: ficha.dados.defesa.bloqueio ?? 0 },
              { label: "Esquiva", value: ficha.dados.defesa.esquiva ?? 0 },
              {
                label: "Atributos Efetivos",
                value:
                  ficha.sistema_preset === "memorias_postumas"
                    ? `${effectiveAttributes.destreza}/${effectiveAttributes.sabedoria}/${effectiveAttributes.vigor}`
                    : `${effectiveAttributes.agilidade}/${effectiveAttributes.vigor}`,
              },
            ].map((field) => (
              <div key={field.label} className="rounded-2xl border border-[var(--aq-border)] bg-[rgba(11,7,12,0.6)] p-4">
                <div className="aq-kicker">{field.label}</div>
                <div className="mt-2 text-xl font-black text-[var(--aq-title)]">{field.value}</div>
              </div>
            ))}
          </div>

          {(preset.loreNotes ?? []).length > 0 ? (
            <details className="op2-card space-y-4">
              <summary className="cursor-pointer text-[11px] font-black uppercase tracking-[0.18em] text-white/60">Regras do sistema</summary>
              <div className="grid gap-4 xl:grid-cols-2">
                {(preset.loreNotes ?? []).map((note) => (
                  <article key={note.titulo} className="rounded-2xl border border-[var(--aq-border)] bg-[rgba(11,7,12,0.62)] p-4">
                    <h3 className="text-sm font-black uppercase tracking-[0.18em] text-[var(--aq-title)]">{note.titulo}</h3>
                    <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-[var(--aq-text)]">{note.texto}</p>
                  </article>
                ))}
              </div>
            </details>
          ) : null}

          <div className="flex flex-wrap gap-3">
            {[
              { id: "pericias", label: "Perícias" },
              { id: "habilidades", label: "Habilidades" },
              { id: "armas", label: "Inventario" },
            ].map((tab) => (
              <button key={tab.id} onClick={() => setActiveTab(tab.id as typeof activeTab)} className="op1-tab" data-active={activeTab === tab.id}>
                {tab.label}
              </button>
            ))}
          </div>

          <div className="op2-card min-h-[420px]">
            {activeTab === "pericias" && (
              <div>
                <h3 className="op2-h"><span style={{ background: "var(--op2)" }}>Perícias</span><small>{isOrdem1 ? "toque para rolar · d20 = atributo" : "toque para rolar"}</small></h3>
                <ul className="divide-y divide-white/5">
                  {(preset.pericias ?? []).map((pericia) => {
                    const treino = ficha.dados.pericias?.[pericia.nome]?.treino || 0;
                    const outros = ficha.dados.pericias?.[pericia.nome]?.outros || 0;
                    const auto = autoSkillMap[pericia.nome] || 0;
                    const atributo = pericia.atributo;
                    const atributoSecundario = pericia.atributoSecundario;
                    const attrValue = effectiveAttributes[atributo] || 0;
                    // Ordem 1: o atributo e a quantidade de d20; so treino/outros somam
                    const bonus = isOrdem1
                      ? treino + outros + auto
                      : attrValue + (atributoSecundario ? effectiveAttributes[atributoSecundario] || 0 : 0) + treino + outros + auto;
                    const trained = treino > 0 || auto > 0;
                    return (
                      <li key={pericia.nome} className="op2-skill" data-trained={trained}>
                        <button type="button" className="op2-skill-main" onClick={() => rolarPericia(pericia.nome, attrValue, bonus)} title={`Rolar ${pericia.nome}`}>
                          <span className="op2-skill-name" style={trained ? { color: "var(--op2)" } : undefined}>{pericia.nome}</span>
                          {auto ? <span className="text-[9px] font-black uppercase tracking-[0.14em] text-white/40">auto +{auto}</span> : null}
                          <span className="ml-auto flex items-center gap-2">
                            <span className="text-[9px] font-black uppercase tracking-[0.16em] text-white/40">
                              {atributoSecundario ? `${atributo.slice(0, 3)}+${atributoSecundario.slice(0, 3)}` : atributo.slice(0, 3)}
                            </span>
                            {isOrdem1 ? <span className="op1-dice">{attrValue > 0 ? attrValue : 2}d20</span> : null}
                            <span className="op1-bonus">{bonus >= 0 ? `+${bonus}` : bonus}</span>
                          </span>
                        </button>
                        {editingSheet ? (
                          <span className="flex items-center gap-1">
                            {isOrdem1 ? (
                              <select
                                value={treino}
                                onChange={(e) => setFichaValue(`pericias.${pericia.nome}.treino`, parseInt(e.target.value, 10) || 0)}
                                className="op2-inline !w-[6.2rem] !py-0.5 text-[11px]"
                                aria-label={`Treino em ${pericia.nome}`}
                              >
                                <option value={0}>Destreinado</option>
                                <option value={5}>Treinado +5</option>
                                <option value={10}>Veterano +10</option>
                                <option value={15}>Expert +15</option>
                              </select>
                            ) : (
                              <input type="number" value={treino} onChange={(e) => setFichaValue(`pericias.${pericia.nome}.treino`, parseInt(e.target.value, 10) || 0)} className="op2-num w-12 text-center" aria-label={`Treino em ${pericia.nome}`} />
                            )}
                            <input type="number" value={outros} onChange={(e) => setFichaValue(`pericias.${pericia.nome}.outros`, parseInt(e.target.value, 10) || 0)} className="op2-num w-12 text-center" aria-label={`Outros bônus em ${pericia.nome}`} title="Outros bônus" />
                          </span>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {activeTab === "habilidades" && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className={`text-xl font-black text-[var(--aq-title)] ${cinzel.className}`}>Habilidades e Poderes</h2>
                    <p className="mt-1 text-sm text-[var(--aq-text-muted)]">As habilidades automaticas ficam separadas das habilidades adicionadas manualmente.</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={createManualAbility} className="aq-button-secondary">
                      <Plus size={14} />
                      Criar Manual
                    </button>
                    <button onClick={() => setModalOpen("habilidades")} className="aq-button-primary">
                      <Plus size={14} />
                      Biblioteca
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="aq-kicker">Automaticas da Ficha</div>
                  {automaticAbilities.length === 0 ? (
                    <EmptyState message="Nenhuma habilidade automatica para a selecao atual." />
                  ) : (
                    <div className="space-y-3">
                      {automaticAbilities.map((habilidade) => (
                        <article key={habilidade.id} className="rounded-2xl border border-[var(--aq-border)] bg-[rgba(11,7,12,0.65)] p-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-black text-[var(--aq-title)]">{habilidade.nome}</h3>
                            {habilidade.dado ? <span className="aq-pill">{habilidade.dado}</span> : null}
                            {habilidade.subcat ? <span className="aq-pill aq-pill-muted">{habilidade.subcat}</span> : null}
                          </div>
                          <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-[var(--aq-text)]">{habilidade.desc}</p>
                        </article>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-3">
                  <div className="aq-kicker">Manuais / Extras</div>
                  {ficha.dados.habilidades.length === 0 ? (
                    <EmptyState message="Nenhuma habilidade manual registrada ainda." />
                  ) : (
                    <div className="space-y-3">
                      {ficha.dados.habilidades.map((habilidade: any) => (
                        <article key={habilidade.id} className="rounded-2xl border border-[var(--aq-border)] bg-[rgba(11,7,12,0.65)] p-4">
                          <div className="flex items-start justify-between gap-4">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                {habilidade.subcat ? <span className="aq-pill aq-pill-muted">{habilidade.subcat}</span> : null}
                              </div>
                              <input
                                value={habilidade.nome}
                                onChange={(e) => updateItem("habilidades", habilidade.id, { nome: e.target.value })}
                                className="w-full bg-transparent text-base font-black text-[var(--aq-title)] outline-none"
                              />
                              <input
                                value={habilidade.subcat ?? ""}
                                onChange={(e) => updateItem("habilidades", habilidade.id, { subcat: e.target.value })}
                                placeholder="Categoria / trilha / origem"
                                className="aq-input mt-3"
                              />
                              <input
                                value={habilidade.dado ?? ""}
                                onChange={(e) => updateItem("habilidades", habilidade.id, { dado: e.target.value })}
                                placeholder="Custo / dado"
                                className="aq-input mt-3"
                              />
                              <textarea
                                value={habilidade.desc || ""}
                                onChange={(e) => updateItem("habilidades", habilidade.id, { desc: e.target.value })}
                                className="aq-input mt-3 min-h-[100px] resize-y"
                                placeholder="Descreva a habilidade manualmente"
                              />
                            </div>
                            <div className="flex shrink-0 flex-col items-end gap-2">
                            <button
                              type="button"
                              className="aq-hab-use"
                              onClick={() => void usarHabilidade(habilidade)}
                              title={/\d+\s*PE/i.test(String(habilidade.dado ?? "")) ? `Usar e gastar ${habilidade.dado}` : "Usar"}
                            >
                              Usar{/\d+\s*PE/i.test(String(habilidade.dado ?? "")) ? ` · ${habilidade.dado}` : ""}
                            </button>
                            {usoMsg?.id === habilidade.id ? <span className="aq-hab-use-msg" data-erro={usoMsg.erro || undefined} role="status">{usoMsg.text}</span> : null}
                            <button
                              onClick={() => removeItem("habilidades", habilidade.id)}
                              className="rounded-full border border-[var(--aq-border)] p-2 text-[var(--aq-text-subtle)] transition-colors hover:border-red-400 hover:text-red-400"
                            >
                              <Trash2 size={14} />
                            </button>
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === "armas" && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className={`text-xl font-black text-[var(--aq-title)] ${cinzel.className}`}>Inventario Tatico</h2>
                    <p className="mt-1 text-sm text-[var(--aq-text-muted)]">Melhorias e maldicoes entram por menu rapido e continuam editaveis.</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={createCustomWeapon} className="aq-button-secondary">
                      <Plus size={14} />
                      Arma Manual
                    </button>
                    <button onClick={() => setModalOpen("armas")} className="aq-button-primary">
                      <Plus size={14} />
                      Biblioteca
                    </button>
                  </div>
                </div>

                <section className="aq-itens rounded-3xl border border-[var(--aq-border)] bg-[rgba(11,7,12,0.7)] p-5">
                  <h3 className="aq-kicker">Itens carregados</h3>
                  <ItemList
                    itens={ficha.dados.itens}
                    onChange={(itens) => setFicha((current: any) => ({ ...current, dados: { ...current.dados, itens } }))}
                    onUse={(item) => usarItem(item)}
                    recursos={[
                      { key: "vida", label: resourceLabels.vida ?? "Vida" },
                      { key: "sanidade", label: resourceLabels.sanidade ?? "Sanidade" },
                      { key: "pe", label: resourceLabels.pe ?? "PE" },
                    ]}
                    newId={() => String(uid())}
                  />
                </section>

                {ficha.dados.armas.length === 0 ? (
                  <EmptyState message="Nenhuma arma ou equipamento cadastrado." />
                ) : (
                  <div className="space-y-4">
                    {ficha.dados.armas.map((arma: any) => (
                      <article key={arma.id} className="rounded-3xl border border-[var(--aq-border)] bg-[rgba(11,7,12,0.7)] p-5">
                        <div className="mb-5 flex items-start justify-between gap-4">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                value={arma.nome}
                                onChange={(e) => updateItem("armas", arma.id, { nome: e.target.value })}
                                className={`bg-transparent text-2xl font-black text-[var(--aq-title)] outline-none ${cinzel.className}`}
                              />
                              <span className="aq-pill aq-pill-muted">{arma.tipo || "Equipamento"}</span>
                            </div>
                            <p className="mt-2 text-sm text-[var(--aq-text-muted)]">
                              Ajuste o card e use os atalhos para popular as melhorias no mesmo estilo da ficha.
                            </p>
                          </div>
                          <button
                            onClick={() => removeItem("armas", arma.id)}
                            className="rounded-full border border-[var(--aq-border)] p-2 text-[var(--aq-text-subtle)] transition-colors hover:border-red-400 hover:text-red-400"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>

                        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                          {[
                            { label: "Tipo", key: "tipo" },
                            { label: "Atributo-chave", key: "habilidade" },
                            { label: "Dano", key: "dano" },
                            { label: "Critico", key: "critico" },
                            { label: "Alcance", key: "alcance" },
                            { label: "Categoria", key: "categoria" },
                          ].map((field) => (
                            <div key={field.key}>
                              <div className="aq-kicker">{field.label}</div>
                              <input
                                value={String(arma[field.key] ?? "")}
                                onChange={(e) => updateItem("armas", arma.id, { [field.key]: e.target.value })}
                                className="aq-input mt-2"
                              />
                            </div>
                          ))}
                        </div>

                        <div className="mt-4">
                          <div className="aq-kicker">Descricao</div>
                          <textarea
                            value={arma.desc ?? ""}
                            onChange={(e) => updateItem("armas", arma.id, { desc: e.target.value })}
                            className="aq-input mt-2 min-h-[90px] resize-y"
                          />
                        </div>

                        <div className="mt-4">
                          <WeaponModsEditor
                            melhoriaValue={arma.melhorias ?? ""}
                            maldicaoValue={arma.maldicoes ?? ""}
                            melhoriaOptions={preset.melhoriasCatalogo ?? []}
                            maldicaoOptions={preset.maldicoesCatalogo ?? []}
                            onChange={(field, value) => updateItem("armas", arma.id, { [field]: value })}
                          />
                        </div>

                        <div className="mt-4">
                          <div className="aq-kicker">Notas Gerais</div>
                          <textarea
                            value={arma.notas ?? ""}
                            onChange={(e) => updateItem("armas", arma.id, { notas: e.target.value })}
                            className="aq-input mt-2 min-h-[90px] resize-y"
                          />
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
        </div>
      </div>
      )}

      {modalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(7,4,8,0.82)] p-6 backdrop-blur-md"
          onClick={() => {
            setModalOpen(null);
            setSearchTerm("");
            setCompendiumFilter("all");
          }}
        >
          <div className="aq-panel max-h-[85vh] w-full max-w-4xl overflow-hidden" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[var(--aq-border)] px-5 py-4">
              <div>
                <div className="aq-kicker">{modalOpen === "armas" ? "Arsenal" : "Compendio"}</div>
                <h3 className={`mt-1 text-2xl font-black text-[var(--aq-title)] ${cinzel.className}`}>
                  {modalOpen === "armas" ? "Adicionar arma" : "Adicionar habilidade"}
                </h3>
              </div>
              <button
                onClick={() => {
                  setModalOpen(null);
                  setSearchTerm("");
                  setCompendiumFilter("all");
                }}
                className="rounded-full border border-[var(--aq-border)] p-2 text-[var(--aq-text-subtle)] transition-colors hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <div className="border-b border-[var(--aq-border)] px-5 py-4">
              <div className="flex items-center gap-3 rounded-2xl border border-[var(--aq-border)] bg-[rgba(11,7,12,0.72)] px-4 py-3">
                <Search size={16} className="text-[var(--aq-accent)]" />
                <input
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Filtrar por nome, descrição ou categoria..."
                  className="w-full bg-transparent text-sm text-[var(--aq-title)] outline-none placeholder:text-[var(--aq-text-subtle)]"
                />
              </div>
              {modalOpen === "habilidades" ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {availableCompendiumFilters.map((filter) => (
                    <button
                      key={filter}
                      onClick={() => setCompendiumFilter(filter)}
                      className={compendiumFilter === filter ? "aq-button-primary aq-button-compact" : "aq-button-secondary aq-button-compact"}
                    >
                      {filter === "all" ? "Tudo" : filter}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="aq-scrollbar max-h-[58vh] space-y-3 overflow-y-auto p-5">
              {modalItems.length === 0 ? (
                <EmptyState message="Nenhum item encontrado para esse filtro." />
              ) : (
                modalItems.map((item: any) => (
                  <button
                    key={`${modalOpen}-${item.nome}-${item.dado ?? item.tipo ?? ""}`}
                    onClick={() => addCompendiumItem(item)}
                    className="w-full rounded-2xl border border-[var(--aq-border)] bg-[rgba(11,7,12,0.65)] p-4 text-left transition-all hover:border-[var(--aq-border-strong)] hover:bg-[rgba(17,12,19,0.92)]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-black text-[var(--aq-title)]">{item.nome}</span>
                          {item.dado ? <span className="aq-pill">{item.dado}</span> : null}
                          {item.tipo ? <span className="aq-pill aq-pill-muted">{item.tipo}</span> : null}
                          {item.subcat ? <span className="aq-pill aq-pill-muted">{item.subcat}</span> : null}
                          {item.categoriaNome ? <span className="aq-pill aq-pill-muted">{item.categoriaNome}</span> : null}
                        </div>
                        {item.desc ? <p className="mt-2 text-sm leading-relaxed text-[var(--aq-text)]">{item.desc}</p> : null}
                      </div>
                      <span className="aq-button-secondary aq-button-compact shrink-0">Adicionar</span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}

      {selectionMenu && selectionMenuConfig ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(7,4,8,0.82)] p-6 backdrop-blur-md" onClick={() => setSelectionMenu(null)}>
          <div className="aq-panel aq-scrollbar max-h-[85vh] w-full max-w-3xl overflow-y-auto p-5" onClick={(event) => event.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between gap-4 border-b border-[var(--aq-border)] pb-4">
              <div>
                <div className="aq-kicker">Selecao Dedicada</div>
                <h3 className={`mt-1 text-2xl font-black text-[var(--aq-title)] ${cinzel.className}`}>{selectionMenuConfig.title}</h3>
              </div>
              <button onClick={() => setSelectionMenu(null)} className="rounded-full border border-[var(--aq-border)] p-2 text-[var(--aq-text-subtle)] transition-colors hover:text-white">
                <X size={16} />
              </button>
            </div>

            <ChoiceLibrary
              title={selectionMenuConfig.title}
              description={selectionMenuConfig.description}
              items={selectionMenuConfig.items}
              selectedName={selectionMenuConfig.selectedName}
              selectedCustom={selectionMenuConfig.selectedCustom}
              onApply={(item) => {
                selectionMenuConfig.onApply(item);
                setSelectionMenu(null);
              }}
            />
          </div>
        </div>
      ) : null}

      <DiceRoll3D event={diceFx} />

      {spellFx ? <SpellFx key={spellFx.id} spell={spellFx} onDone={() => setSpellFx(null)} /> : null}
      {avisoFicha ? <div className="aq-ficha-aviso" role="alert">{avisoFicha}</div> : null}
      {avisoCura && !avisoFicha ? <div className="aq-ficha-aviso" data-tone="heal" role="status">{avisoCura}</div> : null}
            {rollToast ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-8 z-[90] flex justify-center px-4">
          <div className="aq-roll-toast" data-tone={rollToast.die === 20 ? "crit" : rollToast.die === 1 ? "fumble" : "normal"}>
            <div className="aq-roll-toast-die">{rollToast.total}</div>
            <div className="min-w-0">
              <div className="aq-kicker">{rollToast.label}</div>
              <div className="mt-1 font-mono text-xs font-black text-[var(--aq-title)]">
                1d20{rollToast.bonus >= 0 ? `+${rollToast.bonus}` : rollToast.bonus} · d20 natural: {rollToast.die}
              </div>
              {rollToast.die === 20 ? <div className="aq-roll-toast-verdict text-[#f1d994]">Sucesso Crítico</div> : null}
              {rollToast.die === 1 ? <div className="aq-roll-toast-verdict text-[#f3a0a0]">Desastre</div> : null}
              {(mesaQueryId || ficha?.sala_id) ? <div className="mt-1 text-[9px] uppercase tracking-[0.18em] text-[var(--aq-text-muted)]">Enviado para a mesa</div> : null}
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
