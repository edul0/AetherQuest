import { useEffect, useState } from "react";
import { supabase } from "@/src/lib/supabase";

/**
 * Quando a internet cai ou o celular bloqueia a tela, o que mudou nesse meio
 * tempo nao e reenviado pelo tempo real. Ao voltar, cada parte da mesa rele o
 * que mostra: quem carrega dados escuta com onResync.
 */
const EVENT = "aq:resync";

export function onResync(reload: () => void) {
  window.addEventListener(EVENT, reload);
  return () => window.removeEventListener(EVENT, reload);
}

/** Vigia a conexao da mesa. Devolve false enquanto estiver fora do ar. */
export function useConnection(active: boolean) {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    if (!active) return;
    let everConnected = false;
    let downSince = 0;
    let hiddenAt = 0;
    const timers: number[] = [];

    const resync = () => {
      // agora, e de novo depois que os canais terminam de entrar (o que mudar no meio nao se perde)
      for (const wait of [300, 3500]) timers.push(window.setTimeout(() => window.dispatchEvent(new CustomEvent(EVENT)), wait));
    };
    const wake = () => {
      if (!supabase.realtime.isConnected()) supabase.realtime.connect();
    };
    const check = () => {
      if (supabase.realtime.isConnected()) {
        if (downSince) resync();
        everConnected = true;
        downSince = 0;
        setOnline(true);
      } else if (everConnected) {
        downSince ||= Date.now();
        // queda de um instante nao precisa de aviso
        if (Date.now() - downSince > 2000) setOnline(false);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      wake();
      if (hiddenAt && Date.now() - hiddenAt > 3000) resync();
      hiddenAt = 0;
    };

    const interval = window.setInterval(check, 1000);
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(interval);
      timers.forEach((t) => window.clearTimeout(t));
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", onVisibility);
      setOnline(true);
    };
  }, [active]);

  return online;
}
