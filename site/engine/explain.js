// Plain-language reasons for a puzzle: why the best move is good and why the game
// move was a mistake. JavaScript port of the prototype's kfa/explain.py (same facts,
// same rules), so the live site and the prototype explain puzzles the same way.
//
// Stockfish gives only evaluations and lines. Here we replay those lines and read off
// concrete facts: which piece was left loose, which fork or mate the mistake allowed,
// how much material changes hands, what the best move wins, saves, threatens or
// prevents. Each fact is a small language-neutral object; i18n turns it into a sentence.
import { Chess } from "../vendor/chess.js";
import { Pos, sqIdx, sqName, opp } from "./board.js";
import { VAL, SLIDERS, ray, targetWorth } from "./motifs.js";

const LV = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const uciOf = m => m.from + m.to + (m.promotion || "");
const posAfter = (pos, uci) => { const c = pos.copy(); c.push(uci); return c; };

function mat(pos, c) {
  let s = 0;
  for (let i = 0; i < 64; i++) { const p = pos.pieceAt(i); if (p && p.c === c) s += LV[p.t]; }
  return s;
}

// SAN line to UCI moves, stopping at the first move that does not parse.
function parse(fen, sans) {
  const c = new Chess(fen), out = [];
  for (const s of sans || []) {
    let m = null;
    try { m = c.move(s); } catch (_) { m = null; }
    if (!m) break;
    out.push(uciOf(m));
  }
  return out;
}

// Material change for `color` along the line, and the ply of mate if any (1-based).
function run(pos, line, color) {
  const b = pos.copy();
  const start = mat(b, color) - mat(b, opp(color));
  for (let k = 0; k < line.length; k++) {
    if (!b.has(line[k])) break;
    b.push(line[k]);
    if (b.isCheckmate()) return [start, k + 1];
  }
  return [mat(b, color) - mat(b, opp(color)) - start, null];
}

// Can the side not owning sq win the piece on sq outright or with a cheaper piece?
function loose(b, sq, owner) {
  const p = b.pieceAt(sq);
  if (!p || p.t === "k") return false;
  const att = b.attackers(opp(owner), sq);
  if (!att.length) return false;
  if (!b.attackers(owner, sq).length) return true;
  return Math.min(...att.map(a => VAL[b.pieceAt(a).t])) < VAL[p.t];
}

// The moving piece of `uci` in `pos`, in words-friendly form: { mp: type, mf: from, mt: to }.
function mi(pos, uci) {
  const p = uci && pos.pieceAt(sqIdx(uci.slice(0, 2)));
  return p ? { mp: p.t, mf: uci.slice(0, 2), mt: uci.slice(2, 4) } : null;
}
// Cheapest piece of `by` attacking sq: { apc, asq }.
function attacker(pos, sq, by) {
  const a = pos.attackers(by, sq);
  if (!a.length) return null;
  a.sort((x, y) => VAL[pos.pieceAt(x).t] - VAL[pos.pieceAt(y).t]);
  return { apc: pos.pieceAt(a[0]).t, asq: sqName(a[0]) };
}

const isCapture = (b, uci) => !!b.pieceAt(sqIdx(uci.slice(2, 4))) && b.isCapture(uci);
const isEp = (b, uci) => b.isCapture(uci) && !b.pieceAt(sqIdx(uci.slice(2, 4)));

