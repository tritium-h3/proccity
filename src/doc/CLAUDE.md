# The city document

**`doc/`: the city document.** `CityDoc` (format `'proccity/1'`) holds a tree of
`RegionNode`s with **resolved geometry**, so a saved city never needs the generator to
be reproduced. Every region is a **slab**: a footprint multipolygon plus a height range in
meters *above ground* (`high: null` = open to the sky). Node ids are paths
(`site/flat:1`). `validate.ts` refuses anything not `proccity/1`.
Regions can carry bulky `data` (`ground`, `course`, `profile`, `stats`), tagged in
`dataStage` by the stage that wrote it, so pruning that stage removes it.
**`data.ground` is a region's own triangulated surface: absolute elevations (m above sea
level). Slab heights stay above-ground.** `doc/ground.ts` queries it, including
`groundHeightAt`.
`isCurrent` (`validate.ts`): a saved city opens only if its stages are today's. Nothing is migrated.
