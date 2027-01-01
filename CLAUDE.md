# proccity — procedural 3D cities in the browser

A standalone project (own repo, own service, own ports) linked from the `pages` gallery.
Conventions follow `~/.claude/CLAUDE.md`; this file covers what's specific here.

A **shape grammar** for cities, built in stages: terrain → districts → arterials → sub-districts → blocks → lots → lot
layout → buildings → streets → street furniture. Each stage **divides** the pieces the previous one produced, never adds,
and leaves a person a place to stop and look. Each real stage is designed with the owner, one at a time.

## Where things are written down

- **`docs/architecture.md` is how it works, overall**: the words (piece, level, rule, decision, declare, settle, refuse, …),
  the principles, and **where the code still departs**. Read it first and use its words. When you rework a part, move it
  toward the principles and update the list of departures.
- **Each folder of `src/` has a `CLAUDE.md`** with how that part works, why, and what was tried and dropped. **Read a folder's
  before changing it, and keep it true when you do.** Keep detail there, not here.
- `docs/superpowers/specs/`: designs, by date. Each is a record of what was agreed then; `README.md` there says which have been replaced.
- `docs/notes/zoningBlocks.md`: the owner's zoning notes, the source of truth for zones.
- `docs/city-report/`: what 20 generated cities come to (land, density, people, what went wrong), with maps. **When a stage's rules change, run
  `npx tsx scripts/city-report/index.ts`** (about a minute) on the branch: it compares with `main`. Look at the maps too, and commit what it writes.
- `docs/2026-12-31-review.md`: what a review of the whole project found, and what's still to do about it.

| folder | |
|---|---|
| `doc/` | the city document: the tree of regions and what's stored |
| `grammar/` | pure geometry: polygons, lines, clipping, the partition check |
| `stages/` | the stage contract, decisions and who declared them; a folder for each stage |
| `levels/` | the grammar below a lot: layouts, buildings, down to windows; the one kernel (`decide.ts`) |
| `naming/` | names of everything |
| `pipeline/` | running the rules, in a worker, and again only where an edit reaches |
| `editor/` | React: the tree, the inspector, undo |
| `scene/` | Three.js: views, paint, buildings and streets near the camera |
| `tour/` | views of a finished city, chosen and captioned; places worth a look |
| `bench/` | a dev tool: one structure on a sample lot |
| `storage/`, `server/` | saving; the production server |

## Principles (the owner's)

- **When something new doesn't fit, adjusting the architecture is much preferred to an exception**: this is a framework for
  generating things. But it's a preference, not a law. Where an exception makes sense, the architecture isn't reworked for one case.
- **Before fixing one case, ask what general question it's an instance of**, and answer that first; then decide how much to
  build. Recalculation is the example: asking "which stages can run for one lot?" took three mechanisms, where "what is each
  piece handed?" needs one (`2026-12-28-handed-down-design.md`).
- **Decisions, not forms.** A row house is mandated party walls; a tower is a style. A decision is named for the level that uses
  it (`level.value`), made by default at the lowest level whose pieces must agree on it, and may be declared at any level above.
  Rules only narrow what's declared above them; a user may override it.
- **A saved thing is a description, never a seed**: a starting level plus its decisions, rebuilding the same every time.
- **Refusals climb, within a stage only.** What gives up at a stage's boundary is a mistake in how it was planned, and is logged:
  run `scripts/gave-up.ts` when a stage's rules change, and tell the owner what it shows. **Empty space is always a fine fallback.**
- **We're exploring: saved data is never kept compatible.** Change formats freely and regenerate; no versions or migrations.
- **An edit changes only what it must, and gives exactly what making the whole city again would.** Keep layout and building local to a lot.
- **Shapes are convex**; anything else is several of them.
- Fine detail is cosmetic and belongs in the shaders, never in the geometry.

## Scale

Sites are **10 km** by default (5–60 km), with 1.8 km terrain cells, regions of 2,500 ha and districts of 350 ha, grown over cells of 100 ha. Many rules
were first tuned at 2 km (`SMALL_SCALE`) or 30 km (`LARGE_SCALE`, both in `stages/testing.ts`), with many more districts.
**Layout distances derive from a setting** (cell size, river width, district size, spacing, site size); physical things don't scale
(road widths, grades, vertical tolerances). When a scale changes, look at the city again as well as at the tests.
Seed 1 at 10 km takes about 10 s in the browser, its blocks made by up to 8 workers, and 20–25 s in one thread (tests, scripts): blocks, lots, layouts and buildings are most of it. The save is 91 MB, about 12 MB gzipped.

## Dev

**Git:** agents manage the repo. Feature work goes on a branch with a commit per task;
`main` takes merged work. Pushing to GitHub needs the owner's OK.

Runs as the systemd user service **`proccity`**. `npm run dev` runs `vite build --watch` and
`tsx watch ./src/server.ts` via `concurrently`:
- HTTPS (app + API) **5281**, HTTP→HTTPS redirect **5280**. The router maps external **444 → 5281**
  and **81 → 5280** (`PUBLIC_PORTS`, pages' 443/80 pattern one up), so the public URL is
  `https://samarkand.hopto.org:444` and the redirect points there. 5282 is retired but stays
  reserved.
- `npm run dev:restart`, `systemctl --user status proccity`, `journalctl --user -u proccity -f`
- `npm test`, `npm run typecheck` (TypeScript 7), `npm run lint` (**oxlint**:
  typescript-eslint doesn't support TS 7 yet; oxlint is silent when clean),
  `npm run build` (the ~1 MB chunk warning is Three.js and expected).

**Save, then refresh.** There's no hot reload. A save rebuilds `dist/` in well under a second
(`[web] built in …` in the journal). The service runs a **production** build (`npm run dev` sets
`NODE_ENV=production` on `vite build --watch`: the unit's environment says development, and `--mode`
alone doesn't change React's build or `import.meta.env.DEV`), so the
`import.meta.env.DEV` aids (the worker's partition check, the terrain mesh timing log) are
off there. Tests still cover the partition invariant. The source isn't served, so if the
browser doesn't match the source, check the journal for a build error or compare
`dist/assets` timestamps; `npm run dev:restart` rebuilds from scratch.

**A change to `vite.config.ts` needs `npm run dev:restart`:** the watch build keeps the config it
started with (a new page entry was dropped until the restart).

**Screenshot check:** the bench renders blank under `--virtual-time-budget` (async GPU init); drive
Chrome in real time over CDP instead (`Emulation.setDeviceMetricsOverride`, `Page.navigate`, wait,
`Page.captureScreenshot`). Start Chrome as `setpriv --pdeathsig KILL google-chrome …`, so it dies with the script however that ends:
one left behind keeps rendering the city in software. Headless Chrome's capture is 87px taller than the page viewport, so
a dark strip along the bottom is an artifact, not a layout bug. Pass a window height
87px larger than the viewport you want:
`google-chrome --headless=new --no-sandbox --ignore-certificate-errors --hide-scrollbars
--enable-unsafe-swiftshader --window-size=1200,907 --virtual-time-budget=12000
--screenshot=<out>.png https://localhost:5281/`