// What pattern `uci` makes in `board`, with the pieces involved, or null.
export function detail(board, uci) {
  if (!board.has(uci)) return null;
  const side = board.turn, them = opp(side);
  const from = sqIdx(uci.slice(0, 2)), to = sqIdx(uci.slice(2, 4));
  const mover = board.pieceAt(from);
  const before = new Set();
  for (let s = 0; s < 64; s++) {
    const p = board.pieceAt(s);
    if (p && p.c === them && board.attackers(side, s).some(a => a !== from)) before.add(s);
  }
  const b = posAfter(board, uci);
  if (b.isCheckmate()) return { t: "mate" };
  if (b.checkers().length >= 2) return { t: "double_check" };
  for (let s = 0; s < 64; s++) {
    const p = b.pieceAt(s);
    if (p && p.c === them && (p.t === "k" || VAL[p.t] >= 3) && !before.has(s)) {
      const nw = b.attackers(side, s).filter(a => a !== to);
      if (nw.length && (p.t === "k" || VAL[p.t] >= 5 || !b.attackers(them, s).length))
        return { t: "discovered", pc: b.pieceAt(nw[0]).t, sq: sqName(nw[0]), tg: p.t, tsq: sqName(s) };
    }
  }
  if (uci.length > 4) return { t: "promotion" };
  const meVal = VAL[mover.t];
  const targets = b.attacks(to).filter(s => targetWorth(b, s, meVal, them));
  if (targets.length >= 2) {
    targets.sort((x, y) => VAL[b.pieceAt(y).t] - VAL[b.pieceAt(x).t]);
    return { t: "fork", pc: mover.t, sq: sqName(to), tgs: targets.slice(0, 2).map(s => [b.pieceAt(s).t, sqName(s)]) };
  }
  if (SLIDERS[mover.t]) {
    for (const d of SLIDERS[mover.t]) {
      const r = ray(b, to, d);
      if (r.length === 2 && r[0][1].c === them && r[1][1].c === them) {
        const [[fs, front], [bs, back]] = r;
        const info = { pc: mover.t, sq: sqName(to), f: front.t, fsq: sqName(fs), bk: back.t, bsq: sqName(bs) };
        if (back.t === "k" || (VAL[back.t] > VAL[front.t] && VAL[front.t] >= 3 && VAL[back.t] > meVal)) {
          if (front.t !== "k") return { t: "pin", ...info };
        }
        if (front.t === "k" || (VAL[front.t] > VAL[back.t] && VAL[front.t] > meVal)) {
          if (back.t !== "p") return { t: "skewer", ...info };
        }
      }
    }
  }
  return null;
}

// Pawn move in front of the castled king.
function kingShield(board, uci, side) {
  const p = board.pieceAt(sqIdx(uci.slice(0, 2)));
  const k = board.king(side);
  if (!p || p.t !== "p" || k == null) return false;
  const kf = k & 7, kr = k >> 3, home = side === "w" ? 0 : 7;
  return kr === home && [0, 1, 2, 5, 6, 7].includes(kf) && Math.abs((sqIdx(uci.slice(0, 2)) & 7) - kf) <= 1;
}

// After our move, what would we take next if the opponent did nothing? (null move)
function threat(bAfter, side) {
  if (bAfter.checkers().length) return null;
  const parts = bAfter.fen().split(" ");
  parts[1] = side; parts[3] = "-";
  let b;
  try { b = new Pos(parts.join(" ")); } catch (_) { return null; }
  let best = null;
  for (const [mv, m] of b.legal()) {
    const c = posAfter(b, mv);
    if (c.isCheckmate()) return { k: "threat_mate", by: m.san, bm: mi(b, mv) };
    if (isCapture(b, mv)) {
      const victim = b.pieceAt(sqIdx(mv.slice(2, 4)));
      if (victim.t !== "p" && loose(b, sqIdx(mv.slice(2, 4)), opp(side))) {
        if (!best || VAL[victim.t] > best[0]) best = [VAL[victim.t], { k: "threat", pc: victim.t, sq: mv.slice(2, 4), ...mi(b, mv) }];
      }
    }
  }
  return best ? best[1] : null;
}

