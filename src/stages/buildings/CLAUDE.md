# Buildings

**`stages/buildings/`: buildings** (`2026-12-12-buildings-stage-design.md`; the owner: decisions made at
generation, models derived when drawn, detail by view). Adds **no regions**: each building region gets
`data.building = { origin, shape, decisions }`, its description (the shape and doors as the layout
made them, in the lot's frame; `describe.ts` adds what's found on the way down to it). Per lot the layout is rebuilt from
`data.layout`, the first main building derived first (**decide-only**, `draw: false`), and the lot's other
buildings given its `LOT_DECISIONS` (style, wall and roof color: a garage looks like its house; stored on the lot, `data.alike`; a building whose
own style a user set is freed from them). A row
block decides `building.row` (uniform, one style, eclectic) and so the style and colors for its lots. A
building refusing everything keeps no description (drawn as the layout's box). Plinths from the block's
relief, asked all along a building's sides and inside (`groundUnder`, when drawn too): at its corners alone, long ones floated over dips. Seed 1: all 21.7k buildings described, about 8 s, and 14 MB of the save. A stage adding no regions shows the newest
regions before it (`view.ts`). Drawn by `scene/renderers/buildings.ts`: the layout's painted lots, and the
buildings in 200 m chunks (`scene/buildings/detail.ts`), each boxes colored from the decisions
(`appearance()`), coarse (walls as facade panels whose windows a shader draws) or full, by how large 10 m
looks (55 px full, 5 px coarse), derived in a worker pool (`scene/buildings/worker.ts`); the map view is
boxes only. Fences are derived and drawn in the same chunks (`FenceItem`), and not at all from afar.
`Rendered.live` carries what follows the camera to the frame loop. `scripts/chunk-report.ts`
measures chunks (a chunk of towers in full is 184k triangles, 2.5 s: lighten them first).
