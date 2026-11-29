# Views: map, fly, walk — design

Agreed with the owner on 2026-11-28. A change to how the city is looked at, not to what is
generated. It comes before buildings ("the Hard Stuff").

## Why

proccity is a toy, not a tool: the owner tweaks each stage's settings and then **observes** what
came out: from above, flying around, and above all **from the ground**, "to engage my imagination
and let me imagine what it would be like to live in this city."

The current view is an orbit camera, and it fails at both:

- **Zoom is inconsistent.** OrbitControls circles one invisible point (set at the site's centre on
  load) and stops 20 m from it. Each scroll step moves a fixed share of the distance to that point,
  so steps shrink to nothing near it. Panning moves the point in the screen's plane, leaving it
  floating over valleys or buried under hills, so how close you can get seems random.
- **Close up, everything is coarse.** Every stage below terrain is painted into one 4096 px
  texture over the whole site: 2.4 m a pixel at 10 km. A local street is a blurry smear from eye
  level. No single texture can serve both the whole city and a person standing in it.

## Goals

- **Three views**, each with its own controls:
  - **Map:** straight down; drag to pan, scroll to zoom towards the cursor, smoothly at every height.
  - **Fly:** a free camera over the city, from overhead to the horizon; never underground.
  - **Walk:** first person (FPS model: keyboard moves, mouse looks) at eye height, **held to the road
    network**.
- **Sharp at every distance.** Painted detail (districts through lots) has crisp edges from 1 km up
  down to eye level, via a **cascade of painted tiles around the camera**.
- **Walk is only for a finished city**: available when the city is generated through the last stage
  (lots today; buildings later). The owner: "we don't want to walk until we have something to walk
  through", and that won't change.
- **Walk at true heights** (exaggeration 1×), with a sky and haze.
- **Seams for later**, built now because they cost nothing extra:
  - the walking constraint is a separate rule on top of free movement, so it can be loosened
    (paths, open ground) without rewriting the walker;
  - painting stays a pure function of footprints and colours, outside Three.js, the same rule the
    stages follow (an export to glTF is a theoretical future the owner wants kept possible).

## Non-goals

- Buildings, or anything else standing on lots. **Nothing fakes a later stage** (the owner): lots
  look as they do on the map, flat zone colours.
- Road cross-sections (kerbs, sidewalks, lane markings): not designed yet, so roads stay flat
  painted strips at their width.
- Walking off roads; footpaths (parked); collisions other than the road edge.
- Street names and signs (the naming topic, next).
- Export (theoretical).
- Touch and gamepad controls; day and night.
- Retuning the ground shader's noise for eye level.

## Anti-goals

- A view that fakes what isn't generated.
- Frame rate falling when flying or walking at 10 km (the owner's laptop, Chrome on Linux, WebGPU or
  WebGL 2).
- Blurry patches or pop-in that stays: a coarser tile may show briefly while a finer one paints,
  never for long.
- Generation or the saved city changing in any way.

## Approaches considered (sharpness close up)

1. **Cascade of painted tiles around the camera (chosen).** Nested square textures centred on the
   camera, each twice the extent of the one inside it at the same pixel count, the outermost being
   today's whole-site texture. Repainted from the footprints in a worker as the camera moves.
   Reuses `rasterise.ts`, adds no triangles, nothing laid on the ground to z-fight, and sharpens
   map and fly as well as walk. Costs repainting that has to keep pace with flying.
2. **Real geometry near the camera.** Lots and streets as meshes draped on the ground, tiled.
   Tens of thousands of polygons spent on flat colour, and z-fighting against the curved ground. The
   right tool for buildings, which will get their own geometry layer.
3. **Exact edges in the shader.** Each pixel looks up its lot in a GPU-side polygon index. Perfect
   edges, no repainting, but the hardest to build and debug for flat colour.

The owner had no strong intuition and took Claude's recommendation, 1, reasoning that flat colour is
a painting problem.

