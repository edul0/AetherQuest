// Tira o fundo de uma imagem, fora da tela principal. Nada sai do aparelho.
//   transparente: a arte ja vem recortada
//   liso: fundo de uma cor so; sai a partir das bordas, entao o branco dos olhos
//         ou da roupa fica (so e fundo o que encosta na borda)
//   ia: cenario; o modelo U2-Net separa o personagem
//   nada: nao deu para separar com seguranca
let session = null;
function loadModel() {
  if (!session) {
    session = (async () => {
      importScripts("/ia/ort.wasm.min.js");
      ort.env.wasm.wasmPaths = "/ia/";
      ort.env.wasm.numThreads = 1;
      return ort.InferenceSession.create("/ia/u2netp.onnx", { executionProviders: ["wasm"] });
    })();
    session.catch(() => { session = null; });
  }
  return session;
}

async function aiMask(small, w, h) {
  const s = await loadModel();
  const N = 320, n = N * N, x = new Float32Array(3 * n);
  let max = 1;
  for (let i = 0; i < n; i++) max = Math.max(max, small[i * 4], small[i * 4 + 1], small[i * 4 + 2]);
  const mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = (small[i * 4 + c] / max - mean[c]) / std[c];
  const out = (await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", x, [1, 3, N, N]) }))[s.outputNames[0]].data;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { if (out[i] < lo) lo = out[i]; if (out[i] > hi) hi = out[i]; }
  const m = new Float32Array(w * h), k = 1 / (hi - lo + 1e-6);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(N - 1, Math.max(0, ((y + 0.5) * N) / h - 0.5)), y0 = fy | 0, y1 = Math.min(N - 1, y0 + 1), ty = fy - y0;
    for (let xx = 0; xx < w; xx++) {
      const fx = Math.min(N - 1, Math.max(0, ((xx + 0.5) * N) / w - 0.5)), x0 = fx | 0, x1 = Math.min(N - 1, x0 + 1), tx = fx - x0;
      const a = out[y0 * N + x0] * (1 - tx) + out[y0 * N + x1] * tx, b = out[y1 * N + x0] * (1 - tx) + out[y1 * N + x1] * tx;
      m[y * w + xx] = (a * (1 - ty) + b * ty - lo) * k;
    }
  }
  return m;
}

const median = (list) => { list.sort((a, b) => a - b); return list[list.length >> 1]; };

/** cresce (ou, com keep=0, encolhe) a marca em r pixels, em linha e depois em coluna */
function spread(src, w, h, r) {
  const tmp = new Uint8Array(src.length), out = new Uint8Array(src.length);
  for (let y = 0; y < h; y++) { let last = -1e9; for (let x = 0; x < w; x++) { if (src[y * w + x]) last = x; if (x - last <= r) tmp[y * w + x] = 1; } last = 1e9; for (let x = w - 1; x >= 0; x--) { if (src[y * w + x]) last = x; if (last - x <= r) tmp[y * w + x] = 1; } }
  for (let x = 0; x < w; x++) { let last = -1e9; for (let y = 0; y < h; y++) { if (tmp[y * w + x]) last = y; if (y - last <= r) out[y * w + x] = 1; } last = 1e9; for (let y = h - 1; y >= 0; y--) { if (tmp[y * w + x]) last = y; if (last - y <= r) out[y * w + x] = 1; } }
  return out;
}

