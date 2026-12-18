// Turn engine output into a player report (language-neutral JSON).
// Same rules as the federation prototype's Python engine: Lichess win% model,
// costly move from 5 win% lost, mistake from 10, blunder from 15, mistakes sorted
// by type and tactic motif, strengths measured against the same opponents.
import { Pos, opp, sqIdx } from "./board.js";
import { motifOfLine } from "./motifs.js";
import { dynamics } from "./dynamics.js";

export const INACC = 5, MISTAKE = 10, BLUNDER = 15;
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const CATS = ["hanging", "allowed_tactic", "missed_tactic", "opening", "strategy", "endgame"];
const BUCKET = { hanging: "tactics", allowed_tactic: "tactics", missed_tactic: "tactics", opening: "openings", strategy: "strategy", endgame: "endgames" };

const rnd = (x, n = 0) => { const k = 10 ** n; return Math.round(x * k) / k; };
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
const sum = a => a.reduce((s, x) => s + x, 0);
const isoOf = t => (t ? new Date(t * 1000).toISOString() : null);

export function winPct(cp) {
  cp = Math.max(-1000, Math.min(1000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}
export function moveAccuracy(loss) {
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * Math.max(0, loss)) - 3.1669));
}
function material(b, color) { let n = 0; for (const p of b.mb) if (p && p.c === color) n += VAL[p.t]; return n; }
function nonPawnMaterial(b) { let n = 0; for (const p of b.mb) if (p && p.t !== "p" && p.t !== "k") n += VAL[p.t]; return n; }
export function phaseOf(b, ply) {
  const npm = nonPawnMaterial(b);
  if (npm <= 26 || (!b.count("q", "w") && !b.count("q", "b") && npm <= 30)) return "endgame";
  if (ply < 24) return "opening";
  return "middlegame";
}

function lineGain(board, pv, color, maxPlies = 6) {
  const b = board.copy();
  const start = material(b, color) - material(b, opp(color));
  let bal = start;
  for (let k = 0; k < pv.length; k++) {
    const mv = pv[k];
    if (!b.has(mv)) break;
    if (k >= maxPlies && !b.isCapture(mv)) break;
    b.push(mv);
    bal = material(b, color) - material(b, opp(color));
    if (b.isCheckmate()) return b.turn !== color ? 99 : -99;
  }
  return bal - start;
}

function isFork(b, sq, victim) {
  const attacker = b.pieceAt(sq);
  if (!attacker) return false;
  let targets = 0;
  for (const t of b.attacks(sq)) {
    const p = b.pieceAt(t);
    if (p && p.c === victim && (p.t === "k" || VAL[p.t] >= 3)
      && (p.t === "k" || VAL[p.t] >= VAL[attacker.t] || !b.attackers(victim, t).length)) targets++;
  }
  return targets >= 2;
}

