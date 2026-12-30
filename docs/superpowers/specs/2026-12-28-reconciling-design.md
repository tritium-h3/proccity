# Reconciling: rules that take more than they need

The owner (2026-12-28): a rule should be able to be specified in several ways. Several things *may* be
declared, by a user or by a rule above, and the rule fits it all together. Height and stories come first;
once they're right, we look at what else would benefit. The principle is in `docs/architecture.md`, "What a rule
does". This spec gives rules what they need for it: seeing what's declared, and two tools, the sum and the table.

## Today

Height is settled first (by a row's block, or by the lot's layout), then story heights, then shop and office
stories. Apartments get what's left and aren't a decision. So:

- story counts can't raise the height, and give way to one nobody declared;
- the height isn't filled: in seed 1, 60–75% of flat-roofed buildings in most zones have over 1 m to spare
  beyond the least roof, and some almost 5 m;
- a style narrows the stories, but declared stories don't narrow the styles.

## Seeing what's declared

`kit.declared(name)` tells a rule what a decision holds: an answer, a range or selection, or nothing. It doesn't
say who declared it. Values drawn, or stored from an earlier derivation, don't count as declared, or rebuilding a building
could go differently from making it.

A range or selection isn't a separate thing from a value, and the code's names say so (`NumberRange`, `isSeveral`).

## The tools

Both work the same way. The kernel narrows each linked decision to what the others can still go with, draws
an undeclared one from its default, and narrows again, so a draw never leads to a dead end. If a default has
nothing left but the possible values do, it takes the nearest to the default. The rule states how the
decisions are linked and the order to draw in, and never picks. Rules are open code, so neither tool is required:
a rule may reconcile in its own code from `kit.declared`, and other tools may come later.

- **A sum**: numbers that add up to a total. The rule may name a filler that takes up what's left.
- **A table**: answers that go together, of any kind. For a house: each style with its stories, roof forms and
  pitches.

## Height and stories

    height = shop stories × shop height + office stories × office height
           + home stories × home height + roof + airspace

**`layout.height` is the building's planned height**, not a maximum. A district that allows at most 15 m
declares it as the range 0–15 m. The building's volume is always exactly its height.

**Airspace** is the filler: empty space above the roof, still part of the building and counted in its height. It's
a piece like any other (`airspace`, drawing nothing), so the building still tiles its volume. It isn't a decision:
it's whatever is left, and the rule keeps it small:

- the story counts drawn are ones that can reach the height by stretching the story heights within their
  ranges, else the most that fit;
- story heights settle last, and stretch to fill, then the parapet does;
- airspace takes the rest. There's much of it only where what's declared leaves it: a 10 m building with two 3 m
  stories and a 2 m roof has 2 m.

With stories declared and no height, the height follows the stories, so there's next to none.

**Counts.** `stack.shop-stories`, `stack.office-stories` and the new `stack.home-stories`, for the uses the
zone allows. In a zone with one use, its count becomes a decision too. Any of them may be declared 0, as long
as one story is left: an HCO building with no offices is still zoned HCO. The defaults never draw 0. A use
outside the zone isn't possible.

**Houses** have the same sum, `body.stories` × `body.story-height` + roof + airspace, and the style table: three stories
declared leave the styles that may have three.

**Where it's settled.** The layout needs the height and the building needs the rest, in different stages. So
the sum is used twice. The layout settles only `layout.height`, narrowed to what the declared stories need. The
building settles the rest within that height. A row's block does as the layout does, for its lots.

So story counts and story heights are read by the layout, and are held on the lot or above, as
`layout.height` is. Set from a building, they're put on its lot. On a lot with several main buildings they
hold for all of them.

## What gives way

A zone's usual height is only how the rule behaves when no height is declared, so it never makes anything give
way. Neither does a height taller than the stories need: airspace fills it. Declared values that can't all hold
are settled as they are for one name, applied to all the linked ones:

