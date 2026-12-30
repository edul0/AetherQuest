import { useEffect, useRef, useState } from "react";

/**
 * Chacoalhar o celular. Devolve true quando o aparelho manda movimento (no iPhone
 * o site precisaria pedir permissao; la fica so o botao).
 */
export function useShake(onShake: () => void) {
  const [disponivel, setDisponivel] = useState(false);
  const cb = useRef(onShake);
  cb.current = onShake;
  useEffect(() => {
    if (typeof window === "undefined" || !("DeviceMotionEvent" in window) || !window.matchMedia("(pointer: coarse)").matches) return;
    let last: { x: number; y: number; z: number } | null = null;
    let trancos: number[] = [];
    let feito = false;
    const onMotion = (event: DeviceMotionEvent) => {
      const a = event.accelerationIncludingGravity;
      if (!a || a.x === null || a.y === null || a.z === null) return;
      setDisponivel(true);
      const now = { x: a.x, y: a.y, z: a.z };
      if (last && Math.hypot(now.x - last.x, now.y - last.y, now.z - last.z) > 14) {
        const t = performance.now();
        trancos = [...trancos.filter((x) => t - x < 900), t];
        // tres trancos em menos de um segundo: e de proposito, nao o celular mudando de mao
        if (trancos.length >= 3 && !feito) {
          feito = true;
          cb.current();
        }
      }
      last = now;
    };
    window.addEventListener("devicemotion", onMotion);
    return () => window.removeEventListener("devicemotion", onMotion);
  }, []);
  return disponivel;
}