function classify(b0, b1, move, p, ply) {
  const mover = b0.turn, tags = [], reply = p.reply_pv;
  let cat = null, sub = null;
  const r = reply.length ? reply[0] : null;
  if (r) {
    if (b1.has(r) && b1.isCapture(r)) {
      const to = sqIdx(r.slice(2, 4)), victim = b1.pieceAt(to);
      if (victim && victim.c === mover && VAL[victim.t] >= 3) {
        const defenders = b1.attackers(mover, to);
        const cheaper = VAL[b1.pieceAt(sqIdx(r.slice(0, 2))).t] < VAL[victim.t];
        if ((!defenders.length || cheaper) && lineGain(b1, reply, opp(mover)) >= 2) {
          cat = "hanging";
          if (r.slice(2, 4) === move.slice(2, 4)) tags.push("moved_into_attack");
        }
      }
    }
  }
  if (cat == null && p.loss >= MISTAKE) {
    const gain = lineGain(b1, reply, opp(mover));
    const forcing = !!r && b1.has(r) && (b1.isCapture(r) || b1.givesCheck(r));
    if (p.cp_after <= -1000) { cat = "allowed_tactic"; sub = "mate"; }
    else if (gain >= 2 || (forcing && gain >= 1)) {
      cat = "allowed_tactic"; sub = "combo";
      if (r && b1.has(r)) {
        const b2 = b1.copy(); b2.push(r);
        if (isFork(b2, sqIdx(r.slice(2, 4)), mover)) sub = "fork";
      }
    }
    if (cat) tags.push(sub);
  }
  if (cat == null && p.loss >= MISTAKE && p.best_pv.length) {
    if (p.cp_before >= 1000) { cat = "missed_tactic"; tags.push("mate"); }
    else if (lineGain(b0, p.best_pv, mover) >= 2 && lineGain(b0, [move].concat(reply), mover) < 2) cat = "missed_tactic";
    else {
      const bm = p.best_pv[0];
      const only = p.second_cp != null && winPct(p.cp_before) - winPct(p.second_cp) >= MISTAKE;
      if (b0.has(bm) && (b0.isCapture(bm) || b0.givesCheck(bm)) && only) cat = "missed_tactic";
    }
  }
  let motif = null;
  if (cat === "hanging") motif = "hanging";
  else if (cat === "allowed_tactic") motif = motifOfLine(b1, reply, p.cp_after <= -1000);
  else if (cat === "missed_tactic") motif = motifOfLine(b0, p.best_pv, p.cp_before >= 1000);
  if (cat == null) { const ph = phaseOf(b0, ply); cat = ph === "endgame" ? "endgame" : ph === "opening" ? "opening" : "strategy"; }
  return [cat, tags, motif];
}

function sanLine(board, pv, n = 4) {
  const b = board.copy(), out = [];
  for (const mv of pv.slice(0, n)) { if (!b.has(mv)) break; out.push(b.san(mv)); b.push(mv); }
  return out;
}

export function gameAccuracy(losses) {
  if (!losses.length) return null;
  const accs = losses.map(moveAccuracy);
  const m = mean(accs), harm = accs.length / sum(accs.map(a => 1 / Math.max(a, 1)));
  return rnd((m + harm) / 2, 1);
}

// small seeded generator so that the same games always give the same intervals
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function bootstrapDiff(a, b, n = 2000, seed = 7) {
  const R = rng(seed), L = a.length, diffs = [];
  if (!L) return [0, 0];
  for (let k = 0; k < n; k++) {
    let sa = 0, sb = 0;
    for (let j = 0; j < L; j++) { const i = Math.floor(R() * L); sa += a[i]; sb += b[i]; }
    diffs.push(sa / L - sb / L);
  }
  diffs.sort((x, y) => x - y);
  return [diffs[Math.floor(0.025 * n)], diffs[Math.floor(0.975 * n)]];
}

