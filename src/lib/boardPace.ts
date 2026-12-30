/**
 * Ritmo do tabuleiro. Parado, desenha poucas vezes por segundo (bateria); com
 * algo se mexendo, o maximo que der. E se o aparelho nao acompanha, baixa a
 * nitidez aos poucos ate acompanhar, e lembra disso na proxima visita.
 */
const KEY = "aq:nitidez";
const IDLE_FPS = 24;
const COVERED_FPS = 10;
const MIN_RESOLUTION = 1;

export function savedResolution(): number | null {
  try {
    const value = Number(window.localStorage.getItem(KEY));
    return value >= MIN_RESOLUTION && value <= 3 ? value : null;
  } catch {
    return null;
  }
}

type App = { ticker: { maxFPS: number }; renderer: { resolution: number; width: number; height: number; screen: { width: number; height: number }; resize: (w: number, h: number, r?: number) => void } };

export function createPace(app: App) {
  let busyUntil = performance.now() + 2000;
  let last = 0;
  let time = 0;
  let frames = 0;
  let slowWindows = 0;

  const set = (fps: number) => {
    if (Math.round(app.ticker.maxFPS) !== fps) app.ticker.maxFPS = fps;
  };

  return {
    /** toque na tela: acorda antes do proximo quadro, sem esperar o ritmo lento */
    wake() {
      busyUntil = performance.now() + 600;
      set(0);
    },
    /** chamado a cada quadro; `moving` = camera, boneco, efeito ou dedo em movimento */
    frame(moving: boolean) {
      const now = performance.now();
      const gap = now - last;
      last = now;
      if (moving) busyUntil = now + 400;
      const busy = now < busyUntil;
      const covered = document.body.dataset.aqCovered === "1";
      set(covered ? COVERED_FPS : busy ? 0 : IDLE_FPS);

      // so mede em movimento, e ignora o salto de quem voltou de outra aba
      if (!busy || covered || gap > 400) {
        time = 0;
        frames = 0;
        return;
      }
      time += gap;
      frames += 1;
      if (time < 1200) return;
      const fps = (frames * 1000) / time;
      time = 0;
      frames = 0;
      slowWindows = fps < 38 ? slowWindows + 1 : 0;
      const current = app.renderer.resolution;
      if (slowWindows < 2 || current <= MIN_RESOLUTION) return;
      slowWindows = 0;
      const next = Math.max(MIN_RESOLUTION, Math.round(current * 0.75 * 100) / 100);
      app.renderer.resize(app.renderer.screen.width, app.renderer.screen.height, next);
      try {
        window.localStorage.setItem(KEY, String(next));
      } catch {
        /* sem storage: ajusta de novo na proxima visita */
      }
    },
  };
}
