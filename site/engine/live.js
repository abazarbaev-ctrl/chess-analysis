// Live analysis: fetch a player's recent public games, run Stockfish in the browser,
// build the same report the prototype shows. Exposed to app.js as window.KFA_LIVE.
import { fetchChesscom, fetchLichess, FetchError } from "./fetch.js";
import { Engine, analyseAll } from "./analyse.js";
import { build } from "./report.js";
import { explain } from "./explain.js";
import { Chess } from "../vendor/chess.js";
import { winPct } from "./report.js";
import "./maia.js";

const SF_URL = new URL("../vendor/stockfish-19-lite-single.js", import.meta.url);
const VERSION = 1; // bump when the analysis rules change, so old cached evaluations are ignored

export function budget() {
  const ua = navigator.userAgent || "";
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 900);
  const cores = navigator.hardwareConcurrency || 2;
  const workers = Math.max(1, Math.min(mobile ? 3 : 4, cores - 1));
  return mobile ? { mobile, workers, nodes1: 30000, nodes2: 120000 } : { mobile, workers, nodes1: 60000, nodes2: 250000 };
}

function startEngine() {
  return new Promise((resolve, reject) => {
    let w;
    try { w = new Worker(SF_URL); } catch (e) { reject(new FetchError("engine")); return; }
    const eng = new Engine(cmd => w.postMessage(cmd));
    eng.worker = w;
    w.onmessage = e => eng.onLine(e.data);
    w.onerror = () => reject(new FetchError("engine"));
    const timer = setTimeout(() => reject(new FetchError("engine")), 30000);
    eng.init().then(() => { clearTimeout(timer); resolve(eng); }, reject);
  });
}

