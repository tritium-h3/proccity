# The scene

**`scene/`: three views** (`docs/superpowers/specs/2026-11-28-views-design.md`), each with its
own camera and controls in `scene/controls/`; the toolbar switches them. The orbit camera is gone
(its zoom stalled near an invisible pivot that panning left floating or buried).
- **Map** (`map.ts`): orthographic, straight down, north up; drag pans, the wheel zooms about the
  cursor by a fixed factor (20 m to 1.2 × the site across). No fog (it's by depth, and the camera
  sits two site-widths up).
- **Fly** (`fly.ts`, the default): right drag looks, left drag moves with the grabbed point under
  the cursor, the wheel moves 15% of the way to the ground point under the cursor, WASD and Q/E
  at a speed growing with height. Never below `BuiltView.floorAt` + 2 m (the ground, a bridge deck,
  or the water surface: the riverbed let the camera dive under water). With a piece selected and in view (`pivot`), right drag
  turns about it and the wheel nears it, or the point on it under the cursor; the keys and left drag are the same always.
- **Selecting a piece goes to a good view of it** (`frame`; the owner: the view is less freeform). `controls/frame.ts` is the pure
  part: `framing` keeps the heading there is, at a fixed tilt and far enough to have the piece in 60% of the view, and turns (then looks
  from higher) only where buildings or the ground hide it; a wall or window is seen from the way it faces. `wellFramed`: what's in view,
  big and clear enough already moves nothing. `subject.ts` says which points to have in view: a piece with the buildings on it, 70 m of a
  street round where it was picked, a part of a building. Going there is a `glide` (`goFly`, `goMap`; 0.6 to 1.2 s, rising on a long
  way; a cut with reduced motion), which any press, scroll or key of the user's ends (`stay`). Meanwhile `camera()` says where it's going, so selecting
  something is one step for the browser. Walking, nothing is framed.
- **Walk** (`walk.ts`): first person, 1.7 m up, 2 m/s (Shift 8), pointer lock to look, F back to
  fly. **Only for a city generated through the last stage** (the owner: there must be something
  to walk through). Choosing Walk waits for a click on the ground; the walker drops onto the
  nearest road, facing along it the way with more room (dropped near a road's end, facing off it,
  forward went nowhere). With a
  sky gradient (`scene.backgroundNode`) and fog to 3 km in the horizon's color. Changing the city
  or stage while walking returns to fly. **Where you may walk is `walk/network.ts`** (road strips
  and bridges), kept apart from movement so it can be loosened later (paths, open ground): `move`
  slides along a road's edge, `nearest`, `room`. No picking or hover while walking. A place card shows
  where you are like an address (`walk/locate.ts`): the nearest lot fronting the road underfoot (its
  number counts as you walk; else the road's name), then district and city.
- **Map labels** (`labels/`), styled after a modern map app (the owner: a guide, not a clone): a 2D
  canvas over the map view. `sources.ts` gathers, per city view, district names (at a point well inside
  each) and road names along their centerlines by route, only for stages up to the one shown.
  `layout.ts` places them each frame the map moves: road classes appear as you zoom in (`SHOW_BELOW`:
  arterials under 8 m/px, collectors 2.2, locals 1), along the road and upright, repeated along long
  roads, only where the road is straight enough, never overlapping (rotated boxes). Districts lead
  zoomed out, streets zoomed in. Candidates are spaced in ground meters, so labels hold still while
  panning. Under 3 ms a frame at 10 km.
- **Near the camera, the paint is drawn for each view** (`cascade/sharp.ts`): a texture's pixel there covers 5–11 of
  the screen's, however large the textures. The worker turns the footprints in a window (400 m walking, more with
  height) into triangles in paint order (`paint/mesh.ts`), and whenever the view changes they're drawn with the
  camera's own projection, lying on a level plane near the ground, into a texture 1.5× as fine as the screen. The
  ground shader looks a point up by its x and z on that plane, so it's exact on uneven ground. The cascade shows
  beyond the window and until it's ready. (Its material needs `forceSinglePass`: two-pass double-sided drawing
  breaks the paint order.)
