# Chess game analysis (browser version)

A player types a Chess.com or Lichess username. The browser loads their recent public games from the public APIs, runs Stockfish 19 (WebAssembly, single-threaded lite build) on the player's own device and shows a report in Russian, Kyrgyz and English: where points are lost, which tactics are missed, a training plan and puzzles from the player's own games.

No server code: `site/` is a static site.

- `site/engine/fetch.js`: games from the Chess.com and Lichess public APIs (one request at a time)
- `site/engine/analyse.js`: two-pass Stockfish analysis in a pool of Web Workers
- `site/engine/report.js`, `motifs.js`, `board.js`: the report rules (Lichess win% model, mistake types, tactic motifs, strengths)
- `site/engine/dynamics.js`: the Patterns tab (clock against the opponent, time losses by position, blunders by move number and by piece, blunder after blunder, score after wins and losses), computed from the same analysed games; texts in `site/i18n-dyn.js`
- `site/engine/live.js`: runs the whole pipeline, caches evaluations in localStorage
- `site/app.js`, `i18n.js`, `i18n-live.js`, `style.css`: the interface
- `site/demo-data.js`: a sample report, loaded only when someone opens the sample

- `site/engine/maia.js`: the rating buttons on the puzzle board; the Maia 3 model (5m) predicts the move people at a given rating play, run with ONNX Runtime Web

Third-party code: Stockfish (GPL-3.0, via stockfish.js 19.0.2), chess.js 1.4.0 (BSD-2-Clause), Maia 3 by CSSLab (AGPL-3.0; ONNX export from maia3-js 0.2.0, MIT) and ONNX Runtime Web 1.20.1 (MIT). See `site/licenses.html`.

Licence: the site's own code is licensed under the GNU Affero General Public License, version 3 (see `LICENSE`), because it uses the Maia 3 model under that licence.

Run locally: `cd site && python3 -m http.server 8000`, then open http://localhost:8000.
