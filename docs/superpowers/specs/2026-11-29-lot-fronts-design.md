# Lot fronts: the highest-order road (design)

**Date:** 2026-11-29 · **Status:** approved in conversation (the owner chose "front and cutting")

## Intent

Lots should favour fronting the same road (the owner). Roads get a **total order** in which a larger
road always beats a lesser one, and a lot's front is the highest-order road it's allowed to face. The
cutting follows the same order, so lots line up facing the bigger road and the side street gets only
the corner lots, rather than a lot being cut square to one street while it fronts another.

## Goals

- A total order on roads: **category first** (arterial > collector > local), then **the longer
  route**, then the route id (so it's total and stable). A road here is a route as named
  (`naming/routes.ts`), at the category of the segment the lot touches.
- **Front** (`front` attr, and the road a lot's address is on): the highest-order allowed road the lot
  runs along for at least **half its zone's target frontage**. (My call: a lot touching a road for a
  couple of metres at a rounded corner shouldn't front it.) If none qualifies, the allowed road it runs
  along furthest, as before.
- **Cutting**: square-to-street cuts try the piece's runs of allowed outline in road order, highest
  first (then longest), instead of longest first. Runs split where the road changes.

## Non-goals

- No change to which roads a zone may face (`FACES`), to lot sizes, the spine cut, open ground, or the
  minimum-frontage and aspect checks (they keep measuring any allowed frontage, merged across a corner).
- No change to blocks or road layout.

## Approaches

- **Front only** (rejected by the owner): relabel the front, keep the cuts. Small, but corner lots
  could be cut square to the side street while fronting the larger road.
- **Front and cutting** (chosen): the same order drives both, so the geometry agrees with the label.
  Lot layouts change wherever a block faces two allowed roads.

## Left to the builder

The rank's representation; how `outlineMap` carries it; stats for how many fronts are on each
category.

## As built (2026-11-29)

- **Cutting square to the highest road first was wrong**: on a test block it sliced deep strips
  running away from the road, which couldn't be divided again. What puts lots on the larger road is a
  **row cut**: a cut parallel to it, a lot deep, where the piece faces roads of different rank and
  reaches beyond 1.4 lot depths from the highest. Square cuts then try runs highest rank first.
- Seeds 1–3: 3–7% more lots, refused cuts down by about two-thirds, no unfronted or unaddressed lot,
  the stage's time unchanged (rank is cached with the outline's allowed stretches). Each block's lots
  front slightly fewer distinct roads (seed 1: 2.06 → 1.96).