// A game as analysed: { game, fens: [fen before ply 0 .. fen after last ply], moves: [uci], plies: [...] }
export function build(player, items, meta) {
  const me = player.toLowerCase();
  const perGame = [], movesOut = [], mistakes = [], oppRates = [], myRates = [];
  for (const { game: g, fens, moves, plies } of items) {
    const wl = g.white.toLowerCase(), bl = g.black.toLowerCase();
    if (wl !== me && bl !== me) continue;
    const color = wl === me ? "w" : "b";
    let score = { "1-0": 1, "0-1": 0 }[g.result]; if (score == null) score = 0.5;
    if (color === "b") score = g.result !== "1/2-1/2" ? 1 - score : 0.5;
    const clk = g.clk.length === moves.length ? g.clk : [];
    const base = g.base, inc = g.inc;
    const mk = () => ({ n: 0, loss: [], cats: Object.fromEntries(CATS.map(c => [c, 0])), costly: 0, mist: 0, blund: 0 });
    const mine = mk(), op = mk(), wpTrack = [];
    const boards = fens.map(f => new Pos(f));
    for (const p of plies) {
      const i = p.i, who = p.mover === color ? mine : op;
      who.n++; who.loss.push(p.loss);
      let spent = null, clockBefore = null;
      if (clk.length) {
        const prev = i >= 2 ? clk[i - 2] : base;
        clockBefore = prev;
        spent = Math.max(0, prev - clk[i] + (i >= 2 ? inc : 0));
      }
      if (p.mover === color) {
        wpTrack.push(p.wp_after);
        movesOut.push({ g: g.id, ply: i, loss: rnd(p.loss, 2), spent, clock: clockBefore, phase: phaseOf(boards[i], i) });
      }
      if (p.loss >= INACC) {
        const [cat, tags, motif] = classify(boards[i], boards[i + 1], moves[i], p, i);
        who.costly++; who.cats[cat]++;
        if (p.loss >= MISTAKE) who.mist++;
        if (p.loss >= BLUNDER) who.blund++;
        if (p.mover === color) {
          const hasty = spent != null && clockBefore != null && spent < 3 && clockBefore > Math.max(30, base * 0.15);
          const trouble = clockBefore != null && clockBefore < Math.max(15, base * 0.1);
          if (hasty) tags.push("hasty");
          if (trouble) tags.push("time_trouble");
          const b0 = boards[i];
          const gap = p.second_cp != null ? rnd(winPct(p.cp_before) - winPct(p.second_cp), 1) : null;
          mistakes.push({
            g: g.id, ply: i, move_no: Math.floor(i / 2) + 1, color,
            fen: b0.fen(), played: b0.san(moves[i]), played_uci: moves[i],
            best_uci: p.best_pv[0] || null, best: p.best_pv.length ? sanLine(b0, p.best_pv, 1)[0] || null : null,
            best_line: sanLine(b0, p.best_pv, 5), reply_line: sanLine(boards[i + 1], p.reply_pv, 4),
            wp_before: rnd(p.wp_before, 1), wp_after: rnd(p.wp_after, 1), loss: rnd(p.loss, 1),
            cat, tags, motif, date: isoOf(g.end_time), opponent: color === "w" ? g.black : g.white,
            only_move_gap: gap, spent, clock: clockBefore, url: g.url, phase: phaseOf(b0, i),
          });
        }
      }
    }
    const timeoutLoss = g.termination === "timeout" && score === 0;
    const wpAtEnd = wpTrack.length ? wpTrack[wpTrack.length - 1] : 50;
    let openingWp = null;
    for (const p of plies) if (p.i >= 19 && p.mover === color) { openingWp = rnd(p.wp_after, 1); break; }
    const tail = wpTrack.slice(5), maxwp = tail.length ? Math.max(...tail) : 50;
    perGame.push({
      id: g.id, url: g.url, date: isoOf(g.end_time), color,
      opponent: color === "w" ? g.black : g.white,
      my_elo: color === "w" ? g.welo : g.belo, opp_elo: color === "w" ? g.belo : g.welo, score,
      termination: g.termination, time_class: g.time_class,
      tc: g.base ? `${Math.floor(g.base / 60)}+${g.inc}` : "",
      opening: g.opening || "", eco: g.eco, moves: Math.floor((moves.length + 1) / 2),
      acc: gameAccuracy(mine.loss), opp_acc: gameAccuracy(op.loss),
      costly: mine.costly, mistakes: mine.mist, blunders: mine.blund, opp_blunders: op.blund,
      lost_on_time: timeoutLoss, wp_at_flag: timeoutLoss ? rnd(wpAtEnd, 1) : null,
      opening_wp: openingWp, max_wp: rnd(maxwp, 1), thrown: score < 1 && maxwp >= 85, cats: mine.cats,
    });
    myRates.push(mine); oppRates.push(op);
  }

  const nGames = perGame.length;
  const costly = mistakes;
  const totalLoss = sum(costly.map(m => m.loss)) || 1;
  const catSummary = {};
  for (const c of CATS) {
    const ms = costly.filter(m => m.cat === c), l = sum(ms.map(m => m.loss));
    catSummary[c] = {
      count: ms.length, mistakes: ms.filter(m => m.loss >= MISTAKE).length,
      games: new Set(ms.map(m => m.g)).size, loss: rnd(l, 1),
      loss_per_game: rnd(l / Math.max(nGames, 1), 2), share: rnd(100 * l / totalLoss, 1),
    };
  }
  const buckets = {};
  for (const [c, b] of Object.entries(BUCKET)) buckets[b] = rnd((buckets[b] || 0) + catSummary[c].share, 1);
  const lostTimeGames = perGame.filter(g => g.lost_on_time);
  const timeLossPerGame = rnd(sum(lostTimeGames.map(g => g.wp_at_flag)) / Math.max(nGames, 1), 1);

  const peers = {};
  const rate = (d, key) => 100 * (CATS.includes(key) ? d.cats[key] : d[key]) / Math.max(d.n, 1);
  for (const key of CATS.concat(["blund", "mist"])) {
    const a = myRates.map(d => rate(d, key)), b = oppRates.map(d => rate(d, key));
    const [lo, hi] = bootstrapDiff(a, b);
    const ma = a.length ? mean(a) : 0, mb = b.length ? mean(b) : 0;
    peers[key] = { me: rnd(ma, 2), opp: rnd(mb, 2), lo: rnd(lo, 2), hi: rnd(hi, 2), verdict: lo > 0 ? "worse" : hi < 0 ? "better" : "same" };
  }

  const tMoves = movesOut.filter(m => m.spent != null);
  const bucketsT = [["lt2", 0, 2], ["2to5", 2, 5], ["5to15", 5, 15], ["gt15", 15, 1e9]];
  const timeRows = bucketsT.map(([name, lo, hi]) => {
    const ms = tMoves.filter(m => m.spent >= lo && m.spent < hi);
    return { bucket: name, moves: ms.length, share: rnd(100 * ms.length / Math.max(tMoves.length, 1), 1),
      mistake_rate: rnd(100 * ms.filter(m => m.loss >= MISTAKE).length / Math.max(ms.length, 1), 1),
      avg_loss: rnd(sum(ms.map(m => m.loss)) / Math.max(ms.length, 1), 2) };
  });
  const byPhaseTime = {};
  for (const ph of ["opening", "middlegame", "endgame"]) {
    const ms = tMoves.filter(m => m.phase === ph);
    byPhaseTime[ph] = rnd(sum(ms.map(m => m.spent)) / Math.max(ms.length, 1), 1);
  }
  const trouble = costly.filter(m => m.tags.includes("time_trouble"));
  const hasty = costly.filter(m => m.tags.includes("hasty") && m.loss >= MISTAKE);
  const big = costly.filter(m => m.loss >= MISTAKE && m.spent != null);
  const timeSummary = {
    avg_spent: rnd(sum(tMoves.map(m => m.spent)) / Math.max(tMoves.length, 1), 1),
    rows: timeRows, by_phase: byPhaseTime,
    hasty_mistakes: hasty.length, hasty_share: rnd(100 * hasty.length / Math.max(big.length, 1), 1),
    trouble_costly: trouble.length, lost_on_time: lostTimeGames.length,
    lost_on_time_winning: lostTimeGames.filter(g => g.wp_at_flag >= 50).length,
    wp_lost_on_time_per_game: timeLossPerGame,
    has_clock: tMoves.length > 0,
  };

  const colour = {};
  for (const col of ["w", "b"]) {
    const gs = perGame.filter(g => g.color === col);
    if (!gs.length) continue;
    const accs = gs.filter(g => g.acc != null).map(g => g.acc);
    const ow = gs.filter(g => g.opening_wp != null).map(g => g.opening_wp);
    colour[col] = {
      games: gs.length, wins: gs.filter(g => g.score === 1).length, draws: gs.filter(g => g.score === 0.5).length,
      losses: gs.filter(g => g.score === 0).length, score_pct: rnd(100 * sum(gs.map(g => g.score)) / gs.length, 1),
      acc: accs.length ? rnd(mean(accs), 1) : null,
      blunders_per_game: rnd(sum(gs.map(g => g.blunders)) / gs.length, 2),
      opening_wp: ow.length ? rnd(mean(ow), 1) : null, thrown: gs.filter(g => g.thrown).length,
    };
  }
  const op = new Map();
  for (const g of perGame) {
    const name = (g.opening || g.eco || "?").split(/\s+/).filter(Boolean).slice(0, 3).join(" ");
    const k = g.color + "|" + name;
    if (!op.has(k)) op.set(k, { color: g.color, name, games: 0, score: 0, owp: [] });
    const d = op.get(k);
    d.games++; d.score += g.score; if (g.opening_wp != null) d.owp.push(g.opening_wp);
  }
  const openings = [...op.values()].map(d => ({ color: d.color, name: d.name, games: d.games,
    score_pct: rnd(100 * d.score / d.games), opening_wp: d.owp.length ? rnd(mean(d.owp), 1) : null }))
    .sort((a, b) => b.games - a.games);

  const ranked = CATS.slice().sort((a, b) => catSummary[b].loss_per_game - catSummary[a].loss_per_game);
  const plan = [];
  for (const c of ranked) {
    if (catSummary[c].mistakes < 3 || catSummary[c].games < 3) continue;
    plan.push({ cat: c, loss_per_game: catSummary[c].loss_per_game, count: catSummary[c].mistakes, games: catSummary[c].games,
      peer: peers[c].verdict, me_rate: peers[c].me, opp_rate: peers[c].opp });
    if (plan.length === 3) break;
  }
  const habits = [];
  if (timeSummary.hasty_share >= 25) habits.push({ key: "hasty", value: timeSummary.hasty_share });
  if (timeSummary.lost_on_time >= 2 || timeSummary.wp_lost_on_time_per_game >= 3)
    habits.push({ key: "clock", value: timeSummary.wp_lost_on_time_per_game, games: timeSummary.lost_on_time });
  const thrown = perGame.filter(g => g.thrown).length;
  if (thrown >= 3) habits.push({ key: "convert", value: thrown });

  const tac = new Map();
  for (const m of costly) {
    if (!["hanging", "allowed_tactic", "missed_tactic"].includes(m.cat) || m.loss < MISTAKE) continue;
    const k = m.motif || "combination";
    if (!tac.has(k)) tac.set(k, { motif: k, allowed: 0, missed: 0, hanging: 0, count: 0, loss: 0, games: new Set(), worst: [] });
    const d = tac.get(k);
    d[{ hanging: "hanging", allowed_tactic: "allowed", missed_tactic: "missed" }[m.cat]]++;
    d.count++; d.loss += m.loss; d.games.add(m.g); d.worst.push(m);
  }
  const tactics = [...tac.values()].map(d => ({
    motif: d.motif, allowed: d.allowed, missed: d.missed, hanging: d.hanging, count: d.count, games: d.games.size,
    loss_per_game: rnd(d.loss / Math.max(nGames, 1), 2), share: rnd(100 * d.loss / totalLoss, 1),
    examples: d.worst.slice().sort((a, b) => b.loss - a.loss).slice(0, 3).map(m => ({ g: m.g, move_no: m.move_no, played: m.played, best: m.best,
      loss: m.loss, date: m.date, opponent: m.opponent, cat: m.cat, reply: m.reply_line.slice(0, 2), url: m.url })),
  })).sort((a, b) => b.loss_per_game - a.loss_per_game);

  const ex = [];
  const EXK = ["g", "move_no", "color", "fen", "played", "played_uci", "best", "best_uci", "best_line", "reply_line",
    "wp_before", "wp_after", "loss", "cat", "tags", "motif", "only_move_gap", "url", "date", "opponent"];
  for (const c of CATS) {
    const pool = costly.filter(m => m.cat === c && m.loss >= MISTAKE && m.wp_before >= 15 && m.wp_before <= 97 && m.best);
    const late = m => (-(m.only_move_gap || 0) >= -8 ? 1 : 0);
    pool.sort((a, b) => late(a) - late(b) || b.loss - a.loss);
    for (const m of pool.slice(0, 25)) ex.push(Object.fromEntries(EXK.map(k => [k, m[k]])));
  }

  const accsAll = perGame.filter(g => g.acc != null).map(g => g.acc);
  const oaccsAll = perGame.filter(g => g.opp_acc != null).map(g => g.opp_acc);
  const dates = perGame.map(g => g.date).filter(Boolean).sort();
  const tcs = {};
  for (const tc of [...new Set(perGame.map(g => g.time_class))].sort()) tcs[tc] = perGame.filter(g => g.time_class === tc).length;
  const summary = {
    player, games: nGames,
    wins: perGame.filter(g => g.score === 1).length, draws: perGame.filter(g => g.score === 0.5).length,
    losses: perGame.filter(g => g.score === 0).length,
    moves: movesOut.length, costly: costly.length,
    mistakes: costly.filter(m => m.loss >= MISTAKE).length, blunders: costly.filter(m => m.loss >= BLUNDER).length,
    acc: accsAll.length ? rnd(mean(accsAll), 1) : null, opp_acc: oaccsAll.length ? rnd(mean(oaccsAll), 1) : null,
    time_classes: tcs, from: dates[0] || null, to: dates[dates.length - 1] || null,
    elo_last: perGame.length ? perGame[perGame.length - 1].my_elo : null,
  };
  const rep = { meta: meta || {}, summary, categories: catSummary, buckets, peers, time: timeSummary, colour,
    openings: openings.slice(0, 12), plan, habits, tactics, exercises: ex, games: perGame,
    mistakes: costly.slice().sort((a, b) => b.loss - a.loss).slice(0, 200) };
  const st = strengths(player, items);
  rep.strengths = strengthItems(st, rep);
  rep.potential = potential(rep);
  try { rep.dyn = dynamics(player, items); } catch (e) { rep.dyn = null; }
  return rep;
}

