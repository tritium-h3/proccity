# Sums: decisions that must add up

The owner (2026-12-28): a rule should be able to be specified in several ways. Several things *may* be
declared, by a user or by a rule above, and the rule fits it all together. Height and stories come first;
once they're right, we look at what else would benefit. The principle is in `docs/architecture.md`, "What a rule
does": a rule takes what's declared, possibly more than it needs, reconciles it, and fills in the rest. This spec
gives rules two things for it: seeing what's declared, and a tool, the sum.

## Seeing what's declared

`kit.declared(name)` tells a rule what's declared on a decision: an answer, a limit or nothing. It doesn't say by whom.
Values stored from an earlier derivation don't count as declared, or rebuilding a building could go
differently from making it.

## Today

Height is settled first (by a row's block, or by the lot's layout), then story heights, then shop and office
stories. Apartments get what's left and aren't a decision. So:

- story counts can't raise the height, and give way to one nobody declared;
- the height isn't filled: in seed 1, 60–75% of flat-roofed buildings in most zones have over 1 m to spare
  beyond the least roof, and some almost 5 m.

## A sum

A rule may state that some of its decisions add up:

    shop stories × shop height + office stories × office height + home stories × home height + roof ≤ height

Each term is an ordinary decision, with its own name, candidates and default. The kernel settles them
together:

1. What's declared narrows each term, as for any decision.
2. Each term is narrowed to what the others can still make up, from their least and most.
3. An undeclared term is drawn from its default, narrowed the same way. After each draw, step 2 runs again,
   so a draw never leads to a dead end.
4. If a term's default has nothing left but its possible values do, it takes the one nearest its default.

The rule states the sum, the order to draw in, and **what slack is allowed**: none, or a named remainder (for a
building, empty space above it). It still never picks (principle 4). A rule that needs more than a sum
reconciles in its own code, from `kit.declared`.

## Height and stories

**`layout.height` is the most a building may take.** The rule fills it as far as what's declared allows:

- the story counts drawn are ones that can reach the height by stretching the story heights within their
  ranges, else the most that fit;
- story heights settle last, and stretch to fill. The parapet takes what it can of the rest;
- the building ends at its parapet: the height that's drawn and shown for it is what it reaches.

If what's declared can't fill the height, the rest is slack: the building is lower, with empty space above it.

A declared range of heights limits what the allowed height is drawn from. It isn't a least height for the
building: to make a building tall, declare its stories.

**Counts.** `stack.shop-stories`, `stack.office-stories` and the new `stack.home-stories`, for the uses the
zone allows. In a zone with one use, its count becomes a decision too. Any of them may be declared 0, as long
as one story is left: an MCO building with no offices is still zoned MCO. The defaults never draw 0. A use
outside the zone isn't possible.

**Houses** have the same sum: `body.stories` × `body.story-height` + the lowest roof the style can make here.

**Where it's settled.** The layout needs the height and the building needs the rest, in different stages. So
the sum is used twice. The layout settles only `layout.height`, narrowed to what the declared stories need. The
building settles the rest within that height. A row's block does as the layout does, for its lots.

So story counts and story heights are read by the layout, and are held on the lot or above, as
`layout.height` is. Set from a building, they're put on its lot. On a lot with several main buildings they
hold for all of them.

## What gives way

A zone's usual height is only how the rule behaves when no height is declared, so it never makes anything give way. Declared values that
can't all hold are settled by the rules we have, applied to the whole sum rather than to one name:

| case | what happens |
|---|---|
| 6 home stories; nobody declared a height | the height follows, past the zone's usual if need be, up to 150 m |
| 6 home stories on a lot; its row declares 11 m | the inspector offers up to 3. **Override** opens the rest, and then the row's height gives way on that lot |
| 6 home stories on a row's block | the row's height is drawn to hold them |
| 12 m on a block, then 6 home stories on a lot, both a user's | the more distant, the height, gives way on that lot |
| 12 m and 6 home stories on the same lot | the newer holds. The older is removed, with a toast that offers to keep it |
| a district's rule declares at most 1 shop story | it holds below. A user may override it |

As everywhere, a user's value moves only what it makes impossible: a height drawn at 22 m stays if the stories
fit in it, else it moves to the nearest that holds them.

## The inspector

- A term's options are what the rest of the sum allows, so they change as the others are declared.
- **Override** opens a term to what's possible with this piece's own declarations but without those above.
- A building shows the height it reaches beside `layout.height`.

## Steps

1. `kit.declared` and the sum (`levels/decide.ts`), tested on made-up rules.
2. Flat-roofed buildings: the counts, filling the height, the height they reach.
3. The layout and rows: height from declared stories, and giving way across the sum.
4. Houses.
5. The inspector.

Every flat-roofed building changes, so the fingerprints are recorded again on purpose. Tests: every sum adds up;
no draw dead-ends; each row of the table above; a height is filled to within a parapet wherever the
counts are open and the story ranges can reach it; undo is exact.

## Not now

Other sums, to discuss after this one: a lot's width (side yards + building + drive) is the likeliest, then its
depth (setback + building + back yard), and a street's section, which already drops what doesn't fit.
