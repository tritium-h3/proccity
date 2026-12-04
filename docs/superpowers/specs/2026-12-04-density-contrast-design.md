# Density contrast: tight town cores, large suburban lots, sparse rural land

2026-12-04. Changes block spacing (blocks stage) and lot size (lots stage).

## Problem

The owner: there's not enough difference in density between town centres and suburban or rural
land, and every type has too many lots per block. A measurement of seeds 1–3 at 10 km
(`scripts/density-report.ts`) confirmed it:

| District (step) | Block | Lots per block | Typical lot | Lots per ha |
|---|---|---|---|---|
| Town core (4–5) | 2.1–2.7 ha | 18–19 | 630–750 m² | ~8 |
| Suburban (2–4) | 2.2–3.9 ha | 12–13 | 1,000–1,400 m² | ~4.5 |
| Rural (1) | 4.1 ha | 12 | 1,700 m² | ~3 |

There are two causes:
- Lot size is the zone's step-9 size × `lotFactor` = 2^((9−step)/8), which is only 2× at step 1.
- Block size runs on one geometric curve from the densest to the sparsest setting (70 × 160 m to
  150 × 500 m), so blocks grow at the same rate as lots. Town cores sit mid-ladder, so they get
  mid-sized blocks, and their H-zone lots were 1.4× the step-9 size.

## What the owner wants

1. Town cores and business districts: small blocks, **8–12 storefronts a block**.
2. Suburban: large lots.
3. Rural: very large lots, with **empty lots within a block**.
4. A table of block sizes per step **and** a way to scale them all, both in the panel.

## Design

### Blocks: a table per step

`STEP_BLOCKS` (`subdistricts/rules.ts`) gives each step 1–9 a block depth, block length and
collector spacing. It isn't monotonic: town cores (steps 4–5) get the smallest blocks, because a
financial district's towers want big ones.

The blocks stage has a **Block size ×** slider (0.5–2), plus every step's three numbers as
settings (`depth5`, `length5`, `collectors5`, …) that default to the table. Those fields carry a
`group` (`Step 5 · Town core / Business`); the panel collapses each group into a closed
`<details>`. `spacing(step, settings)` = the step's setting (else the table) × Block size.

The six densest/sparsest settings and `lotFactor` are retired. A saved city keeps its stored tree.
Its old keys stay in its settings unread, and regenerating it uses the table.

### Lots: size by zone

The zone carries the density, so a lot's size is mostly the zone's:
- H zones are narrow at any step (16 m storefronts; 14 m for HR);
- M and U zones stay as they were at step 9;
- big-lot zones are unchanged.

Only the **L zones** scale steeply with step, from the town core's edge (step 5) to rural
(step 1), because LR turns up in town cores, suburbs and rural land alike. LC and LO are LR with a
wider frontage. Lot size × still scales everything.

### Rural land isn't filled in

- **Open ground reach**: lots reach this many lot depths from an allowed road before the rest is
  open ground. It's 1 for rural and 2 elsewhere, as before, so rural blocks keep fields behind the
  roadside lots.
- **Vacant lots**: after cutting, each lot is vacant with its type's chance (the **Rural vacancy**
  setting, default 0.4, and **Suburban vacancy**, default 0.08; other types 0). The draw comes from
  the stage's stream, in block order. A vacant lot is still a lot, with its address and front, and
  carries `vacant: true` for buildings to skip. The renderer paints it in a field green, a little
  apart from open ground. Stats: `vacant`.

## Targets

These are checked with `scripts/density-report.ts` over seeds 1–3:
- Town core: blocks under 1 ha, 8–12 lots per block.
- Suburban: lots of about 0.2–0.3 ha, about 6–12 lots per block.
- Rural: lots of about 1 ha or more, with open ground and vacant lots visibly part of each block.
- Generation stays about as fast; the total lot count is expected to fall.

## Result (seeds 1–3, 10 km)

| District (step) | Block | Lots per block | Typical lot | Lots per ha | Open / vacant |
|---|---|---|---|---|---|
| Town core (4–5) | 0.47–0.58 ha | 8–9 | 500–520 m² | 15–16 | 5% / – |
| Town business (5–6) | 0.48–0.69 ha | 6–9 | 520 m² | 12 | 2% / – |
| Suburban 3 (most) | 2.4 ha | 6 | 3,000 m² | 2.6 | 2% / 8% |
| Suburban 4 | 0.59 ha | 4 | 1,200 m² | 6.9 | 1% / 8% |
| Rural (1) | 12.4 ha | 6 | 12,900 m² | 0.5 | 23% / 39% |

Lots per hectare now range about 30× from town core to rural (60× counting only built lots),
against 2.5× before. Urban and financial are about as before. Step 4 is shared by town cores and
suburbs, so Suburban High gets small blocks, set apart by its larger LR lots. Lots per city went
from 16–23k to 17–29k (more town lots), saves from 9–12 to 10–17 MB, and generation is 15–20%
slower (the blocks stage, with about 4× the town-core blocks).
