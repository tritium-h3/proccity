# Districts

**`stages/districts/`:** each terrain land region is cut into districts (hills stay whole,
water gets none), and each district gets a type, which later limits its blocks' zones.
There's no height cap; height is per block.
- `rules.ts`: the eight types, the owner's **neighbor table** (the source of truth),
  terrain rules (hills Undeveloped; slopes at most Town core) and Growth budgets.
- `cut.ts`: seeded, Lloyd-relaxed Voronoi, cut sequentially so the pieces tile the region.
- `graph.ts`: touching districts (≥ 3 m shared) and travel costs (slopes ×2, hills ×4,
  water ×5 within 1.5 river widths).
- `fill.ts`: the puzzle fill. Anchors go first: the main center (type set by Growth), minor
  Town cores, Rural anchors far from every center, the user's pins, and hills. Then the rest
  fills nearest first: the table, terrain and budgets limit the choice, and it's weighted by
  expected density (falling 200 + 500·Growth m per rank). **A narrow Undeveloped patch
  doesn't hide a jump**; only hills or wide patches (over ~100 m) separate districts. If
  nothing fits there's a budget overflow or a repair, both counted in the site's stats.
  `assignStable` wraps it: the unpinned fill first, then each pin applied as is when it obeys
  the rules, with a refill only when it doesn't. So changing one district's type doesn't
  reroll the map.
- Partition tests allow 1 mm per meter of district outline, since Clipper's millimeter
  rounding where cuts cross long region edges exceeds the default 1e-6.