- **The cascade** (`cascade/`): painted stages are sharp from far off down to eye level. Up to 8
  textures of 1024² centered on the camera's ground focus, the innermost 0.1 m a pixel (mipmapped, anisotropic), each twice
  the one inside it, snapped to an eighth of their size; the site-wide texture stays outermost.
  `tintedTerrain` hands its footprints to it; the **paint worker** (`paint/worker.ts`, polygons
  indexed by box in `paint/index.ts`) repaints levels as the focus moves, newest view and placement
  win, and the ground shader layers levels coarse to fine, fading over each one's outer eighth.
  Levels are painted **3×3 supersampled** (colors averaged by alpha, so edges blend without a dark
  fringe and shared edges leave no seam): 0.1 m pixels showed as stair-steps at eye level. The
  innermost repaints in about 90 ms at 10 km; `rasterize` fills spans as 32-bit words, which made
  painting 3–6× faster. Levels much finer than a screen pixel are skipped in map and fly; walking
  paints them all.

`cityScene.ts` (renderer, cameras, modes, picking, outlines; `camera`, `lookFrom` and `onRest` say where the camera is, put it back, and tell
when it has come to rest, and whether it went there by itself (`led`), for the address; `onHover` tells what's under the cursor, and `hover` outlines a piece as if it were), `view.ts`
(**`setView` draws again only what looks otherwise**, whatever the edit; only the land itself changing (or another stage
or height shown) draws it all. `changedPieces` tells which pieces differ, are new or are gone, and `declaredAnew` where
users declare something else (a building may look otherwise though nothing stored on it differs). What's painted is a
`Picture` (`paint/picture.ts`), keyed by what it's of (a piece, a road, a junction): keys whose paint differs are
swapped, in the page and in the paint worker, and what overlaps is painted in an order that comes from the keys, never
from when it was made. **A renderer says what one piece paints** (`Paints`), and the same rule draws and updates. The
worker repaints the site texture's squares that were touched (`paint/tiles.ts`). Buildings' 200 m chunks are made again
where one looks otherwise, old detail staying until the new is derived. An updated view must be the very one drawn from
nothing: `update*.test.ts` compare them for real edits (paint, boxes, bridges, curbs, furniture), going on to a stage, rerolling and clearing, and their undoing. **Whatever the view remembers can go stale: a new way for the city to change gets a test there**;
a stage's first pieces make another view (`stageShown`: the page shows a stage before it's made); a cascade level painted before an edit and now too fine to repaint is hidden;
shows the site plus the current stage's regions; `groundHeightAt`; outlines drape over
the ground), `slabMesh.ts` (merged mesh with a face → node lookup). The terrain renderer
merges every region's `ground` into one mesh, then smooths it at draw time
(`scene/smoothMesh.ts`, pure and tested). Normals are Laplacian-smoothed. Edges are split
and curved (Phong) by up to 1.25 m × √(site/2 km), about 4.8 m at 30 km, but **only where
curving moves the surface at least 0.3 m × the same factor** (`CURVE_MIN`), never at water.
The curve scales because 1.8 km triangles curved by 1.25 m still looked faceted; the owner
approved the look. Outlines drape on the ground as drawn (`BuiltView.groundAt`,
`heightSampler`), not on the stored surface, or the curve buries them. Triangles are cut to match their split edges, so
there are no cracks. Water surfaces are drawn from their outlines alone. It renders with a
**TSL node material** (`three/tsl`). Per-pixel noise is read from a baked seamless tile
(`scene/noiseTile.ts`, four channels):
- kind colors blended by two-octave jittered weights, for ragged edges;
- color variation, and a ragged wet-sand band at sea level.

