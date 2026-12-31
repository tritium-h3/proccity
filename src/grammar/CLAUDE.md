# Geometry

**`grammar/`: pure geometry.** `polygon.ts` has polygon helpers, and `line.ts` everything about
distances to and along lines: **use it rather than writing another point-to-segment sum** (there were about 40).
`clipper.ts` is the **only** file
importing the polygon library (`clipper2-ts`; `clipper2-js` was tried and is broken,
see its header). `checkPartition` enforces the **subtractive invariant**: children
partition their parent volume, checked band by band in height. The worker runs it in
dev builds and logs violations.
