"use client";

import { useEffect, useState } from "react";
import { RotateCw } from "lucide-react";

type AppBridge = { setLandscape?: (on: boolean) => void };
type LockableOrientation = ScreenOrientation & { lock?: (orientation: "landscape") => Promise<void> };

/** Deita a tela do celular: pelo app Android, ou por tela cheia + trava no navegador. */
async function setLandscape(on: boolean): Promise<string | null> {
  const app = (window as unknown as { AetherQuestApp?: AppBridge }).AetherQuestApp;
  if (app?.setLandscape) {
    app.setLandscape(on);
    return null;
  }
  const orientation = window.screen.orientation as LockableOrientation | undefined;
  if (!on) {
    orientation?.unlock?.();
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
    return "Vire o celular de volta para ficar em pé.";
  }
  const enteredHere = !document.fullscreenElement;
  try {
    if (!orientation?.lock) throw new Error("sem trava");
    // o navegador so deixa travar a orientacao em tela cheia
    if (enteredHere) await document.documentElement.requestFullscreen();
    await orientation.lock("landscape");
    return null;
  } catch {
    if (enteredHere && document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
    return /AetherQuestApp/.test(navigator.userAgent)
      ? "Atualize o app para deitar a tela por aqui, ou ligue a rotação automática e vire o celular."
      : "Este navegador não deixa o site girar a tela. Ligue a rotação automática e vire o celular.";
  }
}

export default function RotateButton({ icon = false, className = "aq-rotate-osd" }: { icon?: boolean; className?: string }) {
  const [landscape, setIsLandscape] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    const media = window.matchMedia("(orientation: landscape)");
    const sync = () => {
      setIsLandscape(media.matches);
      setMsg(null);
    };
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!msg) return;
    const timer = window.setTimeout(() => setMsg(null), 4500);
    return () => window.clearTimeout(timer);
  }, [msg]);

  const label = landscape ? "Tela em pé" : "Deitar tela";
  return (
    <span className="aq-rotate">
      <button type="button" className={className} aria-label={label} title={label} onClick={() => void setLandscape(!landscape).then(setMsg)}>
        <RotateCw size={16} aria-hidden="true" />
        {icon ? null : label}
      </button>
      {msg ? <span className="aq-rotate-msg" role="status">{msg}</span> : null}
    </span>
  );
}