async function cut({ w, h, rgba, small, ai }) {
  const n = w * h, edge = [];
  for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) edge.push(y * w, y * w + w - 1);
  if (edge.filter((i) => rgba[i * 4 + 3] < 12).length > edge.length * 0.2) return { kind: "transparente" };

  const bg = [0, 1, 2].map((c) => median(edge.map((i) => rgba[i * 4 + c])));
  const dist = (i) => Math.hypot(rgba[i * 4] - bg[0], rgba[i * 4 + 1] - bg[1], rgba[i * 4 + 2] - bg[2]);
  const isFlat = edge.filter((i) => dist(i) < 22).length >= edge.length * 0.9;
  let mask = null;
  if (ai && small) { try { mask = await aiMask(small, w, h); } catch (e) { mask = null; } }
  const soft = (v) => Math.max(0, Math.min(1, (v - 0.25) / 0.5));
  let alpha = null, kind = "nada";

  if (isFlat) {
    const T0 = 14, T1 = 44, cut = (T0 + T1) / 2, vivid = Math.max(...bg) - Math.min(...bg) > 60;
    const d = new Float32Array(n); for (let i = 0; i < n; i++) d[i] = dist(i);
    const lab = new Int32Array(n), stack = new Int32Array(n), back = new Uint8Array(n);
    let id = 0;
    const flood = (seed) => {
      id++; let top = 0, size = 0, sum = 0, border = false; stack[top++] = seed; lab[seed] = id; const start = [];
      while (top) {
        const i = stack[--top], x = i % w, y = (i / w) | 0; size++; if (mask) sum += mask[i]; start.push(i);
        if (!x || !y || x === w - 1 || y === h - 1) border = true;
        if (x && !lab[i - 1] && d[i - 1] < cut) { lab[i - 1] = id; stack[top++] = i - 1; }
        if (x < w - 1 && !lab[i + 1] && d[i + 1] < cut) { lab[i + 1] = id; stack[top++] = i + 1; }
        if (y && !lab[i - w] && d[i - w] < cut) { lab[i - w] = id; stack[top++] = i - w; }
        if (y < h - 1 && !lab[i + w] && d[i + w] < cut) { lab[i + w] = id; stack[top++] = i + w; }
      }
      // vao fechado (entre o braco e o corpo): em cor viva e fundo; em branco,
      // preto ou cinza pode ser roupa, entao so sai se o modelo tambem achar que e fundo
      if (border || (size > n * 0.0003 && (vivid || (mask && sum / size < 0.4)))) for (const i of start) back[i] = 1;
    };
    for (let i = 0; i < n; i++) if (!lab[i] && d[i] < cut) flood(i);
    const near = spread(back, w, h, 2);
    alpha = new Float32Array(n);
    for (let i = 0; i < n; i++) alpha[i] = near[i] ? Math.max(0, Math.min(1, (d[i] - T0) / (T1 - T0))) : 1;
    kind = "liso";
    if (mask) {
      // personagem escuro em fundo escuro: o modelo segura o miolo do corpo
      const out = new Uint8Array(n); for (let i = 0; i < n; i++) out[i] = mask[i] > 0.85 ? 0 : 1;
      const far = spread(out, w, h, Math.max(2, Math.round(0.005 * Math.max(w, h))));
      if (!vivid) for (let i = 0; i < n; i++) if (!far[i]) alpha[i] = 1;
      let both = 0, any = 0; for (let i = 0; i < n; i++) { const p = alpha[i] > 0.5, q = soft(mask[i]) > 0.5; if (p && q) both++; if (p || q) any++; }
      if (!vivid && both < any * 0.7) { alpha = null; }
    }
    if (alpha) {
      // tira da borda a cor do fundo que se misturou nela (senao fica um contorno claro)
      for (let i = 0; i < n; i++) { const a = alpha[i]; if (a > 0.05 && a < 1) for (let c = 0; c < 3; c++) rgba[i * 4 + c] = Math.max(0, Math.min(255, (rgba[i * 4 + c] - (1 - a) * bg[c]) / a)); }
    }
  }
  if (!alpha && mask) { alpha = new Float32Array(n); for (let i = 0; i < n; i++) alpha[i] = soft(mask[i]); kind = "ia"; }
  if (!alpha) return { kind: "nada" };

  let kept = 0; for (let i = 0; i < n; i++) if (alpha[i] > 0.5) kept++;
  if (kept < n * 0.02 || kept > n * 0.95) return { kind: "nada" };
  for (let i = 0; i < n; i++) rgba[i * 4 + 3] = Math.round(rgba[i * 4 + 3] * alpha[i]);
  return { kind, rgba };
}

self.onmessage = async (event) => {
  const job = event.data;
  try {
    const result = await cut(job);
    self.postMessage({ id: job.id, ...result }, result.rgba ? [result.rgba.buffer] : []);
  } catch (error) {
    self.postMessage({ id: job.id, kind: "nada", error: String((error && error.message) || error) });
  }
};