For walking, the owner chose the FPS model over following streets and over both. For lots, flat zone
colour over plausible ground (lawns, paving) and over placeholder boxes.

## Design

### Views and switching

A toolbar control picks **Map**, **Fly** or **Walk** (Walk greyed out until the city is generated
through the last stage, with a tooltip saying why). Map and fly work at every stage, with picking,
hover and selection as today. Fly is the default and opens framed as today's three-quarter view.

- **Entering walk:** click "Walk", then click a road in map or fly view to drop in there, facing
  along it. A click off the road network drops in at the nearest road point.
- **Leaving walk:** a key or the toolbar returns to fly, placed above and behind where you stood.
  `Esc` releases the mouse (the browser's pointer lock rule) without leaving walk.
- Regenerating or changing stage while walking leaves walk for fly (the city under you changed, and
  walk may no longer be available).

### Map

An orthographic camera looking straight down. Left drag pans (the ground point under the cursor stays
under it); scroll zooms towards the cursor by a fixed factor per step, from the whole site down to
about 20 m across. North stays up. The exaggeration slider still applies (it shows as shading).

### Fly

A perspective camera with its own controls, replacing OrbitControls:

- **Look:** right drag turns and tilts the view in place.
- **Pan:** left drag moves the camera over the ground, keeping the grabbed ground point under the
  cursor.
- **Zoom:** scroll moves towards the ground point under the cursor, a share of the distance to
  *that point* (not to a hidden pivot), so it never stalls and always goes where you point. Over the
  sky it moves along the view direction by a share of the height.
- **Keys:** WASD moves horizontally, Q/E down and up, at a speed proportional to height above the
  ground.
- **Clearance:** never below the ground as drawn plus 2 m.

### Walk

- **Camera:** eye 1.7 m above the ground as drawn **at 1×**: entering walk rebuilds the view at 1×
  and disables the Height × slider; leaving restores it. Pointer lock for looking; pitch limited to
  ±85°.
- **Movement:** WASD at **2 m/s**, Shift for **8 m/s** (Claude's call: a 10 km city on foot at
  1.4 m/s is tedious for a toy).
- **The road network:** the union of road footprints: arterial strips, collector and local strips,
  bridges. A pure module (`scene/walk/`) holds the constraint: given a position and an intended
  move, return the allowed position, **sliding along the road's edge** rather than stopping dead.
  Movement itself knows nothing of roads, so loosening the rule later is a change to the constraint
  alone.
- **Height:** the ground as drawn at 1×, smoothed so the eye doesn't jolt over the terrain's
  facets. On a bridge, the deck's height (as `arterials.ts` lays it).
- **Sky and haze:** a sky gradient (lighter at the horizon) instead of a flat background, and fog
  tuned for eye level (Claude's call: haze ending around 3 km), which also hides the site's edge
  from most of the city. Near the edge, the edge shows.

### The tile cascade

- **Levels:** square textures centred on the camera's ground focus (the point under the camera in
  map, the ground point at screen centre in fly, the walker in walk). The innermost is about
  **0.1 m a pixel**; each level doubles in extent at the same pixel count (2048² as a starting point:
  205 m, 410 m, … until a level covers the site, which is today's whole-site texture). At 10 km
  that's about seven levels.
- **Snapping:** each level's centre snaps to a grid of its own size / 8, so a level is repainted
  only when the focus crosses a grid line, and its pixels stay put (no shimmer).
- **Which levels are live:** in map and fly, levels much finer than a screen pixel at the focus are
  skipped (nothing to gain). In walk, all are live.
- **Painting:** in a **paint worker**. When a view is built, the worker receives the painted
  footprints and colours once (the `polys` lists the tinted renderers build today), flattened into
  typed arrays, and indexes them by bounding box. Then each repaint is a window of
  `rasterise(polys, minX, minZ, size, px)` (it already takes a window). Results come back as
  transferred buffers. Newest request wins, as with generation.
- **Shading:** the ground shader samples the finest level that contains the pixel's ground point
  and is ready, cross-fading to the next level over the outer eighth of each level so boundaries
  don't show. Until a level is painted, the next coarser one shows.
- **All tinted stages use it:** `tintedTerrain` becomes the one place that hands its `polys` to the
  cascade, so districts, arterials, sub-districts, blocks and lots all sharpen.
- **Arterial ribbons:** once arterial strips are painted sharp, the draped ribbons, added because
  painted roads vanished at 30 km, are dropped at the tinted stages, except **bridge decks**, which
  are real structures over water. (Claude's call: ribbons sampled every site/300 float over or sink
  into the curved ground at eye level.) The arterials stage keeps its ribbons only if the painted
  strips turn out to read worse from far off.

### Performance targets

- 60 fps walking and flying at 10 km on the owner's laptop; no worse than today in map and fly.
- The innermost level repaints in under 50 ms. A walker crosses its snap step in about 2.5 s at
  walking pace and 0.6 s running.
- Building a view (worker hand-off and index) adds under 300 ms.

## Testing

Vitest on the pure modules: cascade layout (levels, snapping, which repaint for a given move),
windowed painting through the index (same pixels as painting everything), the walk constraint
(stays on the network, slides along edges, crosses junctions and bridges), and fly clearance and
zoom-to-point maths. Views and shaders are checked by rendering (headless Chrome over CDP), and by
the owner's eyes.

## Left to the builder

- Texture arrays versus separate textures per level; exact pixel counts and fade widths.
- Whether to repaint whole levels or only newly exposed strips (toroidal update), if whole levels
  miss the 50 ms target.
- How the walk constraint indexes the road network (road footprints are polygons in the tree;
  `data.roads` and `data.streets` hold centrelines and widths).
- Key bindings beyond those named, and the toolbar's look.

## Claude's calls, for the owner to check

- Walk speeds 2 and 8 m/s.
- Haze ending around 3 km, hiding the site's edge from most places rather than adding anything
  beyond it.
- Arterial ribbons dropped in favour of painted strips (bridge decks stay).
- Fly is the default view; map is north-up and orthographic.
- Leaving walk drops you above and behind where you stood, in fly.

## As built (2026-11-28)

- **Cascade:** 1024² levels (the spec's 2048 was a starting point), innermost 0.1 m a pixel, 7
  levels at 10 km and capped at 8. The innermost repaints in about 33 ms (Node, seed 1); packing
  21,500 footprints for the worker takes 15 ms and indexing them 25 ms.
- **Arterial strips are painted** at every tinted stage (the arterials stage too, at 4096 px rather
  than 1024), and the ribbons are gone; bridge decks stay and give `BuiltView.surfaceAt` its heights.
  A 30 km city wasn't generated to check far-off arterials: a 25 m road is about 3.4 pixels of the
  4096 px texture there.
- **Camera floor:** fly keeps above `BuiltView.floorAt`: ground, deck or water surface (water by a
  512 px index raster). Zooming over water first dived to the riverbed.
- **Dropping in** faces along the road the way with more room. Of 300 random drops on seed 1, 41
  faced off a road's end and couldn't walk forward; none after. Drops land 0.25 m inside the edge.
- **Frame rate** couldn't be measured meaningfully: headless Chrome renders in software (25 fps
  in both fly and walk). For the owner's eyes on real hardware.
- **Smooth edges (the owner asked, after seeing it):** at eye level the 0.1 m pixels showed as
  stair-steps along edges a few metres away. Levels are now painted 3×3 supersampled, colours
  averaged by alpha (no dark fringe, no seam where footprints meet). `rasterise` fills spans as
  32-bit words, which cut the innermost plain paint from ~32 ms to ~5 ms, so the supersampled level
  takes about 90 ms (4×4 cost about the same but allocates 67 MB a paint).