// ---------- strengths: what the player does well, against the same opponents ----------
function side() {
  return { phase_loss: { opening: [], middlegame: [], endgame: [] }, chances: 0, punished: 0, shots: {}, n: 0, clean: 0,
    ahead: 0, converted: 0, behind: 0, saved: 0 };
}

export function strengths(player, items) {
  const me = player.toLowerCase(), perGame = [];
  for (const { game: g, fens, moves, plies } of items) {
    const wl = g.white.toLowerCase(), bl = g.black.toLowerCase();
    if (wl !== me && bl !== me) continue;
    const color = wl === me ? "w" : "b";
    let score = { "1-0": 1, "0-1": 0 }[g.result]; if (score == null) score = 0.5;
    if (color === "b" && g.result !== "1/2-1/2") score = 1 - score;
    const sides = { [color]: side(), [opp(color)]: side() };
    let prev = null;
    const wpMe = [];
    const boards = {};
    const B = i => boards[i] || (boards[i] = new Pos(fens[i]));
    for (const p of plies) {
      const s = sides[p.mover], i = p.i;
      s.n++;
      s.phase_loss[phaseOfFenCached(fens, i)].push(p.loss);
      if (p.loss < INACC) s.clean++;
      if (prev && prev.loss >= MISTAKE && prev.mover !== p.mover) {
        s.chances++;
        if (p.loss < INACC) {
          s.punished++;
          const pv = p.best_pv;
          if (pv.length && pv[0] === moves[i] && lineGain(B(i), pv, p.mover) >= 2) {
            const m = motifOfLine(B(i), pv, p.cp_before >= 1000);
            s.shots[m] = (s.shots[m] || 0) + 1;
          }
        }
      }
      wpMe.push(p.mover === color ? p.wp_after : 100 - p.wp_after);
      prev = p;
    }
    const tail = wpMe.slice(6);
    const mx = tail.length ? Math.max(...tail) : 50, mn = tail.length ? Math.min(...tail) : 50;
    const my = sides[color], op = sides[opp(color)];
    if (mx >= 85) { my.ahead++; my.converted += score === 1 ? 1 : 0; }
    if (mn <= 15) { op.ahead++; op.converted += score === 0 ? 1 : 0; my.behind++; my.saved += score >= 0.5 ? 1 : 0; }
    if (mx >= 85) { op.behind++; op.saved += score <= 0.5 ? 1 : 0; }
    perGame.push([my, op]);
  }
  const tot = (sd, key) => sum(perGame.map(pg => pg[sd][key]));
  const pct = (a, b) => (b ? rnd(100 * a / b, 1) : null);
  const out = { rows: [], shots: {}, phases: {} };
  for (const ph of ["opening", "middlegame", "endgame"]) {
    const a = perGame.flatMap(pg => pg[0].phase_loss[ph]), b = perGame.flatMap(pg => pg[1].phase_loss[ph]);
    if (a.length >= 30 && b.length >= 30) {
      const ok = perGame.filter(pg => pg[0].phase_loss[ph].length >= 3 && pg[1].phase_loss[ph].length >= 3);
      const ga = ok.map(pg => gameAccuracy(pg[0].phase_loss[ph])), gb = ok.map(pg => gameAccuracy(pg[1].phase_loss[ph]));
      const [lo, hi] = bootstrapDiff(ga, gb);
      out.phases[ph] = { me: gameAccuracy(a), opp: gameAccuracy(b), moves: a.length, verdict: lo > 0 ? "better" : hi < 0 ? "worse" : "same" };
    }
  }
  out.punish = { me: pct(tot(0, "punished"), tot(0, "chances")), opp: pct(tot(1, "punished"), tot(1, "chances")), chances: tot(0, "chances"), punished: tot(0, "punished") };
  out.convert = { me: pct(tot(0, "converted"), tot(0, "ahead")), opp: pct(tot(1, "converted"), tot(1, "ahead")), ahead: tot(0, "ahead"), converted: tot(0, "converted") };
  out.save = { me: pct(tot(0, "saved"), tot(0, "behind")), opp: pct(tot(1, "saved"), tot(1, "behind")), behind: tot(0, "behind"), saved: tot(0, "saved") };
  out.clean = { me: pct(tot(0, "clean"), tot(0, "n")), opp: pct(tot(1, "clean"), tot(1, "n")) };
  const shotsMe = {}, shotsOp = {};
  for (const [my, op] of perGame) {
    for (const [k, v] of Object.entries(my.shots)) shotsMe[k] = (shotsMe[k] || 0) + v;
    for (const [k, v] of Object.entries(op.shots)) shotsOp[k] = (shotsOp[k] || 0) + v;
  }
  out.shots = { me: Object.fromEntries(Object.entries(shotsMe).sort((a, b) => b[1] - a[1])), opp: shotsOp,
    total_me: sum(Object.values(shotsMe)), total_opp: sum(Object.values(shotsOp)) };
  return out;
}

