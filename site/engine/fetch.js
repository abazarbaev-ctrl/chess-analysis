// Load a player's recent public games from Chess.com or Lichess into one shape:
//   id, source, url, white, black, welo, belo, result ("1-0"/"0-1"/"1/2-1/2"),
//   termination ("timeout", "checkmated", "resigned", "abandoned", "draw", ...),
//   time_class, base (s), inc (s), end_time (unix s), eco, opening, moves (UCI), clk (s left after each ply or [])
// Only public read-only endpoints are used, one request at a time, as Chess.com's published-data API asks.
import { Chess } from "../vendor/chess.js";

export class FetchError extends Error { constructor(code, detail) { super(code); this.code = code; this.detail = detail; } }

async function getJSON(url, signal) {
  let r;
  try { r = await fetch(url, { signal, headers: { Accept: "application/json" } }); }
  catch (e) { if (e.name === "AbortError") throw e; throw new FetchError("network"); }
  if (r.status === 404) throw new FetchError("not_found");
  if (r.status === 429) throw new FetchError("busy");
  if (!r.ok) throw new FetchError("http", r.status);
  return r.json();
}

// Chess.com's compact move encoding (TCN), two characters per move
const TCN = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?{~}(^)[_]@#$,./&-*++=";
const sq = i => "abcdefgh"[i % 8] + (Math.floor(i / 8) + 1);
export function decodeTcn(tcn) {
  const out = [];
  for (let i = 0; i + 1 < tcn.length; i += 2) {
    const a = TCN.indexOf(tcn[i]);
    let b = TCN.indexOf(tcn[i + 1]), promo = "";
    if (a < 0 || b < 0 || a > 75) return null;
    if (b > 63) { promo = "qnrbkp"[Math.floor((b - 64) / 3)]; b = a + (a < 16 ? -8 : 8) + ((b - 1) % 3) - 1; }
    out.push(sq(a) + sq(b) + promo);
  }
  return out;
}

const CLK = /\[%clk (\d+):(\d+):(\d+(?:\.\d+)?)\]/g;
function clocksFromPgn(pgn) {
  const out = [];
  for (const m of (pgn || "").matchAll(CLK)) out.push(+m[1] * 3600 + +m[2] * 60 + +m[3]);
  return out;
}
const header = (pgn, k) => { const m = (pgn || "").match(new RegExp(`\\[${k} "([^"]*)"\\]`)); return m ? m[1] : null; };

