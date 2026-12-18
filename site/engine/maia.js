// Moves human players make at a given rating, from the Maia 3 model (CSSLab, University
// of Toronto; AGPL-3.0), small "5m" version, run in the browser with onnxruntime-web.
// Ratings are on the Lichess scale. The model sees only the current position here
// (no move history and no clock), which is how it was tested on the puzzles.
//
// The board encoding and move table follow the model's own definition: 64 squares
// (a1 = 0 … h8 = 63) by 12 piece channels, board mirrored when Black is to move,
// 8 history slots padded with the current position; 64×64 from-to moves, then
// promotions from the 7th to the 8th rank in the order q, r, b, n.
import { Chess } from "../vendor/chess.js";

const ORT_DIR = new URL("../vendor/ort/", import.meta.url).href;
const MODEL = new URL("../vendor/maia3/maia3_5m.onnx", import.meta.url).href;
const CH = { p: 0, n: 1, b: 2, r: 3, q: 4, k: 5 };
const PROMO = "qrbn";

let ort = null, sess = null, loading = null;

// Index of a white-to-move UCI move in the model's 4352 outputs.
function moveIndex(u) {
  const f = s => "abcdefgh".indexOf(s[0]) + 8 * (+s[1] - 1);
  if (u.length === 5) return 4096 + ("abcdefgh".indexOf(u[0]) * 8 + "abcdefgh".indexOf(u[2])) * 4 + PROMO.indexOf(u[4]);
  return f(u.slice(0, 2)) * 64 + f(u.slice(2, 4));
}
const mirrorSq = s => s[0] + (9 - +s[1]);
const mirrorUci = u => mirrorSq(u.slice(0, 2)) + mirrorSq(u.slice(2, 4)) + u.slice(4);

function tokens(c) {
  const t = new Float32Array(64 * 96), black = c.turn() === "b";
  const rows = c.board(); // rows[0] is rank 8
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const p = rows[r][f]; if (!p) continue;
    let rank = 7 - r, white = p.color === "w";
    if (black) { rank = 7 - rank; white = !white; }
    const sq = rank * 8 + f, ch = CH[p.type] + (white ? 0 : 6);
    for (let h = 0; h < 8; h++) t[sq * 96 + h * 12 + ch] = 1;
  }
  return t;
}

export function loaded() { return !!sess; }

// onProgress(fraction 0..1) while the model downloads (about 22 MB, then cached by the browser).
export function load(onProgress) {
  if (sess) return Promise.resolve();
  if (loading) return loading;
  loading = (async () => {
    ort = await import(ORT_DIR + "ort.wasm.min.mjs");
    ort.env.wasm.wasmPaths = ORT_DIR;
    ort.env.wasm.numThreads = 1;
    const res = await fetch(MODEL);
    if (!res.ok) throw new Error("model " + res.status);
    const total = +res.headers.get("content-length") || 22550022;
    let buf;
    if (res.body && res.body.getReader) {
      const rd = res.body.getReader(), parts = []; let got = 0;
      for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onProgress && onProgress(Math.min(1, got / total)); }
      buf = new Uint8Array(got); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
    } else buf = new Uint8Array(await res.arrayBuffer());
    sess = await ort.InferenceSession.create(buf, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
  })();
  loading.catch(() => { loading = null; });
  return loading;
}

// For each rating, the legal moves with the share of players at that rating who play them,
// most likely first: [[{ uci, san, p }, ...], ...] in the order of `elos`.
export async function predict(fen, elos) {
  await load();
  const c = new Chess(fen), n = elos.length, black = c.turn() === "b";
  const legal = c.moves({ verbose: true });
  if (!legal.length) return elos.map(() => []);
  const one = tokens(c), packed = new Float32Array(n * one.length);
  for (let i = 0; i < n; i++) packed.set(one, i * one.length);
  const el = BigInt64Array.from(elos.map(x => BigInt(Math.round(x))));
  const out = await sess.run({
    tokens: new ort.Tensor("float32", packed, [n, 64, 96]),
    self_elo: new ort.Tensor("int64", el, [n]),
    oppo_elo: new ort.Tensor("int64", el.slice(), [n]),
  });
  const L = out.logits_move.data, D = L.length / n;
  const keys = legal.map(m => { const u = m.from + m.to + (m.promotion || ""); return { u, san: m.san, i: moveIndex(black ? mirrorUci(u) : u) }; });
  return elos.map((_, b) => {
    const l = keys.map(k => L[b * D + k.i]), mx = Math.max(...l);
    const e = l.map(x => Math.exp(x - mx)), s = e.reduce((a, x) => a + x, 0);
    return keys.map((k, j) => ({ uci: k.u, san: k.san, p: e[j] / s })).sort((a, b2) => b2.p - a.p);
  });
}

window.KFA_MAIA = { load, loaded, predict };