// phase only needs material and ply, so read it straight from the FEN
const phaseCache = new Map();
function phaseOfFenCached(fens, i) {
  const f = fens[i], key = f.split(" ")[0] + (i < 24 ? "|o" : "|m");
  let v = phaseCache.get(key);
  if (!v) {
    let npm = 0, qw = 0, qb = 0;
    for (const ch of f.split(" ")[0]) {
      const lc = ch.toLowerCase();
      if ("nbrq".includes(lc)) npm += VAL[lc];
      if (ch === "Q") qw++; if (ch === "q") qb++;
    }
    v = npm <= 26 || (!qw && !qb && npm <= 30) ? "endgame" : i < 24 ? "opening" : "middlegame";
    if (phaseCache.size > 50000) phaseCache.clear();
    phaseCache.set(key, v);
  }
  return v;
}

export function strengthItems(st, rep) {
  const out = [], peers = rep.peers;
  const rel = (a, b) => (b ? (b - a) / b : 0);
  for (const ph of ["opening", "middlegame"]) {
    const d = st.phases[ph];
    if (d && d.me - d.opp >= 1.5) out.push({ key: "phase_" + ph, me: d.me, opp: d.opp, sure: d.verdict === "better", w: d.me - d.opp });
  }
  for (const c of ["hanging", "opening", "strategy", "allowed_tactic", "missed_tactic", "endgame"]) {
    const d = peers[c];
    if (rel(d.me, d.opp) >= 0.15) out.push({ key: "fewer_" + c, me: d.me, opp: d.opp, sure: d.verdict === "better", w: 10 * rel(d.me, d.opp) });
  }
  const p = st.punish;
  if (p.me && p.opp && p.me - p.opp >= 3) out.push({ key: "punish", me: p.me, opp: p.opp, n: p.punished, of: p.chances, sure: false, w: p.me - p.opp });
  for (const [k, d] of [["convert", st.convert], ["save", st.save]]) {
    if (d.me != null && d.opp != null && d.me - d.opp >= 5) out.push({ key: k, me: d.me, opp: d.opp, sure: false, w: d.me - d.opp });
  }
  const col = rep.colour;
  for (const c of ["w", "b"]) {
    if (col[c] && col[c].games >= 8 && col[c].score_pct >= 55) out.push({ key: "colour_" + c, me: col[c].score_pct, games: col[c].games, sure: false, w: (col[c].score_pct - 50) / 2 });
  }
  const good = rep.openings.filter(o => o.games >= 3 && o.score_pct >= 67);
  if (good.length) out.push({ key: "openings", list: good.map(o => ({ name: o.name, color: o.color, games: o.games, score: o.score_pct })), sure: false, w: 2 });
  const sh = st.shots;
  if (sh.total_me) out.push({ key: "shots", me: sh.total_me, opp: sh.total_opp, by: sh.me, sure: false, w: 1 + (sh.total_me - sh.total_opp) });
  out.sort((a, b) => b.w - a.w);
  for (const o of out) { delete o.w; for (const k of ["me", "opp"]) if (typeof o[k] === "number") o[k] = rnd(o[k], 1); }
  return out;
}

