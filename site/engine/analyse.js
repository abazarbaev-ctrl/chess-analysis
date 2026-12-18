// Engine analysis in the player's own browser.
// Pass 1: every position at a small node budget.
// Pass 2: positions before a move that lost >= 5 win% get a deeper search with two
// lines (best and second best), and the position after the move too.
// Several single-thread Stockfish workers run side by side, one game each.
import { Chess } from "../vendor/chess.js";
import { winPct, INACC } from "./report.js";

const PV_KEEP = 12;

export class Engine {
  // send(cmd) posts a UCI command; the owner calls onLine(line) for every line the engine prints
  constructor(send) { this.send = send; this.waiter = null; this.buf = null; this.mpv = 1; }
  onLine(line) {
    if (typeof line !== "string") return;
    if (this.waiter && this.waiter.until.test(line)) { const w = this.waiter; this.waiter = null; w.resolve(line); return; }
    if (this.buf && line.startsWith("info ") && line.includes(" pv ") && (line.includes(" score cp ") || line.includes(" score mate "))) {
      if (line.includes(" lowerbound") || line.includes(" upperbound")) return;
      const tok = line.split(" ");
      const k = tok.indexOf("multipv"), idx = k >= 0 ? +tok[k + 1] : 1;
      const s = tok.indexOf("score");
      let cp = +tok[s + 2];
      if (tok[s + 1] === "mate") cp = cp > 0 ? 1000 : -1000;
      const pv = tok.slice(tok.indexOf("pv") + 1).slice(0, PV_KEEP);
      this.buf[idx - 1] = [cp, pv];
    }
  }
  wait(until) { return new Promise(resolve => { this.waiter = { until, resolve }; }); }
  async init() {
    const ok = this.wait(/^uciok/); this.send("uci"); await ok;
    this.send("setoption name Hash value 16");
    const rd = this.wait(/^readyok/); this.send("isready"); await rd;
  }
  async newGame() { this.send("ucinewgame"); const rd = this.wait(/^readyok/); this.send("isready"); await rd; }
  async eval(fen, nodes, multipv = 1) {
    if (multipv !== this.mpv) { this.send(`setoption name MultiPV value ${multipv}`); this.mpv = multipv; }
    this.buf = [];
    const done = this.wait(/^bestmove/);
    this.send(`position fen ${fen}`);
    this.send(`go nodes ${nodes}`);
    await done;
    const out = this.buf.filter(Boolean);
    this.buf = null;
    return out.length ? out : [[0, []]];
  }
}

function terminal(c) {
  if (c.isCheckmate()) return [[-1000, []]];
  if (c.isStalemate() || c.isInsufficientMaterial()) return [[0, []]];
  return null;
}

// Replay the game and keep the FEN before every move and after the last one
export function replay(game) {
  const c = new Chess(), fens = [c.fen()], moves = [], over = [terminal(c)];
  for (const u of game.moves) {
    try { c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch (e) { break; }
    moves.push(u); fens.push(c.fen()); over.push(terminal(c));
  }
  return { fens, moves, over };
}

function finish(plies) {
  for (const p of plies) {
    p.wp_before = winPct(p.cp_before);
    p.wp_after = winPct(p.cp_after);
    p.loss = Math.max(0, p.wp_before - p.wp_after);
  }
  return plies;
}

// cached: plies saved earlier for the same game and budgets (skips the engine)
export async function analyseGame(game, eng, nodes1, nodes2, onPos, cached) {
  const { fens, moves, over } = replay(game);
  if (cached && cached.length === moves.length) {
    const plies = cached.map((d, i) => ({ ...d, i, mover: fens[i].split(" ")[1] }));
    return { game, fens, moves, plies: finish(plies), fromCache: true };
  }
  await eng.newGame();
  const ev = async (i, nodes, mpv) => over[i] || eng.eval(fens[i], nodes, mpv);
  const evals = [];
  for (let i = 0; i < fens.length; i++) { evals.push((await ev(i, nodes1, 1))[0]); if (onPos) onPos(1, i + 1, fens.length); }
  const plies = moves.map((mv, i) => ({ i, mover: fens[i].split(" ")[1], cp_before: evals[i][0], cp_after: -evals[i + 1][0],
    best_pv: evals[i][1], reply_pv: evals[i + 1][1], second_cp: null }));
  const costly = plies.filter(p => winPct(p.cp_before) - winPct(p.cp_after) >= INACC);
  for (let k = 0; k < costly.length; k++) {
    const p = costly[k];
    const deep = await ev(p.i, nodes2, 2);
    [p.cp_before, p.best_pv] = deep[0];
    p.second_cp = deep.length > 1 ? deep[1][0] : null;
    const after = (await ev(p.i + 1, nodes2, 1))[0];
    p.cp_after = -after[0]; p.reply_pv = after[1];
    if (p.cp_after > p.cp_before) p.cp_before = p.cp_after; // a played move can't beat the best one
    if (onPos) onPos(2, k + 1, costly.length);
  }
  return { game, fens, moves, plies: finish(plies), fromCache: false };
}

// what is worth saving to skip the engine next time
export function toCache(item) {
  return item.plies.map(p => ({ cp_before: p.cp_before, cp_after: p.cp_after, second_cp: p.second_cp, best_pv: p.best_pv, reply_pv: p.reply_pv }));
}

// Run games over a pool of engines; progress(fraction 0..1, gamesDone, gamesTotal)
export async function analyseAll(games, engines, { nodes1, nodes2, progress, getCache, putCache, signal }) {
  const n = games.length, frac = new Array(n).fill(0), out = new Array(n);
  let next = 0, done = 0;
  const report = () => progress && progress(frac.reduce((a, b) => a + b, 0) / Math.max(n, 1), done, n);
  async function worker(eng) {
    while (next < n) {
      if (signal && signal.aborted) return;
      const k = next++, g = games[k];
      const onPos = (pass, a, b) => { frac[k] = pass === 1 ? 0.7 * a / b : 0.7 + 0.3 * a / b; report(); };
      const item = await analyseGame(g, eng, nodes1, nodes2, onPos, getCache && getCache(g));
      if (!item.fromCache && putCache) putCache(g, toCache(item));
      out[k] = item; frac[k] = 1; done++; report();
    }
  }
  await Promise.all(engines.map(worker));
  if (signal && signal.aborted) throw new DOMException("aborted", "AbortError");
  return out;
}
