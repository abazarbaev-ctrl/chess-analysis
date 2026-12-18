(function () {
  let DEMO = window.KFA_REPORTS || null, RS = null, isLive = false, tcKey = null, R = null;
  function useReports(rs, live) { RS = rs; isLive = live; tcKey = RS.blitz ? "blitz" : RS.rapid ? "rapid" : Object.keys(RS)[0]; R = RS[tcKey]; }
  function loadDemo(cb) {
    if (DEMO) { cb(); return; }
    const sc = document.createElement("script"); sc.src = "demo-data.js";
    sc.onload = () => { DEMO = window.KFA_REPORTS; cb(); }; sc.onerror = () => cb();
    document.head.appendChild(sc);
  }
  function lastRun() { try { const x = localStorage.getItem("kfa:last"); return x ? JSON.parse(x) : null; } catch (e) { return null; } }
  const MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "");
  const TT = window.KFA_T;
  let lang = (function () { try { return localStorage.getItem("kfa-lang") || "ru"; } catch (e) { return "ru"; } })();
  let t = TT[lang] || TT.ru;
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const fmtDate = iso => { if (!iso) return ""; const d = new Date(iso); const o = { day: "numeric", month: "short", timeZone: "Asia/Bishkek" }; if (d.getFullYear() !== new Date().getFullYear()) o.year = "numeric"; return d.toLocaleDateString(lang === "en" ? "en-GB" : "ru-RU", o).replace(/\s?г\.$/, ""); };
  const r1 = x => Math.round(x * 10) / 10;
  const CAT_ORDER = ["hanging", "allowed_tactic", "missed_tactic", "opening", "strategy", "endgame"];
  const CAT_COLOR = { hanging: "#c8102e", allowed_tactic: "#e0592a", missed_tactic: "#f0a202", opening: "#2a6f97", strategy: "#5c7a8a", endgame: "#7b5ea7" };

  // ---------- start page ----------
  const PANES = ["overview", "dynamics", "puzzles", "progress", "games"];
  const hashPane = location.hash.slice(1);
  let view = "start";
  if (hashPane === "report" || PANES.includes(hashPane)) { const L = lastRun(); if (L && L.reports) { useReports(L.reports, true); view = "report"; } }
  let pane = PANES.includes(hashPane) ? hashPane : "overview";
  let stSite = "chesscom", stNick = "", stCount = MOBILE ? 20 : 30, stTypes = { bullet: false, blitz: true, rapid: true }, stMsg = "";
  function topbar(back) {
    return `<header class="top">
      <div class="brand"><div class="logo" aria-hidden="true">♞&#xFE0E;</div><div><h1>${esc(t.appName)}</h1><p class="sub">${esc(t.live.sub)}</p></div></div>
      <div class="langs" role="group" aria-label="Language">${["ru", "ky", "en"].map(l => `<button data-lang="${l}" class="${l === lang ? "on" : ""}">${TT[l].lang}</button>`).join("")}</div>
    </header>${back ? `<button class="link backlink" data-go="start">← ${esc(t.st.back)}</button>` : ""}`;
  }
  function start() {
    const S = t.st;
    const seg = (name, val, label) => `<button class="${stSite === val ? "on" : ""}" data-site="${val}">${label}</button>`;
    return topbar(false) + `<section class="card start">
      <h2 class="st-title">${esc(S.title)}</h2><p class="muted">${esc(S.lead)}</p>
      <form id="stf" autocomplete="off">
        <label class="lbl">${esc(S.site)}</label>
        <div class="seg">${seg("site", "chesscom", "Chess.com")}${seg("site", "lichess", "Lichess")}</div>
        <label class="lbl" for="nick">${esc(S.nick)}</label>
        <input id="nick" class="inp" type="text" inputmode="text" autocapitalize="off" spellcheck="false" placeholder="${esc(S.nickPh)}" value="${esc(stNick)}">
        <div class="row2">
          <div><label class="lbl">${esc(S.count)}</label>
            <select id="cnt" class="inp">${[20, 30, 50].map(n => `<option value="${n}" ${n === stCount ? "selected" : ""}>${esc(S.last(n))}</option>`).join("")}</select></div>
          <div><label class="lbl">${esc(S.types)}</label>
            <div class="chips">${["bullet", "blitz", "rapid"].map(k => `<button type="button" class="chip ${stTypes[k] ? "on" : ""}" data-tc="${k}">${esc(t.tc[k])}</button>`).join("")}</div></div>
        </div>
        ${stMsg ? `<div class="msg bad" aria-live="polite">${esc(stMsg)}</div>` : ""}
        <button type="submit" class="primary big">${esc(S.go)}</button>
        <p class="muted small">${esc(S.note)}</p>
      </form>
      <button class="ghost big" data-go="report">${esc(S.demo)}</button>
    </section>
    ${(L => L && L.reports ? `<section class="card lastrun"><p>${esc(t.live.last(L.player, fmtDate(L.made)))}</p><button class="ghost big" data-go="last">${esc(t.live.open)}</button></section>` : "")(lastRun())}
    <section class="card"><h2>${esc(S.get)}</h2><ul class="gets">${[S.g1, S.g2, S.g3, S.g4].map(x => `<li>${esc(x)}</li>`).join("")}</ul></section>
    ${footer()}`;
  }
  function footer() { return `<footer class="muted small">${esc(t.live.footer)} <a href="licenses.html">${esc(t.live.licences)}</a></footer>`; }
  function submitStart() {
    const el = $("#nick"); stNick = (el ? el.value : stNick).trim(); const c = $("#cnt"); if (c) stCount = +c.value;
    if (!stNick) { stMsg = t.st.empty; render(); return; }
    const types = Object.keys(stTypes).filter(k => stTypes[k]);
    if (!types.length) { stMsg = t.live.noTypes; render(); return; }
    if (!window.KFA_LIVE) { stMsg = t.live.err.engine; render(); return; }
    startRun(types);
  }

  // ---------- live analysis on this device ----------
  let runState = null, runCtl = null;
  const siteName = () => (stSite === "lichess" ? "Lichess" : "Chess.com");
  async function startRun(types) {
    runCtl = new AbortController();
    runState = { nick: stNick, site: siteName(), stage: "fetch", info: {}, prog: null };
    view = "run"; stMsg = ""; setHash(); render();
    let lock = null;
    try { if (navigator.wakeLock) lock = await navigator.wakeLock.request("screen"); } catch (e) {}
    try {
      const out = await window.KFA_LIVE.run({ site: stSite, username: stNick, count: stCount, types, signal: runCtl.signal,
        onStage: (stage, info) => { runState.stage = stage; runState.info = info || {}; renderRun(); },
        onProgress: p => { runState.prog = p; renderRun(); } });
      runState = null; openReports(out.reports, true);
    } catch (e) {
      runState = null; view = "start";
      stMsg = e && e.name === "AbortError" ? t.live.cancelled : errText(e);
      setHash(); render();
    } finally { try { if (lock) lock.release(); } catch (e) {} runCtl = null; }
  }
  function errText(e) {
    const E = t.live.err, code = e && e.code;
    if (code === "not_found") return E.not_found(stNick, siteName());
    if (!code) console.error(e);
    return E[code] || E.network;
  }
  function runView() {
    const L = t.live, S = runState, p = S.prog;
    const line = S.stage === "fetch" ? (S.info.found ? L.fetched(S.info.found) : L.fetch(S.site))
      : S.stage === "engine" ? L.engine : S.stage === "report" ? L.report
      : L.analyse(p ? p.done : 0, p ? p.total : (S.info.games || 0));
    const busy = S.stage === "fetch" || S.stage === "engine";
    const pct = S.stage === "report" ? 100 : p ? Math.round(100 * p.frac) : 0;
    return topbar(false) + `<section class="card run" aria-live="polite">
      <h2>${esc(L.title(S.nick))}</h2>
      <div class="pbar ${busy ? "busy" : ""}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${busy ? 30 : pct}%"></i></div>
      <p class="run-line"><b>${esc(line)}</b></p>
      ${S.stage === "analyse" && p && p.eta != null ? `<p class="muted">${esc(L.eta(p.eta))}</p>` : ""}
      <p class="muted small">${esc(L.keep)}${MOBILE ? " " + esc(L.phone) : ""}</p>
      <button class="ghost big" data-run="cancel">${esc(L.cancel)}</button>
    </section>`;
  }
  function renderRun() { if (view === "run" && runState) $("#app").innerHTML = runView(); }
  function setHash() { try { history.replaceState(null, "", view === "report" ? (pane === "overview" ? "#report" : "#" + pane) : "#"); } catch (e) {} }
  function go(v) { view = v; if (v === "report") pane = "overview"; setHash(); render(); try { window.scrollTo(0, 0); } catch (e) {} }
  function goPane(p) { pane = p; setHash(); render(); try { window.scrollTo(0, 0); } catch (e) {} }

  // ---------- header ----------
  function header() {
    const s = R.summary;
    const from = fmtDate(s.from), to = fmtDate(s.to);
    const tabs = Object.keys(RS).map(k => `<button class="${k === tcKey ? "on" : ""}" data-tck="${k}">${esc((s => s.charAt(0).toUpperCase() + s.slice(1))(k === "all" ? (isLive ? t.live.allTc : t.allTc) : t.tc[k]))} <span class="muted small">${RS[k].summary.games}</span></button>`).join("");
    const nav = `<nav class="rnav" role="tablist">${PANES.filter(p => !(isLive && p === "progress") && !(p === "dynamics" && !R.dyn)).map(p => `<button role="tab" aria-selected="${p === pane}" class="${p === pane ? "on" : ""}" data-pane="${p}">${esc(t.nav[p])}</button>`).join("")}</nav>`;
    const top = topbar(true) + `<div class="seg tcseg" role="group">${tabs}</div>` + nav;
    if (pane !== "overview") return top;
    return top + `
    <section class="hero card">
      <div class="who"><span class="name">${esc(s.player)}</span><span class="muted">${esc((R.meta && R.meta.source) || "Chess.com")}${s.elo_last ? " · " + s.elo_last : ""}</span></div>
      ${isLive ? "" : `<p class="small muted">${esc(t.live.sample)}</p>`}
      <div class="kpis">
        <div><b>${s.games}</b><span>${esc(t.games)}</span></div>
        <div><b>${Math.round(100 * (s.wins + s.draws / 2) / s.games)}%</b><span>${esc(t.score)} · +${s.wins} =${s.draws} −${s.losses}</span></div>
        <div><b>${s.acc}%</b><span>${esc(t.accuracy)} · ${esc(t.oppAcc)} ${s.opp_acc}%</span></div>
      </div>
      <p class="muted small">${esc(t.period)}: ${from} → ${to} · ${Object.entries(s.time_classes).map(([k, v]) => `${v} ${(t.tc && t.tc[k]) || k}`).join(", ")}</p>
      ${s.games < 15 ? `<p class="small warn">${esc(t.fewGames(s.games))}</p>` : ""}
      ${R.exercises.length ? `<button class="big primary" data-pane="puzzles">${esc(t.startPuzzles(R.exercises.length))}</button>` : ""}
    </section>`;
  }

  // ---------- what costs points ----------
  function costs() {
    const c = R.categories;
    const max = Math.max(...CAT_ORDER.map(k => c[k].share), 1);
    const rows = CAT_ORDER.filter(k => c[k].count > 0).sort((a, b) => c[b].share - c[a].share).map(k => `
      <div class="bar-row">
        <div class="bar-label"><span>${esc(t.cats[k])}</span><b>${c[k].share}%</b></div>
        <div class="bar"><i style="width:${(100 * c[k].share / max).toFixed(1)}%;background:${CAT_COLOR[k]}"></i></div>
        <div class="muted small">${esc(t.mistakesIn(c[k].mistakes, c[k].games))} · ${r1(c[k].loss_per_game)} ${esc(t.perGame)}</div>
      </div>`).join("");
    const b = R.buckets;
    const stack = ["tactics", "openings", "strategy", "endgames"].map(k => `<i title="${esc(t.buckets[k])}" style="width:${b[k] || 0}%" class="bk-${k}"></i>`).join("");
    const legend = ["tactics", "openings", "strategy", "endgames"].map(k => `<span><i class="dot bk-${k}"></i>${esc(t.buckets[k])} ${b[k] || 0}%</span>`).join("");
    return `<section class="card"><h2>${esc(t.whatCosts)}</h2><p class="muted">${esc(t.whatCostsSub)}</p>
      <div class="stack">${stack}</div><div class="legend">${legend}</div>${rows}</section>`;
  }

  // ---------- plan ----------
  function plan() {
    const items = R.plan.map((p, i) => `
      <li><div class="num">${i + 1}</div><div>
        <h3>${esc(t.cats[p.cat])}</h3>
        <p class="muted small">${esc(t.mistakesIn(p.count, p.games))} · ${r1(p.loss_per_game)} ${esc(t.perGame)} · ${r1(p.me_rate)} ${esc(t.per100)}, ${esc(t.peer[p.peer])} (${r1(p.opp_rate)})</p>
        <p>${esc(t.drills[p.cat])}</p>
        <button class="link" data-goto-cat="${p.cat}">${esc(t.exercises)} →</button>
      </div></li>`).join("");
    const habits = R.habits.map(h => `<li>${esc(h.key === "clock" ? t.habit.clock(h.value, h.games) : t.habit[h.key](h.value))}</li>`).join("");
    return `<section class="card"><h2>${esc(t.plan)}</h2><p class="muted">${esc(t.planSub)}</p><ol class="plan">${items}</ol>
      ${habits ? `<h3 class="h3gap">${esc(t.habits)}</h3><ul class="habits">${habits}</ul>` : ""}</section>`;
  }

  // ---------- time ----------
  function time() {
    const T = R.time;
    const rows = T.rows.map(r => `<tr><td>${esc(t.tb[r.bucket])}</td><td>${r.share}%</td><td>${r.mistake_rate}%</td></tr>`).join("");
    const ph = Object.entries(T.by_phase).map(([k, v]) => `<div><b>${v} ${esc(t.sec)}</b><span>${esc(t.phase[k])}</span></div>`).join("");
    return `<section class="card"><h2>${esc(t.time)}</h2>
      <div class="kpis"><div><b>${T.avg_spent} ${esc(t.sec)}</b><span>${esc(t.avgSpent)}</span></div>
      <div><b>${T.lost_on_time}</b><span>${esc(t.lostOnTime)} · ${T.lost_on_time_winning} ${esc(t.winningAtFlag)}</span></div></div>
      <table class="tbl"><thead><tr><th>${esc(t.thinkTime)}</th><th>${esc(t.movesShare)}</th><th>${esc(t.mistakeRate)}</th></tr></thead><tbody>${rows}</tbody></table>
      <h3 class="h3gap">${esc(t.byPhase)}</h3><div class="kpis">${ph}</div></section>`;
  }

  // ---------- colour ----------
  function colour() {
    const card = (col, title) => {
      const c = R.colour[col]; if (!c) return "";
      return `<div class="col-card ${col}"><h3><span class="sq ${col}"></span>${esc(title)}</h3>
        <div class="big">${c.score_pct}%</div><div class="muted small">${c.games} ${esc(t.games)} · +${c.wins} =${c.draws} −${c.losses}</div>
        <dl><dt>${esc(t.accuracy)}</dt><dd>${c.acc}%</dd><dt>${esc(t.blundersPerGame)}</dt><dd>${c.blunders_per_game}</dd>
        <dt>${esc(t.afterOpening)}</dt><dd>${c.opening_wp == null ? "-" : c.opening_wp + "%"}</dd><dt>${esc(t.thrown)}</dt><dd>${c.thrown}</dd></dl></div>`;
    };
    const ops = R.openings.slice(0, 8).map(o => `<tr><td><span class="sq ${o.color}"></span> ${esc(o.name)}</td><td>${o.games}</td><td>${o.score_pct}%</td><td>${o.opening_wp == null ? "-" : o.opening_wp + "%"}</td></tr>`).join("");
    return `<section class="card"><h2>${esc(t.colour)}</h2><div class="cols">${card("w", t.white)}${card("b", t.black)}</div>
      <h3 class="h3gap">${esc(t.openings)}</h3>
      <table class="tbl"><thead><tr><th>${esc(t.opening)}</th><th>${esc(t.gamesCol)}</th><th>${esc(t.score)}</th><th>${esc(t.afterOpening)}</th></tr></thead><tbody>${ops}</tbody></table></section>`;
  }


  // ---------- dynamics: patterns over the games ----------
  const ME_C = "var(--red)", OP_C = "var(--gold)";
  function dbar(label, sub, vals, max) {
    return `<div class="bar-row"><div class="bar-label"><span>${esc(label)}</span><b>${vals.map(v => esc(v.txt)).join(" · ")}</b></div>
      ${vals.map(v => `<div class="bar"><i style="width:${Math.max(1, 100 * (v.v || 0) / (max || 1)).toFixed(1)}%;background:${v.c}"></i></div>`).join("")}
      ${sub ? `<div class="muted small">${esc(sub)}</div>` : ""}</div>`;
  }
  const dleg = () => `<div class="legend"><span><i class="dot" style="background:${ME_C}"></i>${esc(t.dyn.me)}</span><span><i class="dot" style="background:${OP_C}"></i>${esc(t.dyn.opp)}</span></div>`;
  const nsub = (n, f) => f(n) + (n < 15 ? ", " + t.dyn.small : "");
  function clockSvg(d) {
    const rows = d.clock, W = 340, H = 190, pl = 34, pr = 12, pt = 10, pb = 30;
    const hi = d.unit === "s" ? d.base : 100;
    const X = i => pl + (W - pl - pr) * i / Math.max(rows.length - 1, 1), Y = v => pt + (H - pt - pb) * (1 - v / hi);
    const ticks = [0, hi / 2, hi].map(v => Math.round(v));
    let s = `<svg class="dchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t.dyn.clockT)}">`;
    for (const v of ticks) s += `<line x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${pl - 4}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
    rows.forEach((r, i) => { s += `<text x="${X(i)}" y="${H - 12}" text-anchor="middle">${r.move}</text>`; });
    s += `<text x="${W - pr}" y="${H - 1}" text-anchor="end">${esc(t.dyn.clockX)}</text>`;
    for (const [k, c] of [["opp", OP_C], ["me", ME_C]]) {
      const pts = rows.map((r, i) => `${X(i).toFixed(1)},${Y(r[k]).toFixed(1)}`).join(" ");
      s += `<polyline fill="none" stroke="${c}" stroke-width="2.5" stroke-linejoin="round" points="${pts}"/>`;
      rows.forEach((r, i) => { s += `<circle cx="${X(i).toFixed(1)}" cy="${Y(r[k]).toFixed(1)}" r="3" fill="${c}"><title>${esc((k === "me" ? t.dyn.me : t.dyn.opp) + ", " + t.dyn.clockX + " " + r.move + ": " + r[k])}</title></circle>`; });
    }
    return s + "</svg>";
  }
  function dynamicsSec() {
    const d = R.dyn, D = t.dyn, out = [];
    out.push(`<section class="card"><h2>${esc(D.title)}</h2><p class="muted">${esc(D.lead)}</p>${d.games < 50 ? `<p class="small warn">${esc(D.few(d.games))}</p>` : ""}</section>`);
    // 1. clock
    if (d.clock && d.clock.length >= 3) {
      const ref = d.clock.find(r => r.move === 20) || d.clock[d.clock.length - 1];
      const lim = d.unit === "s" ? Math.round(Math.max(10, d.base * 0.1)) + " " + D.sec : "10%";
      out.push(`<section class="card"><h2>${esc(D.clockT)}</h2><p class="muted small">${esc(D.clockY(d.unit))}</p>${dleg()}${clockSvg(d)}
        <p>${esc(D.clockSay(ref.move, ref.me, ref.opp, d.unit))}</p><p class="muted small">${esc(D.trouble(lim, d.trouble.me, d.trouble.opp, d.trouble.games))}</p></section>`);
    } else out.push(`<section class="card"><h2>${esc(D.clockT)}</h2><p class="muted">${esc(D.noClock)}</p></section>`);
    // 2. flag
    const f = d.flag;
    if (f.lost) {
      const parts = [["winning", "var(--ok)"], ["equal", "var(--muted)"], ["losing", "var(--red)"]].filter(([k]) => f[k]);
      const stack = `<div class="dstack">${parts.map(([k, c]) => `<i style="flex:${f[k]};background:${c}" title="${esc(D[k] + ": " + f[k])}">${f[k]}</i>`).join("")}</div>`;
      const leg = `<div class="legend">${parts.map(([k, c]) => `<span><i class="dot" style="background:${c}"></i>${esc(D[k])}</span>`).join("")}</div>`;
      const would = Math.round(100 * (f.wins + f.winning + f.draws / 2) / d.games);
      out.push(`<section class="card"><h2>${esc(D.flagT)}</h2>${stack}${leg}
        ${f.winning ? `<p>${esc(D.flagSay(f.winning, f.lost))} ${esc(D.flagWould(d.score, would))}</p>` : ""}
        <p class="muted small">${esc(D.flagWon(f.won))}</p></section>`);
    } else out.push(`<section class="card"><h2>${esc(D.flagT)}</h2><p class="muted">${esc(D.flagNone)}</p></section>`);
    // 3. blunders by move number
    if (d.moves.length) {
      const max = Math.max(...d.moves.flatMap(r => [r.me, r.opp]), 1);
      const top = d.moves.slice().sort((a, b) => b.me - a.me)[0];
      out.push(`<section class="card"><h2>${esc(D.movesT)}</h2><p class="muted small">${esc(D.movesSub)}</p>${dleg()}
        ${d.moves.map(r => dbar(D.movesLab(r.b), D.moves(r.n), [{ v: r.me, c: ME_C, txt: r.me + "%" }, { v: r.opp, c: OP_C, txt: r.opp + "%" }], max)).join("")}
        <p class="h3gap">${esc(D.movesSay(top.b, top.me, top.opp))}</p></section>`);
    }
    // 4. blunder after blunder
    const c = d.cascade;
    if (c.n_after >= 20) {
      const max = Math.max(c.base, c.after, 1);
      out.push(`<section class="card"><h2>${esc(D.casT)}</h2>
        ${dbar(D.casBase, D.moves(c.n), [{ v: c.base, c: ME_C, txt: c.base + "%" }], max)}
        ${dbar(D.casAfter, D.moves(c.n_after), [{ v: c.after, c: "var(--red)", txt: c.after + "%" }], max)}
        <p class="h3gap">${esc(c.after >= c.base * 1.3 ? D.casSay(c.after, c.base) : D.casSay2(c.after, c.base))}</p></section>`);
    }
    // 5. pieces and what the reply takes
    if (d.pieces.length >= 2) {
      const ps = d.pieces.slice().sort((a, b) => b.rate - a.rate), max = Math.max(...ps.map(r => r.rate), 1);
      const tk = Object.entries(d.took).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]), tmax = Math.max(...tk.map(x => x[1]), 1);
      out.push(`<section class="card"><h2>${esc(D.pieceT)}</h2><p class="muted small">${esc(D.pieceSub)}</p>
        ${ps.map(r => dbar(D.pieces[r.p], D.moves(r.n), [{ v: r.rate, c: ME_C, txt: r.rate + "%" }], max)).join("")}
        <p class="h3gap">${esc(D.pieceSay(D.pieces[ps[0].p], ps[0].rate, D.pieces[ps[ps.length - 1].p], ps[ps.length - 1].rate))}</p>
        ${tk.length ? `<h3 class="h3gap">${esc(D.tookT)}</h3>${tk.map(([k, v]) => dbar(k === "none" ? D.tookNone : D.pieces[k], "", [{ v, c: "var(--muted)", txt: D.times(v) }], tmax)).join("")}` : ""}</section>`);
    }
    // 6. results after wins and losses, by game in a row
    const A = d.after;
    if (A.win.n + A.loss.n >= 10) {
      const rows = ["win", "loss", "win2", "loss2"].filter(k => A[k].n > 0);
      const sess = d.session.filter(r => r.n > 0);
      const sc = v => (v >= 50 ? "var(--ok)" : "var(--red)");
      out.push(`<section class="card"><h2>${esc(D.afterT)}</h2>
        ${rows.map(k => dbar(D.after[k], nsub(A[k].n, D.games), [{ v: A[k].score, c: sc(A[k].score), txt: A[k].score + "%" }], 100)).join("")}
        ${A.win.n && A.loss.n ? `<p class="h3gap">${esc(D.afterSay(A.loss.score, A.win.score))}</p>` : ""}
        ${sess.length >= 2 ? `<h3 class="h3gap">${esc(D.sessT)}</h3><p class="muted small">${esc(D.sessSub)}</p>
        ${sess.map(r => dbar(D.sessLab(r.b), nsub(r.n, D.games), [{ v: r.score, c: sc(r.score), txt: r.score + "%" }], 100)).join("")}` : ""}</section>`);
    }
    out.push(`<p class="muted small">${esc(D.note)}</p>`);
    return out.join("");
  }

  // ---------- exercises ----------
  let exFilter = "all", exIdx = 0, sel = null, solved = false, msg = "", reveal = false;
  // Playing the line on the board after a solve or "show answer": which line, how many moves in, autoplay timer.
  let anim = null;
  const REDUCED = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  function stopAnim() { if (anim && anim.timer) { clearTimeout(anim.timer); anim.timer = null; } }
  function clearAnim() { stopAnim(); anim = null; }
  function lineSteps(e, which) {
    const sans = which === "game" ? [e.played].concat(e.reply_line || []) : (e.best_line && e.best_line.length ? e.best_line : [e.best]);
    return window.KFA_LINE ? window.KFA_LINE(e.fen, sans) : [{ fen: e.fen }];
  }
  function startAnim(e, which) {
    stopAnim();
    anim = { line: which, steps: lineSteps(e, which), ply: 0, timer: null, slide: false };
    autoplay(700);
  }
  function autoplay(delay) {
    stopAnim();
    if (!anim || anim.ply >= anim.steps.length - 1) return;
    anim.timer = setTimeout(() => {
      if (!anim) return;
      if (!$("#ex")) { anim.timer = null; return; }
      anim.timer = null; anim.ply++; anim.slide = true; renderBoard();
      autoplay(1100);
    }, delay);
  }
  const exList = () => R.exercises.filter(e => exFilter === "all" || e.cat === exFilter || (exFilter.startsWith("m:") && e.motif === exFilter.slice(2)));
  // Solid glyphs for both sides: white pieces get a white fill and a dark outline, so they stay clear on light squares.
  const GLYPH = { K: "♚", Q: "♛", R: "♜", B: "♝", N: "♞", P: "♟", k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
  function parseFen(fen) {
    const rows = fen.split(" ")[0].split("/"); const b = {};
    rows.forEach((row, r) => { let f = 0; for (const ch of row) { if (/\d/.test(ch)) f += +ch; else { b["abcdefgh"[f] + (8 - r)] = ch; f++; } } });
    return b;
  }
  function boardSvg(e) {
    const step = anim && anim.ply > 0 ? anim.steps[anim.ply] : null;
    const pos = parseFen(step ? step.fen : e.fen), flip = e.color === "b";
    const hl = {};
    if (sel) hl[sel] = "sel";
    if (step) { hl[step.from] = "last"; hl[step.to] = "last"; }
    else if ((reveal || solved) && (!anim || anim.line === "best")) { hl[e.best_uci.slice(0, 2)] = "best"; hl[e.best_uci.slice(2, 4)] = "best"; }
    // Squares first, then pieces, with the piece that just moved last, so a sliding piece passes over the board.
    const pcs = [], top = [];
    let s = `<svg viewBox="0 0 320 320" class="board" role="img" aria-label="${esc(t.yourMove(e.color))}">`;
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const file = flip ? 7 - f : f, rank = flip ? r + 1 : 8 - r;
      const sq = "abcdefgh"[file] + rank, dark = (file + rank) % 2 === 1;
      const x = f * 40, y = r * 40;
      s += `<rect x="${x}" y="${y}" width="40" height="40" class="sqr ${dark ? "dk" : "lt"} ${hl[sq] || ""}" data-sq="${sq}"/>`;
      if (pos[sq]) { const white = pos[sq] === pos[sq].toUpperCase(); (step && (sq === step.to || (step.rook && sq === step.rook[1])) ? top : pcs).push(`<text x="${x + 20}" y="${y + 31}" class="pc ${white ? "pw" : "pb"}" data-sq="${sq}">${GLYPH[pos[sq]]}&#xFE0E;</text>`); }
      if (f === 0) s += `<text x="${x + 2}" y="${y + 10}" class="coord ${dark ? "on-dk" : "on-lt"}">${rank}</text>`;
      if (r === 7) s += `<text x="${x + 34}" y="${y + 38}" class="coord ${dark ? "on-dk" : "on-lt"}">${"abcdefgh"[file]}</text>`;
    }
    s += pcs.join("") + top.join("");
    if ((reveal || solved) && !step && (!anim || anim.line === "best")) {
      const c = sq => { const fi = "abcdefgh".indexOf(sq[0]), ra = +sq[1]; const f = flip ? 7 - fi : fi, r = flip ? ra - 1 : 8 - ra; return [f * 40 + 20, r * 40 + 20]; };
      const [x1, y1] = c(e.best_uci.slice(0, 2)), [x2, y2] = c(e.best_uci.slice(2, 4));
      s += `<defs><marker id="ah" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L10 5L0 10z" fill="#1f8a4c"/></marker></defs><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#1f8a4c" stroke-width="7" stroke-opacity=".75" marker-end="url(#ah)" pointer-events="none"/>`;
    }
    const lt = !step ? lvlTop(e) : null;
    if (lt && (reveal || solved)) {
      const c = sq => { const fi = "abcdefgh".indexOf(sq[0]), ra = +sq[1]; const f = flip ? 7 - fi : fi, r = flip ? ra - 1 : 8 - ra; return [f * 40 + 20, r * 40 + 20]; };
      const [x1, y1] = c(lt.uci.slice(0, 2)), [x2, y2] = c(lt.uci.slice(2, 4));
      s += `<defs><marker id="ahl" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L10 5L0 10z" fill="#2563c9"/></marker></defs><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#2563c9" stroke-width="${lt.uci === e.best_uci ? 4 : 6}" stroke-opacity=".85" marker-end="url(#ahl)" pointer-events="none"/>`;
    }
    return s + "</svg>";
  }
  // ---------- strengths ----------
  function strengthsSec() {
    if (!R.strengths || !R.strengths.length) return "";
    const li = R.strengths.map(x => t.sk[x.key] ? `<li>${esc(t.sk[x.key](x))}${x.sure ? ` <span class="vd up">${esc(t.sure)}</span>` : ""}</li>` : "").join("");
    return `<section class="card"><h2>${esc(t.strong)}</h2><p class="muted">${esc(t.strongSub(R.summary.games))}</p><ul class="gets strong">${li}</ul></section>`;
  }

  // ---------- rating potential ----------
  function potentialSec() {
    const P = R.potential; if (!P || !P.rows.length) return "";
    const max = Math.max(...P.rows.map(x => x.elo_full));
    const name = k => k === "time" ? t.potTime : (t.motifs[k] || t.cats[k] || k);
    const rows = P.rows.map(x => `<div class="bar-row">
        <div class="bar-label"><span>${esc(name(x.key))}</span><b>+${x.elo_half} / +${x.elo_full}</b></div>
        <div class="bar"><i style="width:${(100 * x.elo_full / max).toFixed(0)}%;background:${x.key === "time" ? "#2a6f97" : CAT_COLOR.hanging}"></i></div>
        <p class="muted small">${esc(t.potGames(x.games))}</p></div>`).join("");
    return `<section class="card"><h2>${esc(t.pot)}</h2><p class="muted">${esc(t.potSub(P.not_won, P.rating))}</p>
      <p class="small muted">+N / +M: ${esc(t.potHalf)} / ${esc(t.potFull)}</p>${rows}
      <p><b>${esc(t.potTotal(P.total_half, P.total_full, P.rating))}</b></p><p class="muted small">${esc(t.potNote(R.summary.games))}</p></section>`;
  }

  // ---------- tactics by motif ----------
  function tactics() {
    if (!R.tactics || !R.tactics.length) return "";
    const max = Math.max(...R.tactics.map(x => x.loss_per_game));
    const rows = R.tactics.map((x, i) => {
      const e = x.examples[0];
      const nEx = R.exercises.filter(q => q.motif === x.motif).length;
      return `<li class="tac"><div class="num">${i + 1}</div><div class="grow">
        <h3>${esc(t.motifs[x.motif] || x.motif)} <span class="muted small">${r1(x.share)}%</span></h3>
        <div class="bar"><i style="width:${(100 * x.loss_per_game / max).toFixed(0)}%;background:${CAT_COLOR[x.motif === "hanging" ? "hanging" : "allowed_tactic"]}"></i></div>
        <p class="muted small">${esc(t.mistakesIn(x.count, x.games))}: ${esc(t.tacSplit(x.allowed, x.missed, x.hanging))} · ${r1(x.loss_per_game)} ${esc(t.perGame)}</p>
        <p class="small">${esc(t.motifDrill[x.motif] || "")}</p>
        ${e ? `<p class="small">${esc(t.worstEx)}: ${esc(fmtDate(e.date))}, ${esc(t.vsShort)} ${esc(e.opponent)}, ${e.move_no}. ${esc(e.played)} (${esc(t.answer)}: ${esc(e.best)}), ${esc(t.fellBy)} ${Math.round(e.loss)}%. ${e.url ? `<a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(t.openGame)}</a>` : ""}</p>` : ""}
        ${nEx ? `<button class="link" data-goto-cat="m:${x.motif}">${esc(t.exercises)} (${nEx}) →</button>` : ""}
      </div></li>`;
    }).join("");
    return `<section class="card"><h2>${esc(t.tactics)}</h2><p class="muted">${esc(t.tacticsSub)}</p><ol class="plan">${rows}</ol></section>`;
  }

  // Why the best move is better and why the game move was a mistake: facts from
  // engine/explain.js, sentences from why-i18n.js. Empty if either has not loaded.
  const WHY = new Map();
  function whyFacts(e) {
    if (!window.KFA_EXPLAIN) return null;
    const key = e.fen + "|" + e.played_uci + "|" + (e.reply_line || []).join(" ");
    let x = WHY.get(key);
    if (x === undefined) {
      try { x = window.KFA_EXPLAIN(e); } catch (_) { x = null; }
      WHY.set(key, x);
    }
    return x;
  }
  const say = (map, list) => list.map(f => { try { return map[f.k] ? map[f.k](f) + (f.chk ? " " + t.why.check : "") : ""; } catch (_) { return ""; } }).filter(Boolean);
  function whyHtml(e) {
    const W = t.why;
    if (!W) return "";
    const x = whyFacts(e);
    if (!x) return "";
    const g = say(W.g, x.good || []), b = say(W.b, x.bad || []);
    const block = (cls, mv, head, items) => items.length ? `<div class="why"><div class="why-hd"><span class="mv ${cls}">${esc(mv)}</span><span class="why-lbl">${esc(head)}</span></div><ol>${items.map(s => `<li>${esc(s)}</li>`).join("")}</ol></div>` : "";
    const out = block("mv-good", e.best, W.goodHead, g) + block("mv-bad", e.played, W.badHead, b);
    return out ? `<div class="whys">${out}</div>` : "";
  }
  // ---------- rating buttons: the move players at that rating play most often (Maia 3) ----------
  const LVLS = [500, 1100, 1500, 1900];
  let lvl = null;
  const MAIA = new Map(); // fen -> { st: "load" | "ok" | "err", prog, res }
  const MEV = new Map();  // fen|uci -> { wp, reply } | "busy" | "err"
  function maiaFor(e) {
    let m = MAIA.get(e.fen);
    if (m) return m;
    m = { st: "load", prog: 0, res: null }; MAIA.set(e.fen, m);
    if (!window.KFA_MAIA) { m.st = "err"; return m; }
    let last = 0;
    window.KFA_MAIA.load(p => { m.prog = p; const now = Date.now(); if (now - last > 250) { last = now; updateLvl(); } })
      .then(() => window.KFA_MAIA.predict(e.fen, LVLS))
      .then(res => { m.st = "ok"; m.res = res; }, () => { m.st = "err"; })
      .then(() => { renderBoard(); updateLvl(); });
    return m;
  }
  function evalFor(e, uci) {
    const k = e.fen + "|" + uci; let v = MEV.get(k);
    if (v) return v;
    MEV.set(k, "busy");
    if (!window.KFA_EVAL_MOVE) { MEV.set(k, "err"); return "err"; }
    window.KFA_EVAL_MOVE(e.fen, uci).then(r => MEV.set(k, r), () => MEV.set(k, "err")).then(updateLvl);
    return "busy";
  }
  function lvlTop(e) {
    if (!lvl) return null;
    const m = MAIA.get(e.fen);
    return m && m.st === "ok" ? m.res[LVLS.indexOf(lvl)][0] : null;
  }
  function lvlHtml(e) {
    if (!(reveal || solved)) return "";
    const L = t.lvl || TT.en.lvl;
    const chips = LVLS.map(x => `<button class="chip ${lvl === x ? "on" : ""}" data-lvl="${x}">${x}</button>`).join("");
    let out = "";
    if (lvl) {
      const m = maiaFor(e);
      if (m.st === "load") out = `<p class="muted small">${esc(L.loading(Math.round(100 * m.prog)))}</p>`;
      else if (m.st === "err") out = `<p class="small">${esc(L.error)}</p>`;
      else {
        const r = m.res[LVLS.indexOf(lvl)], top = r[0];
        const p = u => { const x = r.find(y => y.uci === u); return x ? x.p : 0; };
        let verdict = "", reasons = [];
        if (top.uci === e.best_uci) verdict = L.isBest;
        else if (top.uci === e.played_uci) { verdict = L.isGame; const x = whyFacts(e); reasons = x ? say(t.why.b, x.bad || []) : []; }
        else {
          const v = evalFor(e, top.uci);
          if (v === "busy") verdict = L.thinking;
          else if (v !== "err") {
            const a = Math.round(e.wp_before), b = Math.round(v.wp);
            if (e.wp_before - v.wp < 5) verdict = L.ok(b);
            else {
              verdict = L.worse(a, b);
              const x = whyFacts({ fen: e.fen, played_uci: top.uci, reply_line: v.reply, best_line: e.best_line, wp_before: e.wp_before, wp_after: v.wp, tags: [], cat: "" });
              reasons = x ? say(t.why.b, (x.bad || []).filter(f => f.k !== "missed_chance")) : [];
            }
          }
        }
        out = `<div class="why lvl-card"><div class="why-hd"><span class="mv mv-lvl">${esc(top.san)}</span><span class="why-lbl">${esc(L.top(lvl, top.p))}</span></div>
          ${verdict ? `<p class="lvl-v">${esc(verdict)}</p>` : ""}
          ${reasons.length ? `<ol>${reasons.map(x => `<li>${esc(x)}</li>`).join("")}</ol>` : ""}
          <p class="small">${esc(L.shares(e.best, p(e.best_uci), e.played, e.played_uci ? p(e.played_uci) : 0))}</p>
          <p class="muted small">${esc(L.legend)}</p></div>`;
      }
    }
    return `<div class="lvl"><p class="lvl-hd"><b>${esc(L.head)}</b></p><div class="chips">${chips}</div>${out}<p class="muted small">${esc(L.note)}</p></div>`;
  }
  function updateLvl() {
    const e = exList()[exIdx], old = document.querySelector("#ex .lvl");
    if (e && old) old.outerHTML = lvlHtml(e);
  }
  function exercises() {
    const list = exList();
    const cats = CAT_ORDER.filter(k => R.exercises.some(e => e.cat === k));
    const chips = [`<button class="chip ${exFilter === "all" ? "on" : ""}" data-ex-cat="all">${esc(t.all)} ${R.exercises.length}</button>`]
      .concat(cats.map(k => `<button class="chip ${exFilter === k ? "on" : ""}" data-ex-cat="${k}">${esc(t.cats[k])} ${R.exercises.filter(e => e.cat === k).length}</button>`))
      .concat(exFilter.startsWith("m:") ? [`<button class="chip on" data-ex-cat="${exFilter}">${esc(t.motifs[exFilter.slice(2)] || exFilter.slice(2))} ${list.length}</button>`] : []).join("");
    if (!list.length) return `<section class="card" id="ex"><h2>${esc(t.exercises)}</h2><div class="chips">${chips}</div></section>`;
    exIdx = Math.max(0, Math.min(exIdx, list.length - 1));
    const e = list[exIdx];
    if ((reveal || solved) && !anim) anim = { line: "best", steps: lineSteps(e, "best"), ply: 0, timer: null, slide: false };
    const tags = e.tags.map(x => `<span class="tag">${esc(t.tags[x] || x)}</span>`).join("");
    const ans = (reveal || solved) ? `<div class="answer">
        <p><b>${esc(t.answer)}:</b> ${esc(e.best)} <span class="muted">(${esc(e.best_line.join(" "))})</span></p>
        <p><b>${esc(t.inGame)}:</b> ${esc(e.played)}${e.reply_line.length ? ` · ${esc(t.whyBad)}: ${esc(e.reply_line.join(" "))}` : ""}</p>
        ${whyHtml(e)}
        <p class="muted small">${esc(t.lossLine(e.wp_before, e.wp_after))}${e.url ? ` · <a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(t.openGame)}</a>` : ""}</p></div>` : "";
    return `<section class="card" id="ex"><h2>${esc(t.exercises)}</h2><p class="muted">${esc(t.exercisesSub)}</p>
      <div class="chips">${chips}</div>
      <div class="ex-head"><b>${exIdx + 1} / ${list.length}</b> · ${esc(e.motif ? (t.motifs[e.motif] || e.motif) : t.cats[e.cat])} · ${esc(t.yourMove(e.color))}, ${e.move_no}. ${tags}</div>
      <div class="board-wrap">${boardSvg(e)}</div>
      ${lineCtl(e)}
      ${lvlHtml(e)}
      <div class="msg ${solved ? "ok" : msg ? "bad" : ""}" aria-live="polite">${esc(solved ? t.correct : msg)}</div>
      <div class="ex-btns"><button data-ex="prev">← ${esc(t.prev)}</button><button data-ex="show" class="ghost">${esc(t.showAnswer)}</button><button data-ex="next" class="primary">${esc(t.next)} →</button></div>
      ${ans}</section>`;
  }
  function moveLabel(e, i) {
    // i = index of the move in the line (0 = first move from the puzzle position)
    const blackFirst = e.color === "b", k = i + (blackFirst ? 1 : 0);
    const no = e.move_no + Math.floor(k / 2), white = k % 2 === 0;
    return `${no}.${white ? "" : ".."} ${anim.steps[i + 1].san}`;
  }
  function lineCtl(e) {
    if (!(reveal || solved) || !anim) return `<div class="line-ctl" hidden></div>`;
    const L = t.line || TT.en.line, n = anim.steps.length - 1;
    const label = anim.ply > 0 ? moveLabel(e, anim.ply - 1) : L.start;
    const chips = `<button class="chip ${anim.line === "best" ? "on" : ""}" data-line="best">${esc(L.best)}</button>` +
      (e.played ? `<button class="chip ${anim.line === "game" ? "on" : ""}" data-line="game">${esc(L.game)}</button>` : "");
    return `<div class="line-ctl"><div class="chips">${chips}</div>
      <div class="line-nav"><button data-step="replay" aria-label="${esc(L.replay)}" title="${esc(L.replay)}">⟲&#xFE0E;</button><button data-step="back" aria-label="${esc(L.back)}" title="${esc(L.back)}" ${anim.ply === 0 ? "disabled" : ""}>◀&#xFE0E;</button><span class="line-mv"><b>${esc(label)}</b><span class="muted"> ${anim.ply}/${n}</span></span><button data-step="fwd" aria-label="${esc(L.fwd)}" title="${esc(L.fwd)}" ${anim.ply >= n ? "disabled" : ""}>▶&#xFE0E;</button></div></div>`;
  }
  function slidePiece() {
    if (!anim || !anim.slide) return;
    anim.slide = false;
    const st = anim.steps[anim.ply]; if (!st || !st.from || REDUCED) return;
    const flip = (exList()[exIdx] || {}).color === "b";
    const xy = sq => { const fi = "abcdefgh".indexOf(sq[0]), ra = +sq[1]; return [(flip ? 7 - fi : fi) * 40, (flip ? ra - 1 : 8 - ra) * 40]; };
    const go = (from, to) => {
      const el = document.querySelector(`#ex .pc[data-sq="${to}"]`); if (!el) return;
      const [x1, y1] = xy(from), [x2, y2] = xy(to);
      el.style.transition = "none"; el.style.transform = `translate(${x1 - x2}px,${y1 - y2}px)`;
      el.getBoundingClientRect();
      requestAnimationFrame(() => { el.style.transition = "transform .45s ease"; el.style.transform = "translate(0px,0px)"; });
    };
    go(st.from, st.to);
    if (st.rook) go(st.rook[0], st.rook[1]);
  }
  function renderBoard() {
    const e = exList()[exIdx]; const ex = $("#ex"); if (!e || !ex) return;
    const w = ex.querySelector(".board-wrap"); if (w) w.innerHTML = boardSvg(e);
    const c = ex.querySelector(".line-ctl"); if (c) c.outerHTML = lineCtl(e);
    slidePiece();
  }
  function onSquare(sq) {
    const e = exList()[exIdx]; if (!e || solved || anim) return;
    const pos = parseFen(e.fen);
    const mine = p => p && ((e.color === "w") === (p === p.toUpperCase()));
    if (!sel) { if (mine(pos[sq])) { sel = sq; msg = ""; } }
    else if (sq === sel) sel = null;
    else if (mine(pos[sq])) sel = sq;
    else {
      const mv = sel + sq;
      if (e.best_uci.slice(0, 4) === mv) { solved = true; msg = ""; sel = null; startAnim(e, "best"); renderEx(); return; }
      else msg = e.played_uci && e.played_uci.slice(0, 4) === mv ? t.sameAsGame : t.wrong;
      sel = null;
    }
    renderEx();
  }
  function renderEx() { const old = $("#ex"); if (old) { old.outerHTML = exercises(); slidePiece(); } }

  // ---------- games ----------
  function games() {
    const rows = R.games.slice().reverse().map(g => {
      const res = g.score === 1 ? `<span class="res win">1</span>` : g.score === 0 ? `<span class="res loss">0</span>` : `<span class="res draw">½</span>`;
      return `<tr><td>${fmtDate(g.date)}</td><td><span class="sq ${g.color}"></span> ${g.url ? `<a href="${esc(g.url)}" target="_blank" rel="noopener">${esc(g.opponent)}</a>` : esc(g.opponent)} <span class="muted small">${g.opp_elo || ""}</span></td><td>${res}${g.lost_on_time ? " ⏱&#xFE0E;" : ""}</td><td>${g.acc == null ? "-" : g.acc}</td><td>${g.blunders}</td></tr>`;
    }).join("");
    return `<section class="card"><details open><summary><h2>${esc(t.allGames)} (${R.games.length})</h2></summary>
      <table class="tbl games"><thead><tr><th>${esc(t.date)}</th><th>${esc(t.vs)}</th><th>${esc(t.res)}</th><th>${esc(t.acc)}</th><th>${esc(t.bl)}</th></tr></thead><tbody>${rows}</tbody></table></details></section>`;
  }

  // ---------- compare with Cerno ----------
  function compare() {
    const C = R.cerno; if (!C) return "";
    const tac = R.buckets.tactics;
    const rows = [
      [t.runtime, `${Math.round(R.meta.seconds / 60)} ${t.min}`, `${C.minutes} ${t.min}`],
      [t.where, t.ourWhere, t.cernoWhere],
      [t.costlyMoves, R.summary.costly, C.costly],
      [t.realMistakes, R.summary.mistakes, C.mistakes],
      [t.buckets.tactics, tac + "%", C.buckets.tactics + "%"],
      [t.buckets.strategy, R.buckets.strategy + "%", C.buckets.strategy + "%"],
      [t.buckets.openings, R.buckets.openings + "%", C.buckets.openings + "%"],
      [t.buckets.endgames, R.buckets.endgames + "%", C.buckets.endgames + "%"],
      [t.timeStats, t.yes, t.no],
      [t.langs, t.ourLangs, t.cernoLangs],
    ].map(r => `<tr><td>${esc(r[0])}</td><td><b>${esc(r[1])}</b></td><td>${esc(r[2])}</td></tr>`).join("");
    return `<section class="card"><h2>${esc(t.compare)}</h2><p class="muted">${esc(t.compareSub)}</p>
      <table class="tbl"><thead><tr><th>${esc(t.metric)}</th><th>${esc(t.ours)}</th><th>${esc(t.cerno)}</th></tr></thead><tbody>${rows}</tbody></table></section>`;
  }

  // ---------- progress across snapshots ----------
  function progress() {
    const P = R.progress, T = t.prog;
    if (!P || !P.snapshots.length) return `<section class="card"><h2>${esc(T.title)}</h2><p class="muted">${esc(T.none)}</p><p class="muted small">${esc(T.sub)}</p></section>`;
    const S = P.snapshots, last = S[S.length - 1];
    const list = S.map(x => `<li><b>${esc(T.snap(x.n))}</b>: ${esc(T.games(x.games))}, ${fmtDate(x.from)} → ${fmtDate(x.to)}${x.summary.elo_end ? ` · ${esc(T.rating(x.summary.elo_start, x.summary.elo_end))}` : ""}${x.summary.opp_elo ? ` · ${esc(T.oppElo(x.summary.opp_elo))}` : ""}${x.summary.potential_half != null ? ` · ${esc(T.potential(x.summary.potential_half))}` : ""}</li>`).join("");
    let body = "";
    if (P.compare) {
      const a = S[S.length - 2], b = last;
      const rows = P.compare.map(r => {
        const cls = r.verdict === "better" ? "up" : r.verdict === "worse" ? "down" : "same";
        const base = "";
        return `<tr><td>${esc(T.m[r.key] || r.key)}${base}</td><td>${Number(r.before).toFixed(1)}</td><td><b>${Number(r.after).toFixed(1)}</b></td><td><span class="vd ${cls}">${esc(T.v[r.verdict])}</span></td></tr>`;
      }).join("");
      const nb = P.compare.filter(r => r.verdict === "better").length, nw = P.compare.filter(r => r.verdict === "worse").length;
      body = `<p class="lead">${esc(T.summary(a.n, b.n, nb, nw))}</p>
        <table class="tbl prog"><thead><tr><th>${esc(t.metric)}</th><th>${esc(T.snap(a.n))}</th><th>${esc(T.snap(b.n))}</th><th>${esc(T.verdict)}</th></tr></thead><tbody>${rows}</tbody></table>
        <p class="muted small">${esc(T.how)}</p>`;
    } else body = `<p class="muted">${esc(T.one(last.games))}</p>`;
    return `<section class="card"><h2>${esc(T.title)}</h2><p class="muted">${esc(T.sub)}</p>
      <ul class="snaps">${list}</ul>
      ${P.no_overlap ? `<p class="small ok">${esc(T.noOverlap)}</p>` : `<p class="small warn">${esc(T.overlap)}</p>`}
      ${body}
      <p class="muted small">${esc(T.next(fmtDate(last.to)))}</p></section>`;
  }

  function render() {
    t = TT[lang] || TT.ru;
    document.documentElement.lang = lang;
    if (view === "run" && runState) { $("#app").innerHTML = runView(); return; }
    if (view !== "start" && !R) view = "start";
    if (isLive && pane === "progress") pane = "overview";
    if (R && pane === "dynamics" && !R.dyn) pane = "overview";
    if (view === "start") { $("#app").innerHTML = start(); return; }
    const body = pane === "dynamics" ? dynamicsSec() : pane === "puzzles" ? exercises() : pane === "progress" ? progress() : pane === "games" ? games()
      : strengthsSec() + costs() + potentialSec() + plan() + tactics() + time() + colour() + compare();
    $("#app").innerHTML = header() + body + footer();
  }

  document.addEventListener("click", ev => {
    const el = ev.target.closest("[data-lang],[data-ex],[data-ex-cat],[data-goto-cat],[data-sq],[data-go],[data-site],[data-tc],[data-tck],[data-pane],[data-run],[data-line],[data-step],[data-lvl]");
    if (!el) return;
    if (el.dataset.lvl) {
      const x = +el.dataset.lvl; lvl = lvl === x ? null : x;
      const e = exList()[exIdx], m = e && MAIA.get(e.fen); if (m && m.st === "err") MAIA.delete(e.fen); // a new press tries again
      if (anim) { stopAnim(); anim.ply = 0; }
      renderEx(); return;
    }
    if (el.dataset.line || el.dataset.step) {
      const e = exList()[exIdx]; if (!e || !anim) return;
      if (el.dataset.line) { startAnim(e, el.dataset.line); renderBoard(); return; }
      if (el.dataset.step === "replay") { startAnim(e, anim.line); renderBoard(); return; }
      stopAnim();
      if (el.dataset.step === "back" && anim.ply > 0) anim.ply--;
      else if (el.dataset.step === "fwd" && anim.ply < anim.steps.length - 1) { anim.ply++; anim.slide = true; }
      renderBoard(); return;
    }
    if (el.dataset.tck) { clearAnim(); tcKey = el.dataset.tck; R = RS[tcKey]; exFilter = "all"; exIdx = 0; sel = null; solved = false; msg = ""; reveal = false; render(); return; }
    if (el.dataset.pane) { goPane(el.dataset.pane); return; }
    if (el.dataset.run === "cancel") { if (runCtl) runCtl.abort(); return; }
    if (el.dataset.go === "report") { stMsg = ""; loadDemo(() => { if (DEMO) openReports(DEMO, false); }); return; }
    if (el.dataset.go === "last") { const L = lastRun(); if (L && L.reports) openReports(L.reports, true); return; }
    if (el.dataset.go) { if (runCtl) runCtl.abort(); stMsg = ""; go(el.dataset.go); return; }
    if (el.dataset.site) { const n = $("#nick"); if (n) stNick = n.value; stSite = el.dataset.site; stMsg = ""; render(); return; }
    if (el.dataset.tc) { const n = $("#nick"); if (n) stNick = n.value; stTypes[el.dataset.tc] = !stTypes[el.dataset.tc]; render(); return; }
    if (el.dataset.lang) { const n = $("#nick"); if (n) stNick = n.value; lang = el.dataset.lang; try { localStorage.setItem("kfa-lang", lang); } catch (e) {} render(); return; }
    if (el.dataset.sq) { onSquare(el.dataset.sq); return; }
    const resetEx = () => { sel = null; solved = false; msg = ""; reveal = false; clearAnim(); };
    if (el.dataset.exCat) { exFilter = el.dataset.exCat; exIdx = 0; resetEx(); renderEx(); return; }
    if (el.dataset.gotoCat) { exFilter = el.dataset.gotoCat; exIdx = 0; resetEx(); goPane("puzzles"); return; }
    if (el.dataset.ex === "next") { exIdx = (exIdx + 1) % exList().length; resetEx(); renderEx(); }
    if (el.dataset.ex === "prev") { exIdx = (exIdx - 1 + exList().length) % exList().length; resetEx(); renderEx(); }
    if (el.dataset.ex === "show") { const e = exList()[exIdx]; reveal = true; sel = null; if (e) startAnim(e, "best"); renderEx(); }
  });
  function openReports(rs, live) { clearAnim(); useReports(rs, live); exFilter = "all"; exIdx = 0; sel = null; solved = false; msg = ""; reveal = false; go("report"); }
  document.addEventListener("submit", ev => { if (ev.target.id === "stf") { ev.preventDefault(); submitStart(); } });
  render();
})();