function elo(s) { s = Math.min(Math.max(s, 0.03), 0.97); return 400 * Math.log10(s / (1 - s)); }

// Rating points lost to each weakness: for every game not won, the single most costly
// moment (biggest mistake or a loss on time), expected score just before it minus the result.
export function potential(rep) {
  const games = new Map(rep.games.map(g => [g.id, g]));
  const byGame = new Map();
  for (const m of rep.mistakes) { if (!byGame.has(m.g)) byGame.set(m.g, []); byGame.get(m.g).push(m); }
  const n = games.size || 1;
  const s0 = sum([...games.values()].map(g => g.score)) / n;
  const rows = new Map();
  for (const [gid, g] of games) {
    const s = g.score;
    if (s === 1) continue;
    const cand = [];
    const ms = (byGame.get(gid) || []).slice().sort((a, b) => b.loss - a.loss);
    if (ms.length) {
      const m = ms[0];
      const key = ["hanging", "allowed_tactic", "missed_tactic"].includes(m.cat) ? (m.motif || m.cat) : m.cat;
      cand.push([m.wp_before / 100 - s, key, m]);
    }
    if (g.lost_on_time && g.wp_at_flag != null) cand.push([g.wp_at_flag / 100 - s, "time", null]);
    if (!cand.length) continue;
    const [pts, key, m] = cand.reduce((a, b) => (b[0] > a[0] ? b : a));
    if (pts <= 0.05) continue;
    if (!rows.has(key)) rows.set(key, { key, games: 0, points: 0, examples: [] });
    const d = rows.get(key);
    d.games++; d.points += pts;
    d.examples.push(m ? { g: gid, move_no: m.move_no, played: m.played, best: m.best, wp_before: m.wp_before, opponent: m.opponent, date: m.date, url: m.url }
      : { g: gid, wp_before: g.wp_at_flag, opponent: g.opponent, date: g.date, url: g.url });
  }
  const out = [];
  let total = 0;
  for (const d of rows.values()) {
    const ds = d.points / n;
    total += ds;
    d.elo_full = Math.round(elo(s0 + ds) - elo(s0));
    d.elo_half = Math.round(elo(s0 + ds / 2) - elo(s0));
    d.points = rnd(d.points, 1);
    d.examples = d.examples.sort((a, b) => (b.wp_before || 0) - (a.wp_before || 0)).slice(0, 2);
    out.push(d);
  }
  out.sort((a, b) => b.points - a.points);
  return { rows: out, games: n, score: rnd(100 * s0, 1), rating: rep.summary.elo_last,
    total_full: Math.round(elo(s0 + total) - elo(s0)), total_half: Math.round(elo(s0 + total / 2) - elo(s0)),
    not_won: [...games.values()].filter(g => g.score < 1).length };
}
