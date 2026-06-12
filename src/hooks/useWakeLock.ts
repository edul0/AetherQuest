"use client";

import { useEffect } from "react";

/**
 * Mantém a tela acesa enquanto `active` for true (sessão de mesa aberta).
 * Usa a Screen Wake Lock API quando disponível (Chrome Android, Edge, Safari 16.4+)
 * e re-adquire o lock ao voltar para a aba.
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;

    let lock: { release: () => Promise<void>; addEventListener?: any } | null = null;
    let released = false;

    const request = async () => {
      try {
        lock = await (navigator as any).wakeLock.request("screen");
      } catch {
        lock = null;
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible" && !released) void request();
    };

    void request();
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      released = true;
      document.removeEventListener("visibilitychange", handleVisibility);
      void lock?.release().catch(() => undefined);
    };
  }, [active]);
}
