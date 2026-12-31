# Street furniture

**`stages/furniture/`: street furniture**, the last stage (its own rule, `curbside`, and stage: the owner). An overlay on
the streets. The piece is a **block side** (`sides.ts`: one side of a street between junctions, or a median), not a region:
known by its street's piece and a path (`block:3/side:left`, in `Override.piece`); a value may also be set on the whole street block (`block:3`). Tree shape, lights and power lines are drawn on the
**district**, whether it's tree-lined and the lines' side on the **route**; `data.furniture`, on the district, sub-district or street piece it's drawn for, holds those and, `inside` a street's by path, only what a user made
different on a block side (`furnitureOf` gathers them). `place.ts` works out where things stand when drawn, most important first, clear of driveways, crosswalks and
bridges. The owner: **mostly boulevards are tree-lined**, suburbs too
(`LINED`: by street category and district type, never by name). Bus shelters, benches and trash cans are drawn the same way
(`ALONG`), sparingly (the owner: judicious with props); hydrants on the district, its sub-districts on wells
apart. Signals and stop signs follow `junction.control` (`Placer.at`). `scene/furniture/`: `models.ts`, and
`detail.ts`, which makes 200 m chunks near the camera, one instanced mesh a model (a light is a post, stretched, and a head at its own size: never stretch what isn't upright).

**Trees off the street** (`planting.ts`): in parks, woods, orchards, meadows, civic grounds and behind rural houses. Nothing is stored or decided: they're worked
out when drawn, from each piece's id, a place at a time, so any chunk is had alone and comes out the same.
