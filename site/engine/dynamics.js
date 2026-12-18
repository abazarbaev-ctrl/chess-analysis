// Patterns over a player's games for the "Dynamics" tab: the clock against the opponent,
// losses on time in won positions, blunders by move number and after a blunder,
// blunders by piece and what the opponent's best reply takes, and results after a win
// or a loss and by game in a session. Everything comes from the analysed plies and the
// clocks the sites publish; groups that are too small are marked, not hidden.
import { BLUNDER } from "./report.js";

const rnd = (x, n = 0) => { const k = 10 ** n; return Math.round(x * k) / k; };
const median = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const pct = (a, b) => (b ? rnd(100 * a / b, 1) : null);

// piece letters on the board from a FEN, a1 = 0 ... h8 = 63 (upper case white, lower case black)
function boardOf(fen) {
  const out = new Array(64).fill(null), rows = fen.split(" ")[0].split("/");
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r]) { if (/\d/.test(ch)) f += +ch; else { out[(7 - r) * 8 + f] = ch; f++; } }
  }
  return out;
}
const sqi = s => "abcdefgh".indexOf(s[0]) + 8 * (+s[1] - 1);

export const MIN_GROUP = 15; // fewer games than this in a group: shown, marked as a small sample

export function dynamics(player, items) {
  const me = player.toLowerCase();
  const games = [];
  for (const it of items) {
    const g = it.game, wl = g.white.toLowerCase(), bl = g.black.toLowerCase();
    if (wl !== me && bl !== me) continue;
    games.push(it);
  }
  games.sort((a, b) => (a.game.end_time || 0) - (b.game.end_time || 0));
  if (!games.length) return null;

  const bases = new Set(games.map(it => it.game.base || 0));
  const unit = bases.size === 1 && [...bases][0] > 0 ? "s" : "pct";
  const marks = [5, 10, 15, 20, 25, 30, 35, 40];
  const clk = Object.fromEntries(marks.map(m => [m, { me: [], opp: [] }]));
  let withClock = 0, troubleMe = 0, troubleOpp = 0;

  const flag = { lost: 0, winning: 0, equal: 0, losing: 0, won: 0, wins: 0, draws: 0, losses: 0 };
  const MB = [[1, 10], [11, 20], [21, 30], [31, 40], [41, 999]];
  const mb = MB.map(() => ({ me: 0, meB: 0, op: 0, opB: 0 }));
  let casN = 0, casB = 0, allN = 0, allB = 0;
  const PIECES = ["p", "n", "b", "r", "q", "k"];
  const pc = Object.fromEntries(PIECES.map(p => [p, { n: 0, b: 0 }]));
  const took = { p: 0, n: 0, b: 0, r: 0, q: 0, none: 0 };
  const results = [];

  for (const it of games) {
    const g = it.game, color = g.white.toLowerCase() === me ? "w" : "b";
    let score = { "1-0": 1, "0-1": 0 }[g.result]; if (score == null) score = 0.5;
    if (color === "b" && g.result !== "1/2-1/2") score = 1 - score;
    results.push({ score, end: g.end_time || 0, base: g.base || 0 });
    flag.wins += score === 1; flag.draws += score === 0.5; flag.losses += score === 0;

    // clocks: seconds left after each ply, as the sites publish them
    const cl = g.clk && g.clk.length === it.moves.length ? g.clk : null;
    if (cl && g.base) {
      withClock++;
      const scale = unit === "s" ? 1 : 100 / g.base;
      const myOff = color === "w" ? 0 : 1;
      for (const m of marks) {
        const pm = 2 * (m - 1) + myOff, po = 2 * (m - 1) + (1 - myOff);
        if (pm < cl.length) clk[m].me.push(cl[pm] * scale);
        if (po < cl.length) clk[m].opp.push(cl[po] * scale);
      }
      const lim = Math.max(10, g.base * 0.1);
      let tm = false, to = false;
      for (let i = 0; i < cl.length; i++) { if ((i % 2 === myOff) && cl[i] < lim) tm = true; if ((i % 2 !== myOff) && cl[i] < lim) to = true; }
      troubleMe += tm; troubleOpp += to;
    }

    // win chance at the flag, from the player's side, after their last move
    const mine = it.plies.filter(p => p.mover === color);
    if (g.termination === "timeout") {
      if (score === 0) {
        flag.lost++;
        const last = it.plies[it.plies.length - 1];
        const wp = last ? (last.mover === color ? last.wp_after : 100 - last.wp_after) : 50;
        if (wp >= 60) flag.winning++; else if (wp > 40) flag.equal++; else flag.losing++;
      } else if (score === 1) flag.won++;
    }

    const blunderAt = new Set();
    mine.forEach((p, k) => { if (p.loss >= BLUNDER) blunderAt.add(k); });
    mine.forEach((p, k) => {
      allN++; allB += p.loss >= BLUNDER;
      let after = false;
      for (let j = 1; j <= 3; j++) if (blunderAt.has(k - j)) after = true;
      if (after) { casN++; casB += p.loss >= BLUNDER; }
    });

    for (const p of it.plies) {
      const moveNo = Math.floor(p.i / 2) + 1, k = MB.findIndex(([lo, hi]) => moveNo >= lo && moveNo <= hi);
      const bad = p.loss >= BLUNDER;
      if (p.mover === color) { mb[k].me++; mb[k].meB += bad; } else { mb[k].op++; mb[k].opB += bad; }
      if (p.mover !== color || moveNo <= 10) continue;
      const before = boardOf(it.fens[p.i]), u = it.moves[p.i];
      const piece = (before[sqi(u.slice(0, 2))] || "").toLowerCase();
      if (!pc[piece]) continue;
      pc[piece].n++; pc[piece].b += bad;
      if (bad) {
        const rep = p.reply_pv && p.reply_pv[0];
        const t = rep ? (boardOf(it.fens[p.i + 1])[sqi(rep.slice(2, 4))] || "") : "";
        const tk = t.toLowerCase();
        if (tk && took[tk] != null) took[tk]++; else took.none++;
      }
    }
  }

  const clock = marks.map(m => ({ move: m, n: Math.min(clk[m].me.length, clk[m].opp.length),
    me: median(clk[m].me), opp: median(clk[m].opp) }))
    .filter(r => r.n >= Math.max(5, Math.ceil(withClock * 0.2)))
    .map(r => ({ ...r, me: rnd(r.me), opp: rnd(r.opp) }));

  const lab = ([lo, hi]) => (hi > 900 ? `${lo}+` : `${lo}-${hi}`);
  const moveRows = mb.map((d, k) => ({ b: lab(MB[k]), n: d.me, me: pct(d.meB, d.me), opp: pct(d.opB, d.op) })).filter(r => r.n >= 30);

  const pieceRows = PIECES.map(p => ({ p, n: pc[p].n, rate: pct(pc[p].b, pc[p].n) })).filter(r => r.n >= 20);

  // results: next game after a win or a loss, and by game number in a session
  const after = { win: [], loss: [], win2: [], loss2: [] };
  const sess = { "1": [], "2-3": [], "4-6": [], "7+": [] };
  let idx = 0;
  for (let k = 0; k < results.length; k++) {
    const r = results[k], p1 = results[k - 1], p2 = results[k - 2];
    const gap = p1 ? r.end - p1.end : Infinity;
    idx = gap <= 30 * 60 + 2 * r.base ? idx + 1 : 1;
    sess[idx === 1 ? "1" : idx <= 3 ? "2-3" : idx <= 6 ? "4-6" : "7+"].push(r.score);
    if (!p1 || gap > 3 * 3600) continue; // a different day of play: not "the next game"
    if (p1.score === 1) after.win.push(r.score);
    if (p1.score === 0) after.loss.push(r.score);
    if (p2 && r.end - p2.end <= 6 * 3600) {
      if (p1.score === 1 && p2.score === 1) after.win2.push(r.score);
      if (p1.score === 0 && p2.score === 0) after.loss2.push(r.score);
    }
  }
  const sc = a => ({ n: a.length, score: a.length ? rnd(100 * a.reduce((s, x) => s + x, 0) / a.length) : null });

  return {
    games: games.length, unit, base: unit === "s" ? [...bases][0] : null, with_clock: withClock,
    clock, trouble: { me: troubleMe, opp: troubleOpp, games: withClock },
    flag,
    moves: moveRows,
    cascade: { base: pct(allB, allN), after: pct(casB, casN), n_after: casN, n: allN },
    pieces: pieceRows, took, blunders: allB,
    after: Object.fromEntries(Object.entries(after).map(([k, v]) => [k, sc(v)])),
    session: Object.entries(sess).map(([k, v]) => ({ b: k, ...sc(v) })).filter(r => r.n),
    score: rnd(100 * (flag.wins + flag.draws / 2) / games.length),
  };
}
