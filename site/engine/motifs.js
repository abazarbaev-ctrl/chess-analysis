// Name the tactical idea behind a tactic: fork, pin, skewer, discovered attack, mate and so on.
// We look at the key moves of the winning line (the side that wins material plays
// moves 1, 3 and 5 of the line) and name the first pattern we recognise.
import { opp, rankOf, fileOf } from "./board.js";

export const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
export const SLIDERS = { b: [9, 7, -7, -9], r: [8, -8, 1, -1], q: [9, 7, -7, -9, 8, -8, 1, -1] };
const DF = { 9: 1, 7: -1, "-7": 1, "-9": -1, 8: 0, "-8": 0, 1: 1, "-1": -1 };
const DR = { 9: 1, 7: 1, "-7": -1, "-9": -1, 8: 1, "-8": -1, 1: 0, "-1": 0 };

export function ray(board, sq, d) {
  const out = [];
  let f = fileOf(sq) + DF[d], r = rankOf(sq) + DR[d];
  while (f >= 0 && f < 8 && r >= 0 && r < 8) {
    const s = r * 8 + f, p = board.pieceAt(s);
    if (p) { out.push([s, p]); if (out.length === 2) break; }
    f += DF[d]; r += DR[d];
  }
  return out;
}

export function targetWorth(board, sq, attackerVal, victim) {
  const p = board.pieceAt(sq);
  if (!p || p.c !== victim) return false;
  if (p.t === "k") return true;
  if (p.t === "p") return false;
  return VAL[p.t] > attackerVal || !board.attackers(victim, sq).length;
}

export function motifOfMove(board, move) {
  if (!board.has(move)) return null;
  const side = board.turn, them = opp(side);
  const from = sqI(move.slice(0, 2)), to = sqI(move.slice(2, 4));
  const mover = board.pieceAt(from), captured = board.pieceAt(to);
  const beforeAttacked = new Set();
  for (let s = 0; s < 64; s++) {
    const p = board.pieceAt(s);
    if (p && p.c === them && board.attackers(side, s).some(a => a !== from)) beforeAttacked.add(s);
  }
  const b = board.copy();
  b.push(move);
  if (b.isCheckmate()) {
    const k = b.king(them);
    const back = [0, 7].includes(rankOf(k)) && (mover.t === "r" || mover.t === "q") && rankOf(to) === rankOf(k);
    return back ? "back_rank" : "mate";
  }
  if (b.checkers().length >= 2) return "double_check";
  for (let s = 0; s < 64; s++) {
    const p = b.pieceAt(s);
    if (p && p.c === them && (p.t === "k" || VAL[p.t] >= 3)) {
      const nw = b.attackers(side, s).filter(a => a !== to);
      if (nw.length && !beforeAttacked.has(s) && (p.t === "k" || VAL[p.t] >= 5 || !b.attackers(them, s).length)) return "discovered";
    }
  }
  if (move.length > 4) return "promotion";
  const meVal = VAL[mover.t];
  const targets = b.attacks(to).filter(s => targetWorth(b, s, meVal, them));
  if (targets.length >= 2) return "fork";
  if (SLIDERS[mover.t]) {
    for (const d of SLIDERS[mover.t]) {
      const r = ray(b, to, d);
      if (r.length === 2 && r[0][1].c === them && r[1][1].c === them) {
        const front = r[0][1], back = r[1][1];
        if (back.t === "k" || (VAL[back.t] > VAL[front.t] && VAL[front.t] >= 3 && VAL[back.t] > meVal)) {
          if (front.t !== "k") return "pin";
        }
        if (front.t === "k" || (VAL[front.t] > VAL[back.t] && VAL[front.t] > meVal)) {
          if (back.t !== "p") return "skewer";
        }
      }
    }
  }
  if (captured && captured.c === them && (!board.attackers(them, to).length || VAL[captured.t] > meVal)) return "free_piece";
  return null;
}

export function motifOfLine(board, pv, mate = false, maxMoves = 3) {
  const b = board.copy();
  let found = null;
  const line = pv.slice(0, 2 * maxMoves);
  for (let k = 0; k < line.length; k++) {
    const mv = line[k];
    if (!b.has(mv)) break;
    if (k % 2 === 0) {
      const m = motifOfMove(b, mv);
      if (m && found == null) {
        found = m;
        if (m === "mate" || m === "back_rank") return m;
      }
    }
    b.push(mv);
    if (b.isCheckmate()) return "mate";
  }
  if (mate && !["fork", "pin", "skewer", "discovered", "double_check"].includes(found)) return "mate";
  return found || "combination";
}

function sqI(n) { return "abcdefgh".indexOf(n[0]) + 8 * (+n[1] - 1); }
