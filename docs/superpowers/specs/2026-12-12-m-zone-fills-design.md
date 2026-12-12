# M zones: big buildings that fill their lots — design

Approved by the owner, 2026-12-12 ("all of it looks good"), with the setback change below.

The owner: "That designation is supposed to be for *large* mid-rise (possibly low-rise) buildings. For
example: apartment complexes, malls (including strip malls and mini-malls), office buildings and office
parks. Right now they just look like somewhat larger low-density buildings. I think they should fill out
the lots, in general. We may need a few different fill schemes, including multiple structures on the lot."

## What's wrong now

An M lot (0.7–1.3 ha, about 160 × 70 m, or 75 × 75 m in urban districts) gets one building at most 60–80
m wide, set back and centered, with lawn, plaza or parking around it: 8–20% of the lot. Real M lots are
30–60% covered, often by several buildings.

## The fill: one decision, several schemes

Following "decisions, not forms", the scheme is a decision of the `layout` level, `layout.fill`, like
`layout.parking`: a value that changes what the layout cuts, not a separate level. Each scheme is a few
lines of the same cutting (bands across the lot, cut by depth from the front line), producing one or more
buildings, each handed to `massing` with its own context and doors, as the garage is today.

```
 perimeter (courtyard)    bars                    strip + pads            big box                 campus
 street ────────────      street ────────────     street ────────────     street ────────────     street ──────────
 ███████████████████      ░░░░░░░░░░░░░░░░░░      ▓▓   ░░░░░░░░░░   ▓▓     ░░░░░░░░░░░░░░░░░░     ░░░░░░░░░░░░░░░░
 █ ░ garden/court  ░█     ██████████████████      ▓▓  parking       ▓▓     ░ ████████████   ░     ░ ██████  ██████ ░
 █ ░░░░░░░░░░░░░░░ █      ░░ lawn ░░░░░░░░░░      ░░░░░░░░░░░░░░░░░░░     ░ ████████████   ░     ░ ██████  ██████ ░
 █                 █      ██████████████████      ███████████████████     ░ ████████████   ░     ░ parking/lawn   ░
 ████████   ████████      ░░░░░░░░░░░░░░░░░░      ███████████████████     ░ parking ░░░░░░░░     ░ ██████  ██████ ░
```

| fill | what it is | buildings | ground |
|---|---|---|---|
| `perimeter` | buildings line the street sides at the setback, wrapping the corners, around a courtyard; a gap at the back keeps it from enclosing a hole (courtyards are still refused) | one compound (bars meeting at corners), 12–18 m deep | courtyard garden or plaza; parking in it or none |
| `bars` | parallel slabs across the lot, spaced about their height apart | 2–4, each 12–18 m deep | lawn between, parking at the ends or behind |
| `strip` | a long low building along the back, parking in front, small pad buildings at the street corners | 1 long + 0–2 pads | parking |
| `box` | one big building, 35–60% of the lot | 1, up to the lot's width and two thirds of its depth | parking or plaza around |
| `campus` | a grid of separate buildings | 2–6 in 1–2 rows of 1–3 | parking or lawn between |

Decisions the schemes use (all `layout.*`, each among candidates that fit, so a scheme the lot can't take
is simply not offered, and `box` always fits):

- `layout.fill` itself, weighted by zone;
- `layout.building-depth` (the bars' depth for perimeter, bars and strip);
- `layout.count` (how many bars, pads or campus buildings);
- `layout.spacing` (the gap between buildings, by their height);
- `layout.setback`, `layout.height`, `layout.grounds`, `layout.parking`, as today.

| zone | fills (weights) | stories |
|---|---|---|
| MR, apartment complexes | perimeter 2, bars 2, campus 1 | 3–6 |
| MCR, apartments over shops | perimeter 3, box 1 | 3–6, shops on the street side |
| MC, malls, strip malls, mini-malls | strip 3, box 2, campus 1 | 1–2 (a mall up to 3) |
| MO, office buildings and parks | box 2, campus 2, bars 1 | 2–6 |

Heights drop for the low schemes (strip and campus pads 1–2 stories), so a strip mall reads as low and
long beside a 5-story office block.

## What doesn't change

- Every other zone keeps today's layout; U zones (towers) are left for the buildings stage's styles.
- Lots stay as they are (block-sized, square in urban districts).
- The stage stores each building as a region, as now; a lot may have several `building` children.

## The setback is a minimum (every zone)

The owner, approving: "setback is *minimum* setback, and it can go further: a 'box' can sit at the center
of the lot." So `layout.setback` is the least distance from the front line (a narrow range per zone, the
kind of number a zoning code gives, and what a row's block mandates), and a new decision,
`layout.placement`, puts the building a share of the depth it has to spare beyond it (0 at the setback, 1
against the back yard, 0.5 centered). Each zone keeps its old share range (houses a quarter to a half
back, M boxes centered); a row has no choice (its block's setback, so the row lines up) and a town-core
store stays on the street. Perimeter fills stand on the setback; strip malls sit at the back.

## Answers

1. The five fills and weights stand.
2. Perimeter: a gap at the back (a U), so no footprint holds a hole.
3. Coverage 30–60% stands (the box takes 35–60%).

## Pinned for later

The owner: decisions may become **ranges or choices given at higher levels and refined lower down** (a block
gives a setback range, the lot picks within it). The minimum setback is a local first case; the general
change belongs to `decide` and mandates and isn't designed yet.