function sanMovesFromPgn(pgn) {
  const body = (pgn || "").replace(/\[[^\]]*\]\s*/g, "").replace(/\{[^}]*\}/g, " ").replace(/\d+\.(\.\.)?/g, " ");
  return body.split(/\s+/).filter(x => x && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(x));
}
function sanToUci(sans) {
  const c = new Chess(), out = [];
  for (const s of sans) { let m; try { m = c.move(s); } catch (e) { return null; } out.push(m.from + m.to + (m.promotion || "")); }
  return out;
}
function legalOrNull(uci) {
  const c = new Chess();
  for (const u of uci) { try { c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch (e) { return false; } }
  return true;
}

function parseTc(tc) {
  if (!tc || tc === "-") return [0, 0];
  if (tc.includes("/")) return [+tc.split("/")[1], 0];
  if (tc.includes("+")) { const [b, i] = tc.split("+"); return [Math.floor(+b), Math.floor(+i)]; }
  return [Math.floor(+tc), 0];
}
const CC_TERM = ["timeout", "checkmated", "resigned", "abandoned", "stalemate", "insufficient", "repetition", "agreed", "50move", "timevsinsufficient"];

export function normaliseChesscom(g) {
  let moves = g.tcn ? decodeTcn(g.tcn) : null;
  if (!moves || !legalOrNull(moves)) moves = sanToUci(sanMovesFromPgn(g.pgn));
  if (!moves) return null;
  let clk = clocksFromPgn(g.pgn);
  const [base, inc] = parseTc(g.time_control);
  const w = g.white || {}, b = g.black || {};
  const result = w.result === "win" ? "1-0" : b.result === "win" ? "0-1" : "1/2-1/2";
  const term = CC_TERM.find(x => x === w.result || x === b.result) || "other";
  const gid = String((g.url || "").split("/").pop() || g.uuid || "");
  const ecoUrl = header(g.pgn, "ECOUrl") || (typeof g.eco === "string" && g.eco.startsWith("http") ? g.eco : "");
  return {
    id: gid, source: "chess.com", url: g.url || null,
    white: w.username || "?", black: b.username || "?", welo: w.rating ?? null, belo: b.rating ?? null,
    result, termination: term, time_class: g.time_class, base, inc, end_time: g.end_time || null,
    eco: header(g.pgn, "ECO"), opening: ecoUrl ? decodeURIComponent(ecoUrl.split("/").pop()).replace(/-/g, " ") : "",
    moves, clk: clk.length === moves.length ? clk : [],
  };
}

// Chess.com: newest months first, one request at a time, until we have enough games
export async function fetchChesscom(username, max, types, { signal, onStatus } = {}) {
  const u = encodeURIComponent(username.trim().toLowerCase());
  const { archives } = await getJSON(`https://api.chess.com/pub/player/${u}/games/archives`, signal);
  let raw = [];
  const months = (archives || []).slice(-12).reverse();
  for (let k = 0; k < months.length; k++) {
    if (onStatus) onStatus({ step: "fetch", found: raw.length, months: k });
    const data = await getJSON(months[k], signal);
    const keep = (data.games || []).filter(g => g.rules === "chess" && types.includes(g.time_class));
    raw = keep.concat(raw);
    if (raw.length >= max) break;
    await new Promise(r => setTimeout(r, 300));
  }
  raw.sort((a, b) => (a.end_time || 0) - (b.end_time || 0));
  return raw.slice(-max).map(normaliseChesscom).filter(Boolean);
}

const LI_TERM = { outoftime: "timeout", mate: "checkmated", resign: "resigned", timeout: "abandoned", draw: "draw", stalemate: "draw" };
const LI_PERF = { bullet: ["bullet"], blitz: ["blitz"], rapid: ["rapid", "classical"] };

export function normaliseLichess(g) {
  if (g.variant !== "standard" || !g.moves || ["aborted", "noStart", "created", "started"].includes(g.status)) return null;
  const moves = sanToUci(g.moves.split(" "));
  if (!moves) return null;
  const name = p => (p.user && p.user.name) || (p.aiLevel ? `Stockfish ${p.aiLevel}` : "?");
  const base = g.clock ? g.clock.initial : 0, inc = g.clock ? g.clock.increment : 0;
  const clk = Array.isArray(g.clocks) ? g.clocks.map(x => x / 100) : [];
  const speed = g.speed === "ultraBullet" ? "bullet" : g.speed;
  return {
    id: g.id, source: "lichess", url: `https://lichess.org/${g.id}`,
    white: name(g.players.white), black: name(g.players.black),
    welo: g.players.white.rating ?? null, belo: g.players.black.rating ?? null,
    result: g.winner === "white" ? "1-0" : g.winner === "black" ? "0-1" : "1/2-1/2",
    termination: LI_TERM[g.status] || "other", time_class: speed, base, inc,
    end_time: Math.round((g.lastMoveAt || g.createdAt) / 1000),
    eco: g.opening ? g.opening.eco : null, opening: g.opening ? g.opening.name.replace(/[:,]/g, "") : "",
    moves, clk: clk.length === moves.length ? clk : [],
  };
}

// Lichess: one streaming request in NDJSON, newest first
export async function fetchLichess(username, max, types, { signal, onStatus } = {}) {
  const u = encodeURIComponent(username.trim());
  const perf = types.flatMap(t => LI_PERF[t] || []).join(",");
  if (onStatus) onStatus({ step: "fetch", found: 0 });
  let r;
  try {
    r = await fetch(`https://lichess.org/api/games/user/${u}?max=${max}&perfType=${perf}&clocks=true&opening=true&moves=true`,
      { signal, headers: { Accept: "application/x-ndjson" } });
  } catch (e) { if (e.name === "AbortError") throw e; throw new FetchError("network"); }
  if (r.status === 404) throw new FetchError("not_found");
  if (r.status === 429) throw new FetchError("busy");
  if (!r.ok) throw new FetchError("http", r.status);
  const text = await r.text();
  const games = text.split("\n").filter(l => l.trim()).map(l => { try { return normaliseLichess(JSON.parse(l)); } catch (e) { return null; } }).filter(Boolean);
  games.sort((a, b) => (a.end_time || 0) - (b.end_time || 0));
  return games;
}
