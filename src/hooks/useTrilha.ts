import { useCallback, useEffect, useRef, useState } from "react";
import { onResync } from "@/src/lib/resync";
import { supabase, withFreshSession } from "@/src/lib/supabase";

export type Musica = { id: string; nome: string; path: string; combate?: boolean };
export type Trilha = { lista: Musica[]; atual: string | null; inicio: number };

const VAZIA: Trilha = { lista: [], atual: null, inicio: 0 };
const VOLUME_KEY = "aq:trilha-volume";
const BUCKET = "trilhas";
const MAX_MB = 20;

function ler(raw: unknown, salaId: string): Trilha {
  const t = raw as Partial<Trilha> | null;
  if (!t || typeof t !== "object" || !Array.isArray(t.lista)) return VAZIA;
  const lista = t.lista
    .filter((m) => m && typeof m.id === "string" && typeof m.path === "string" && m.path.startsWith(`${salaId}/`))
    .slice(0, 40)
    .map((m) => ({ id: m.id, nome: String(m.nome ?? "Música").slice(0, 60), path: m.path, combate: Boolean(m.combate) }));
  return { lista, atual: lista.some((m) => m.id === t.atual) ? t.atual! : null, inicio: Number(t.inicio) || 0 };
}

const nomeDoArquivo = (name: string) => name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim().slice(0, 60) || "Música";

