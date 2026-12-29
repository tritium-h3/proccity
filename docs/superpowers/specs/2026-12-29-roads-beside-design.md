# Roads that would run beside another

Status: built (`stages/arterials/beside.ts`, and the last step of `stages/arterials/stage.ts`).

**The problem** (the owner, 2026-12-29): arterials along a border could be messy, two of them lying almost on top of each other
with a thin wedge between. In 100 cities at the defaults, 14 had some, up to 760 m long.

**The question behind it**: what happens when a road would run beside one that's there? Each road is laid by a rule of its own
(border roads, through roads, spokes to a town center, tees, joins), and what each checked was its own case: a border road the
neighbor had laid already, through roads meeting at a gateway. Spokes, joins and tees checked nothing, and they made most of them.

**The answer, once, for all of them**: they share it. Once every road is laid, the lines are gone over, whatever laid them:

- A stretch is *beside* another road when it's within 2.5 road widths of it and within about 25° of its direction, for at least 2
  road widths. A road carrying on from another's end isn't.
- The lesser road (the order loops are opened in: joins and tees first, through roads last; then the shorter) gives up the stretch.
  What's left of it turns to meet the other at the Junction angle, curving with the Curve radius where there's room.
- Whatever ended on that stretch carries on to what's left, and a tip nothing else reaches any more is cut back to where the two meet.
- Never a bridge's, never the way off the site, and never where it would leave a dead end, split the network, leave a district
  with no road, or lay a road on water. Then the other road is tried, and else they stay (`beside` in the stats; `shared` counts
  those that were made to).

It adds no roads and draws nothing at random, so a city with no such stretch is the very city it was.

**Left**: 5 cities in 300, one with a road crossing the river right beside a bridge.
