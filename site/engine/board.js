// Position helper on top of chess.js, with the few extra queries the report needs
// (attacks from a square, attackers of a square, material). Squares are numbered
// a1 = 0, b1 = 1, ..., h8 = 63. Moves are UCI strings such as "e2e4" or "e7e8q".
import { Chess } from "../vendor/chess.js";

export const FILES = "abcdefgh";
export const sqName = s => FILES[s & 7] + ((s >> 3) + 1);
export const sqIdx = n => FILES.indexOf(n[0]) + 8 * (+n[1] - 1);
export const fileOf = s => s & 7;
export const rankOf = s => s >> 3;
export const opp = c => (c === "w" ? "b" : "w");

const KN = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KG = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const DIAG = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
const ORTH = [[0, 1], [0, -1], [1, 0], [-1, 0]];

export class Pos {
  constructor(fen) {
    this.c = new Chess(fen);
    this._sync();
  }
  _sync() {
    const mb = new Array(64).fill(null);
    const b = this.c.board();
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const p = b[r][f];
      if (p) mb[(7 - r) * 8 + f] = { t: p.type, c: p.color };
    }
    this.mb = mb;
    this._legal = null;
  }
  get turn() { return this.c.turn(); }
  fen() { return this.c.fen(); }
  copy() { return new Pos(this.c.fen()); }
  pieceAt(s) { return this.mb[s]; }
  legal() {
    if (!this._legal) {
      this._legal = new Map();
      for (const m of this.c.moves({ verbose: true })) this._legal.set(m.from + m.to + (m.promotion || ""), m);
    }
    return this._legal;
  }
  has(uci) { return !!uci && this.legal().has(uci); }
  isCapture(uci) { const m = this.legal().get(uci); return !!m && (m.flags.includes("c") || m.flags.includes("e")); }
  givesCheck(uci) { const m = this.legal().get(uci); return !!m && /[+#]/.test(m.san); }
  san(uci) { const m = this.legal().get(uci); return m ? m.san : null; }
  push(uci) {
    const m = this.legal().get(uci);
    if (!m) throw new Error("illegal move " + uci);
    this.c.move({ from: m.from, to: m.to, promotion: m.promotion });
    this._sync();
  }
  isCheckmate() { return this.c.isCheckmate(); }
  isStalemate() { return this.c.isStalemate(); }
  isInsufficient() { return this.c.isInsufficientMaterial(); }
  king(color) { for (let s = 0; s < 64; s++) { const p = this.mb[s]; if (p && p.t === "k" && p.c === color) return s; } return null; }
  count(type, color) { let n = 0; for (const p of this.mb) if (p && p.t === type && p.c === color) n++; return n; }
  // squares attacked by the piece on s (sliders stop at, and include, the first piece met)
  attacks(s) {
    const p = this.mb[s]; if (!p) return [];
    const f0 = s & 7, r0 = s >> 3, out = [];
    const add = (df, dr) => { const f = f0 + df, r = r0 + dr; if (f >= 0 && f < 8 && r >= 0 && r < 8) out.push(r * 8 + f); };
    const slide = dirs => { for (const [df, dr] of dirs) { let f = f0 + df, r = r0 + dr; while (f >= 0 && f < 8 && r >= 0 && r < 8) { const q = r * 8 + f; out.push(q); if (this.mb[q]) break; f += df; r += dr; } } };
    switch (p.t) {
      case "p": { const d = p.c === "w" ? 1 : -1; add(-1, d); add(1, d); break; }
      case "n": KN.forEach(([a, b]) => add(a, b)); break;
      case "k": KG.forEach(([a, b]) => add(a, b)); break;
      case "b": slide(DIAG); break;
      case "r": slide(ORTH); break;
      case "q": slide(DIAG); slide(ORTH); break;
    }
    return out;
  }
  attackers(color, sq) {
    const out = [];
    for (let s = 0; s < 64; s++) { const p = this.mb[s]; if (p && p.c === color && this.attacks(s).includes(sq)) out.push(s); }
    return out;
  }
  checkers() { const k = this.king(this.turn); return k == null ? [] : this.attackers(opp(this.turn), k); }
}