// Return { good: [...facts about the best move], bad: [...facts about the game move] }.
export function explain(e) {
  if (!e || !e.fen || !e.played_uci) return null;
  const b0 = new Pos(e.fen);
  const side = b0.turn;
  const played = e.played_uci;
  if (!b0.has(played)) return null;
  const b1 = posAfter(b0, played);
  const reply = parse(b1.fen(), e.reply_line);
  const best = parse(e.fen, e.best_line);
  const bad = [], good = [];
  const rm = reply.length ? mi(b1, reply[0]) : null; // the opponent's answer, in words

  // ---- why the game move was a mistake
  let threatMove = null;
  const [gainOpp, mateAt] = reply.length ? run(b1, reply, opp(side)) : [0, null];
  if (mateAt) {
    bad.push({ k: "mate_allowed", n: Math.floor((mateAt + 1) / 2), by: e.reply_line[0], bm: rm });
    threatMove = reply[0];
  } else if ((e.wp_after ?? 50) <= 3 && (e.tags || []).includes("mate")) {
    bad.push({ k: "mate_attack", by: reply.length ? e.reply_line[0] : null, bm: rm });
    threatMove = reply.length ? reply[0] : null;
  }
  if (reply.length && !bad.length) {
    const r = reply[0], rto = sqIdx(r.slice(2, 4));
    const victim = isCapture(b1, r) ? b1.pieceAt(rto) : null;
    if (victim && victim.c === side && victim.t !== "p" && loose(b1, rto, side) && gainOpp >= 2) {
      let k;
      const was = b0.pieceAt(rto);
      if (r.slice(2, 4) === played.slice(2, 4)) k = "moved_into";
      else if (was && was.t === victim.t && was.c === victim.c && loose(b0, rto, side)) k = "still_loose";
      else k = "left_loose";
      bad.push({ k, pc: victim.t, sq: r.slice(2, 4), by: e.reply_line[0], bm: rm, def: b1.attackers(side, rto).length > 0 });
      threatMove = r;
    } else {
      for (const k of [0, 2]) {
        if (k >= reply.length) break;
        const bb = b1.copy();
        for (const mv of reply.slice(0, k)) bb.push(mv);
        const d = detail(bb, reply[k]);
        if (d && d.t !== "mate") {
          const { t, ...rest } = d;
          bad.push({ ...rest, k: "opp_" + t, by: bb.san(reply[k]), bm: mi(bb, reply[k]), late: k > 0 });
          threatMove = reply[0];
          break;
        }
      }
    }
  }
  if (reply.length && gainOpp >= 1 && !bad.some(f => f.k.startsWith("mate"))) {
    if (bad.length && ["moved_into", "left_loose", "still_loose"].includes(bad[0].k) && gainOpp < LV[bad[0].pc] + 3) {
      // the sentence about the piece already says it
    } else {
      bad.push({ k: "loses_mat", n: gainOpp });
      threatMove = threatMove || reply[0];
    }
  }
  if (!bad.length) {
    if (kingShield(b0, played, side)) bad.push({ k: "king_shield" });
    if (reply.length && b1.givesCheck(reply[0])) bad.push({ k: "opp_check", by: e.reply_line[0], bm: rm });
    else if (e.cat === "missed_tactic" && best.length) bad.push({ k: "missed_chance" });
    if (!bad.length) bad.push({ k: "positional", by: reply.length ? e.reply_line[0] : null, bm: rm });
  }

  // ---- why the best move is better
  if (best.length) {
    const bm = best[0];
    const [gainMe, mateMe] = run(b0, best, side);
    if (mateMe) good.push({ k: "mates", n: Math.floor((mateMe + 1) / 2) });
    else {
      const d = detail(b0, bm);
      if (d && d.t !== "mate") { const { t, ...rest } = d; good.push({ ...rest, k: t }); }
      const cap = isCapture(b0, bm) && !isEp(b0, bm) ? b0.pieceAt(sqIdx(bm.slice(2, 4))) : null;
      if (cap && gainMe >= 1) {
        const w = { k: "wins", pc: cap.t, sq: bm.slice(2, 4), ...mi(b0, bm) };
        const big = (cap.t === "r" || cap.t === "q") && !(good.length && ["fork", "double_check"].includes(good[0].k));
        if (big) good.unshift(w); else good.push(w);
      } else if (gainMe >= 2) good.push({ k: "wins_mat", n: gainMe });
      const fromSq = sqIdx(bm.slice(0, 2)), toSq = sqIdx(bm.slice(2, 4));
      const bb = posAfter(b0, bm);
      if (good.length < 2 && loose(b0, fromSq, side) && b0.pieceAt(fromSq).t !== "p" && !loose(bb, toSq, side))
      {
        const at = attacker(b0, fromSq, opp(side)) || {};
        const w = good.find(f => f.k === "wins" && f.sq === at.asq);
        if (w) w.att = true; // the move takes the very piece that attacked it
        else good.push({ k: "saves", pc: b0.pieceAt(fromSq).t, sq: bm.slice(0, 2), to: bm.slice(2, 4), ...at, took: at.asq === bm.slice(2, 4) });
      }
      if (good.length < 2 && threatMove != null && bad.length && !["positional", "missed_chance", "moved_into"].includes(bad[0].k)) {
        const ok = bb.has(threatMove);
        const still = ok && (run(bb, [threatMove], opp(side))[0] >= 2 || posAfter(bb, threatMove).isCheckmate()
          || (["moved_into", "left_loose", "still_loose"].includes(bad[0].k) && isCapture(bb, threatMove)
            && loose(bb, sqIdx(threatMove.slice(2, 4)), side)));
        if (!still) good.push({ k: "prevents", by: e.reply_line[0], bm: rm });
      }
      if (good.length < 2 && !good.some(f => ["fork", "pin", "skewer", "discovered", "double_check"].includes(f.k))) {
        const t = threat(bb, side);
        if (t) good.push(t);
      }
    }
    if (!good.length) good.push({ k: "keeps", wp: Math.round(e.wp_before ?? 50) });
    if (b0.givesCheck(bm)) good[0].chk = true;
  }
  return { good: good.slice(0, 2), bad: bad.slice(0, 2) };
}