// ---- cache of finished evaluations, so a second run on the same games is instant ----
const ckey = (g, b) => `kfa:ev${VERSION}:${g.source}:${g.id}:${b.nodes1}:${b.nodes2}`;
function cacheGet(g, b) { try { const s = localStorage.getItem(ckey(g, b)); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
function cachePut(g, b, v) {
  const k = ckey(g, b), s = JSON.stringify(v);
  try { localStorage.setItem(k, s); } catch (e) {
    try { // storage full: drop old evaluations and try once more
      Object.keys(localStorage).filter(x => x.startsWith("kfa:ev")).slice(0, 40).forEach(x => localStorage.removeItem(x));
      localStorage.setItem(k, s);
    } catch (e2) { /* the run still works without the cache */ }
  }
}
export function saveLast(data) { try { localStorage.setItem("kfa:last", JSON.stringify(data)); } catch (e) {} }
export function loadLast() { try { const s = localStorage.getItem("kfa:last"); return s ? JSON.parse(s) : null; } catch (e) { return null; } }

const TC_OF = { bullet: "bullet", blitz: "blitz", rapid: "rapid", classical: "rapid" };

// opts: { site: "chesscom"|"lichess", username, count, types:[...], signal, onStage(stage, info), onProgress(info) }
export async function run({ site, username, count, types, signal, onStage, onProgress }) {
  const b = budget();
  const t0 = Date.now();
  onStage && onStage("fetch", {});
  const fetcher = site === "lichess" ? fetchLichess : fetchChesscom;
  let games = await fetcher(username, count, types, { signal, onStatus: info => onStage && onStage("fetch", info) });
  games = games.filter(g => g.moves.length >= 4).slice(-count);
  if (!games.length) throw new FetchError("no_games");

  // the player's name as the site spells it
  const me = username.trim().toLowerCase();
  const g0 = games[games.length - 1];
  const player = g0.white.toLowerCase() === me ? g0.white : g0.black.toLowerCase() === me ? g0.black : username.trim();

  const todo = games.filter(g => !cacheGet(g, b)).length;
  onStage && onStage("engine", { games: games.length, todo });
  const engines = [];
  try {
    const n = Math.max(1, Math.min(b.workers, todo || 1));
    for (let i = 0; i < n; i++) engines.push(await startEngine());
    const tA = Date.now();
    onStage && onStage("analyse", { games: games.length, workers: engines.length });
    const stop = new Promise((_, rej) => signal && signal.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError"))));
    const items = await Promise.race([stop, analyseAll(games, engines, {
      nodes1: b.nodes1, nodes2: b.nodes2, signal,
      getCache: g => cacheGet(g, b), putCache: (g, v) => cachePut(g, b, v),
      progress: (frac, done, total) => {
        const el = (Date.now() - tA) / 1000;
        const eta = frac > 0.03 ? Math.max(0, el / frac - el) : null;
        onProgress && onProgress({ frac, done, total, eta });
      },
    })]);
    onStage && onStage("report", {});
    const meta = { engine: "Stockfish 19 (lite, in browser)", nodes1: b.nodes1, nodes2: b.nodes2, seconds: Math.round((Date.now() - t0) / 1000),
      threads: engines.length, site, source: site === "lichess" ? "Lichess" : "Chess.com", made: new Date().toISOString() };
    const groups = {};
    for (const it of items) { const k = TC_OF[it.game.time_class] || "rapid"; (groups[k] = groups[k] || []).push(it); }
    const reports = {};
    for (const k of ["bullet", "blitz", "rapid"]) if (groups[k]) reports[k] = build(player, groups[k], meta);
    if (Object.keys(reports).length > 1) reports.all = build(player, items, meta);
    for (const k of Object.keys(reports)) {
      const r = reports[k];
      if (!r.summary || !r.summary.games) { delete reports[k]; continue; }
      delete r.mistakes; // only needed while building; keeps the saved report small
      for (const g of r.games || []) delete g.cats;
    }
    if (!Object.keys(reports).length) throw new FetchError("no_games");
    const out = { player, site, reports, made: meta.made };
    saveLast(out);
    return out;
  } finally {
    for (const e of engines) { try { e.send("quit"); e.worker.terminate(); } catch (x) {} }
  }
}

window.KFA_LIVE = { run, budget, loadLast, FetchError };
window.KFA_EXPLAIN = explain;
// Positions along a line of SAN moves, for playing it on the puzzle board.
window.KFA_LINE = (fen, sans) => {
  const out = [{ fen, from: null, to: null, san: null }];
  try {
    const c = new Chess(fen);
    for (const san of sans) {
      const m = c.move(san);
      const rook = m.isKingsideCastle() ? [m.color === "w" ? "h1" : "h8", m.color === "w" ? "f1" : "f8"] : m.isQueensideCastle() ? [m.color === "w" ? "a1" : "a8", m.color === "w" ? "d1" : "d8"] : null;
      out.push({ fen: c.fen(), from: m.from, to: m.to, san: m.san, rook });
    }
  } catch (e) {}
  return out;
};

// One engine kept for single questions from the puzzle board, such as how good the move
// players at some rating make is. Returns the win chance (0..100) for the side to move
// in `fen` before the move, after `uci`, and the reply line in SAN.
let solo = null;
window.KFA_EVAL_MOVE = async (fen, uci) => {
  if (!solo) solo = startEngine().catch(e => { solo = null; throw e; });
  const eng = await solo;
  const c = new Chess(fen);
  const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  if (c.isCheckmate()) return { wp: 100, reply: [], san: m.san };
  if (c.isStalemate() || c.isInsufficientMaterial() || c.isThreefoldRepetition()) return { wp: 50, reply: [], san: m.san };
  const [cp, pv] = (await eng.eval(c.fen(), budget().nodes2, 1))[0];
  const reply = [];
  for (const u of pv.slice(0, 4)) { try { reply.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch (e) { break; } }
  return { wp: winPct(-cp), reply, san: m.san };
};
window.dispatchEvent(new Event("kfa-live-ready"));