The bump stays procedural (one noise per pixel): a bump read from the tile showed a regular
cross-hatch. Noise displacement is ≤ 0.75 m, added to the drawn positions (not in the shader), so what stands on the ground stands on it as drawn. (At 2 km, with the curve, that's the 2 m cosmetic budget;
the curve's share grows with the site, above.) There's also animated water. It picks by ground point (`nodeIdAt`)
rather than by face. The sun's shadow box follows the view (`updateShadowBox`): 300 m across up to the whole site by the
camera's distance to what it looks at, snapped (powers of √2, centers to an eighth), redrawn only when it
steps or for a second after the city changes (`shadow.autoUpdate = false`), with biases in meters: depth
bias as a share of the box's depth range (a fixed share of ~2 km detached shadows from their objects), normal
bias about the filter's reach (`scene/softShadow.ts`, a smooth 5×5); a site-wide box left massing boxes' walls streaked. No shadows in the map view. The pixel ratio is capped at 1.5 unless the Sharpness setting says otherwise. Stage renderers live in
`scene/renderers/`, **not on the stage**,
so the worker never bundles Three.js. The current stage's regions cover the site
completely, so the site ground isn't drawn under them; drawing both z-fights. The districts
renderer reuses the terrain renderer (`buildTerrain` with a tint) and colors it from a
texture baked from the district footprints (`scene/rasterize.ts`, shared via
`renderers/tint.ts`), so **districts add no triangles**. Arterials tint superblocks with their
district's color and paint road strips near-black. Sub-districts tint the same way, paler as the
step falls. Blocks tint zones and streets; lots tint like blocks, each lot's color nudged ±6% so
neighbors read apart, open ground muted green. Every tinted stage uses a 4096 px site texture
(2.4 m a pixel at 10 km) plus the cascade. **Roads are painted, not geometry:** arterial ribbons
(draped every site/300) were dropped once the cascade made painted strips sharp, since at eye
level they floated over or sank into the curved ground. **Bridge decks** stay geometry
(`addBridges`), and their heights feed `BuiltView.surfaceAt`.
The cameras' depth ranges, zoom limits, shadow depth range and bias, and the shader's noise
frequencies all follow the site size. **No hover work runs while a mouse button is held,**
and the hover outline is rebuilt only when the hovered region changes. Rebuilding it every
frame of a drag made moving the camera crawl at 30 km.

## Made ahead

What's drawn near the camera (buildings in detail, curbs, things along the streets, the painted ground) takes seconds to make where a view is new, mostly the
chunks of buildings in full: about 7 s of a worker's time. So it's made before it's needed, and kept after:

- **`Ahead`** (`renderers/index.ts`) says where the camera is going: `now`, the rest of the view it's in where that's known, and `next`, the views to
  come. Every `Live` is given it each frame, makes what's near the camera first, then with time to spare what's ahead, and says whether it's `ready` for a place.
  The cascade does the same with `Focus`. `whereTo` in `cityScene.ts` is the one place that decides it: the tour's views, or the end of a glide.
- **In a view that's known, detail is settled for all of it**: each chunk is shown as its nearest moment needs, so nothing changes on the way.
- **What was made is kept** for going back, up to a limit (`KEEP`: 160 MB of buildings, 12 painted levels), the longest unused going first. An edit drops what it changes.
- Work ahead never delays what's near: it leaves a worker free, and is painted only when nothing else is waiting.

Anything else that knows where the camera will go says so in `whereTo`; anything new that's made near the camera is a `Live`.

## The tour

`show.ts` plays the views `src/tour/` chooses; `editor/Tour.tsx` chooses two ahead. The next fades in over a still of the last frame (drawing two views at once would take two
of everything), once it's ready: until then the one before goes on moving, for 5 s at most. While it plays, the camera is the show's: `cameraNow` goes on giving where the
user was, so the address doesn't change, and leaving goes back there unless the tour was stopped to `stay`.

## Three.js notes

- **Import from `three/webgpu`, not `three`.** `WebGPURenderer` uses WebGPU where available
  and falls back to WebGL 2 by itself. Vite aliases bare `three` to `three/webgpu` so
  addons (`three/addons/...`, none in use now) share the same copy. The UI shows which backend is active.
- Three changes API between releases. Check the installed source in `node_modules/three`
  before relying on memory (e.g. `PCFSoftShadowMap` was removed in r186).
- `WebGPURenderer` doesn't support `LineLoop`. Use a `Line` with the first point repeated.
- **A blank canvas with "WebGPU" in the panel means the GPU device was lost.** Seen
  2026-11-20 on the owner's laptop (Chrome/Linux, hybrid NVIDIA 3050 Ti, experimental
  WebGPU flags on): `VK_ERROR_OUT_OF_DEVICE_MEMORY` even for a raw WebGPU clear with no
  Three.js. That's an environment problem, not ours. The owner turned the flags off
  rather than have us add a device-loss → WebGL fallback. Don't re-propose it unprompted.
- Headless Chrome: default flags give WebGL 2 only. `--enable-unsafe-webgpu
  --enable-features=Vulkan` gives a SwiftShader WebGPU adapter whose device is lost
  immediately, even for raw WebGPU, so it **can't test WebGPU rendering**.
  `--virtual-time-budget` stalls async GPU init, so drive Chrome in real time over CDP
  (`--remote-debugging-port`) when you need console output from GPU code, or to click
  through the editor (React range inputs need the native value setter plus `input`/`change`
  events). Use a persistent `--user-data-dir` to test IndexedDB across reloads.