/** Musica da mesa: o estado mora em salas.trilha, entao quem chega depois ouve o mesmo ponto. */
export function useTrilha({ salaId, mestre, ligado, combate }: { salaId: string | null; mestre: boolean; ligado: boolean; combate: boolean }) {
  const [trilha, setTrilha] = useState<Trilha>(VAZIA);
  const [volume, setVolumeState] = useState(0.5);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [bloqueado, setBloqueado] = useState(false);
  const trilhaRef = useRef(trilha);
  trilhaRef.current = trilha;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;

  useEffect(() => {
    try {
      const saved = Number(window.localStorage.getItem(VOLUME_KEY));
      if (window.localStorage.getItem(VOLUME_KEY) !== null && saved >= 0 && saved <= 1) setVolumeState(saved);
    } catch {
      /* sem storage: volume padrao */
    }
  }, []);
  const setVolume = (value: number) => {
    setVolumeState(value);
    try {
      window.localStorage.setItem(VOLUME_KEY, String(value));
    } catch {
      /* segue so nesta visita */
    }
  };

  // estado vindo do banco
  useEffect(() => {
    if (!salaId) {
      setTrilha(VAZIA);
      return;
    }
    let alive = true;
    const load = async () => {
      const { data, error } = await supabase.from("salas").select("*").eq("id", salaId).maybeSingle();
      if (alive && !error && data) setTrilha(ler((data as { trilha?: unknown }).trilha, salaId));
    };
    void load();
    const off = onResync(() => void load());
    const channel = supabase
      .channel(`trilha_${salaId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "salas", filter: `id=eq.${salaId}` }, (payload) => setTrilha(ler((payload.new as { trilha?: unknown }).trilha, salaId)))
      .subscribe();
    return () => {
      alive = false;
      off();
      supabase.removeChannel(channel);
    };
  }, [salaId]);

  const salvar = useCallback(
    async (next: Trilha) => {
      if (!salaId || !mestre) return false;
      const before = trilhaRef.current;
      setTrilha(next);
      const { data, error } = await withFreshSession(() => supabase.from("salas").update({ trilha: next }).eq("id", salaId).select("id"));
      if (error || !data?.length) {
        setTrilha(before);
        setErro(/trilha/.test(error?.message ?? "") ? "Falta rodar o SQL da trilha no Supabase." : `Não deu para mudar a música: ${error?.message ?? "sem permissão"}.`);
        return false;
      }
      setErro("");
      return true;
    },
    [mestre, salaId],
  );

  const tocar = useCallback((id: string | null) => salvar({ ...trilhaRef.current, atual: id, inicio: Date.now() }), [salvar]);
  const marcarCombate = (id: string) => salvar({ ...trilhaRef.current, lista: trilhaRef.current.lista.map((m) => ({ ...m, combate: m.id === id ? !m.combate : false })) });
  const remover = async (id: string) => {
    const musica = trilhaRef.current.lista.find((m) => m.id === id);
    if (!musica) return;
    const t = trilhaRef.current;
    if (await salvar({ ...t, lista: t.lista.filter((m) => m.id !== id), atual: t.atual === id ? null : t.atual })) await supabase.storage.from(BUCKET).remove([musica.path]);
  };
  const enviar = async (files: FileList | null) => {
    if (!files?.length || !salaId || enviando) return;
    setEnviando(true);
    setErro("");
    const recusados: string[] = [];
    try {
      for (const file of Array.from(files)) {
        if (!file.type.startsWith("audio/") || file.size > MAX_MB * 1024 * 1024) {
          recusados.push(`${file.name}: só áudio de até ${MAX_MB} MB`);
          continue;
        }
        const ext = (file.name.split(".").pop() || "mp3").toLowerCase().replace(/[^a-z0-9]/g, "") || "mp3";
        const id = crypto.randomUUID();
        const path = `${salaId}/${id}.${ext}`;
        const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, cacheControl: "86400" });
        if (error) {
          recusados.push(`${file.name}: ${/bucket/i.test(error.message) ? "falta rodar o SQL da trilha no Supabase" : error.message}`);
          continue;
        }
        const t = trilhaRef.current;
        if (!(await salvar({ ...t, lista: [...t.lista, { id, nome: nomeDoArquivo(file.name), path }] }))) {
          await supabase.storage.from(BUCKET).remove([path]);
          return;
        }
        // o proximo arquivo do laco parte da lista ja atualizada
        trilhaRef.current = { ...t, lista: [...t.lista, { id, nome: nomeDoArquivo(file.name), path }] };
      }
      if (recusados.length) setErro(recusados.join(" · "));
    } finally {
      setEnviando(false);
    }
  };

  // combate comecou: entra a musica marcada; acabou: volta a que estava antes
  const combateRef = useRef(combate);
  const antesRef = useRef<string | null>(null);
  useEffect(() => {
    if (combateRef.current === combate) return;
    combateRef.current = combate;
    if (!mestre) return;
    const luta = trilhaRef.current.lista.find((m) => m.combate);
    if (!luta) return;
    if (combate) {
      // mestre recarregou no meio da luta: a musica ja esta tocando
      if (trilhaRef.current.atual === luta.id) return;
      antesRef.current = trilhaRef.current.atual;
      void tocar(luta.id);
    } else if (trilhaRef.current.atual === luta.id) {
      void tocar(antesRef.current);
    }
  }, [combate, mestre, tocar]);

  // reproducao, com entrada e saida suaves
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const atual = trilha.lista.find((m) => m.id === trilha.atual) ?? null;
  const path = ligado ? atual?.path ?? null : null;
  const inicio = trilha.inicio;
  useEffect(() => {
    if (!path) return;
    let alive = true;
    const audio = new Audio();
    audio.loop = true;
    audio.preload = "auto";
    audio.volume = 0;
    let fade = 0;
    const fadeTo = (alvo: () => number, done?: () => void) => {
      window.clearInterval(fade);
      fade = window.setInterval(() => {
        const to = alvo();
        const step = to - audio.volume;
        if (Math.abs(step) < 0.03) {
          audio.volume = to;
          window.clearInterval(fade);
          done?.();
        } else audio.volume = Math.max(0, Math.min(1, audio.volume + Math.sign(step) * 0.03));
      }, 60);
    };
    // o navegador so toca depois de um toque na tela: espera o proximo
    const destravar = () => void start();
    const start = async () => {
      try {
        await audio.play();
        if (!alive) return audio.pause();
        window.removeEventListener("pointerdown", destravar);
        setBloqueado(false);
        fadeTo(() => volumeRef.current);
      } catch {
        if (!alive) return;
        setBloqueado(true);
        window.addEventListener("pointerdown", destravar, { once: true });
      }
    };
    void (async () => {
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 6 * 3600);
      if (!alive) return;
      if (error || !data?.signedUrl) {
        console.warn("[trilha] musica indisponivel:", error?.message);
        return;
      }
      audio.onloadedmetadata = () => {
        const passou = (Date.now() - inicio) / 1000;
        if (Number.isFinite(audio.duration) && audio.duration > 0 && passou > 2) audio.currentTime = passou % audio.duration;
      };
      audio.src = data.signedUrl;
      audioRef.current = audio;
      void start();
    })();
    return () => {
      alive = false;
      window.removeEventListener("pointerdown", destravar);
      if (audioRef.current === audio) audioRef.current = null;
      setBloqueado(false);
      fadeTo(() => 0, () => {
        audio.pause();
        audio.removeAttribute("src");
      });
    };
  }, [inicio, path]);
  useEffect(() => {
    if (audioRef.current && !audioRef.current.paused) audioRef.current.volume = volume;
  }, [volume]);

  return { trilha, atual, volume, setVolume, tocar, marcarCombate, remover, enviar, enviando, erro, bloqueado };
}