| case | what happens |
|---|---|
| 6 home stories; nobody declared a height | the height follows, past the zone's usual if need be, up to 150 m |
| 20 m and 3 home stories, in a homes-only zone | both hold, with airspace above |
| 6 home stories on a lot; its row declares 11 m | the inspector offers up to 3. **Override** opens the rest, and then the row's height gives way on that lot |
| 6 home stories on a row's block | the row's height is drawn to hold them |
| 12 m on a block, then 6 home stories on a lot, both a user's | the more distant, the height, gives way on that lot |
| 12 m and 6 home stories on the same lot | the inspector offers only what fits. Where both are declared anyway, the older gives way, and a toast says so |
| a district's rule declares `layout.height` 0–15 m, or 0–1 shop stories | it holds below. A user may override it |

As everywhere, a user's value moves only what it makes impossible: a height drawn at 22 m stays if the stories
fit in it, else it moves to the nearest that holds them.

## The inspector

- A decision's options are what the ones linked to it leave, so they change as the others are declared.
- It says what holds it back (`held to layout.height 9.5 on 3700 block of Glen Place`). **Override** opens it to what's
  possible with this piece's own declarations but without those above, and then it says what it goes over.
- The stories of a lot's first main building are listed on the lot, where they're held.
- A building lists its airspace among its pieces.

## As built (2026-12-28)

`levels/stories.ts` holds the sum. The table is `goesWith` and each style's `suits`. A value drawn before a user's edit is
kept wherever it's possible, except that a decision whose linked ones are declared keeps it only while it's usual
(`Candidates.follows`), so a height follows the stories declared.

Seed 1: 0 to 0.1 m of airspace in the median building of most zones, where 60–75% had over 1 m to spare. Low buildings
may have up to 2 m, where no whole number of stories reaches the height drawn. As many buildings refuse as before.

## Steps

1. `kit.declared`, the sum and the table (`levels/decide.ts`), tested on made-up rules.
2. Flat-roofed buildings: the counts, filling the height, airspace.
3. The layout and rows: height from declared stories, and giving way across linked decisions.
4. Houses, with the style table.
5. The inspector.

Every flat-roofed building changes, so the fingerprints are recorded again on purpose. Tests: stories, roof and
airspace make up the height exactly; no draw dead-ends; each row of the table above; airspace is negligible
wherever the counts are open and the story ranges can reach the height; undo is exact.

## What else

The list agreed with the owner (2026-12-28), from going through every rule. *New* marks decisions that don't exist yet.

**On a lot**
1. **Width**: side yards + building + drive or side parking. The building's width can't be declared, and both yards share a value.
2. **Depth**: setback + building + back yard + parking. *New*: the back yard.
3. **Coverage and floor area**: width × depth, × stories. *New*: both. (Built: `2026-12-29-how-much-is-built-design.md`.)
4. **Parking and floor area**: it assumes a story every 3.5 m, not the real ones, and is cut short where it doesn't fit. (Built, with 3.)
   *New*: the number of spaces.
5. **Several buildings on an M lot**: count × size + gaps, with the count settled last. (Built, with 6: `2026-12-30-shared-lots-design.md`.)
6. **The back yard**: garage, garden and rear path are settled in turn, so a declared garden can't claim its room. (Built.)

**In a block or district**

7. **A row and its lots**: a row guesses a depth and setback, then retries. (Built: with 1 and 2, and values that
   depend on each lot's own depth, `2026-12-29-rows-design.md`.)
8. **Lots along a block**: frontage × count. *New*: frontage, depth and count.
9. **Block size and lot size**: two tables that agree only on a minimum.
10. **Zone, district type and density step**: they only narrow downward. What's declared on a block or above it should steer its
    zone; what's declared on one lot or building shouldn't. (8–10: `2026-12-30-lots-blocks-zones-design.md`, built.)

**Buildings and streets**

11. **Roof**: pitch, span and height. *New*: roof height. A declared pitch still allows a mansard.
12. **Windows along a wall**: count × width + spacing.
13. **A street's section** (built, `2026-12-30-street-width-design.md`): one sum across the road's width, and its lanes settled once for the whole street.

**Order**: the lot's footprint (1, 2, 7, with the inspector's links: `2026-12-28-lot-footprint-design.md`); how much is
built (3, 4); M lots and back yards (5, 6); lots, blocks and zones (8–10); then 13 (`2026-12-30-street-width-design.md`). 11 and 12 are deferred (the owner, 2026-12-30).

**Left alone**: terrain, the district puzzle and arterial routes search the whole map rather than settle one piece.
Junctions, street furniture and barriers have few decisions that depend on each other.
