// Drawing name stems and keeping names unique. A stem is borrowed from something related (a
// neighbour, the container, a destination) with a chance that rises with Familiarity, else taken
// from the city's stems (less often), else drawn from something unrelated: a word list, a describing
// word that fits, or an invented word. Every full name made through `unique` is recorded, and a
// clash draws again (the owner: never more than one Smith Street).

import { pieceStream } from '../levels/decide.js';
import { WORDS, type Pool } from './words.js';

export type Rng = () => number;

export const pick = <T>(rng: Rng, xs: readonly T[]): T => xs[Math.floor(rng() * xs.length) % xs.length];

/** Weighted pick: [weight, value] pairs. */
export function weighted<T>(rng: Rng, xs: readonly [number, T][]): T {
  const total = xs.reduce((s, [w]) => s + w, 0);
  let r = rng() * total;
  for (const [w, v] of xs) { r -= w; if (r < 0) return v; }
  return xs[xs.length - 1][1];
}

const ONSETS = ['b', 'br', 'c', 'ch', 'cl', 'd', 'dr', 'f', 'g', 'gr', 'h', 'j', 'k', 'l', 'm', 'n', 'p', 'pr', 'r', 's', 'sh', 'st', 't', 'tr', 'v', 'w', 'y', 'z'];
const VOWELS = ['a', 'e', 'i', 'o', 'u', 'a', 'e', 'o', 'ai', 'ea', 'ou', 'ee', 'oa'];
const CODAS = ['', '', 'n', 'r', 'l', 's', 'th', 'm', 'nd', 'rt', 'ck', 'x', 'ss'];
const ENDINGS = ['', '', '', 'by', 'ton', 'ley', 'well', 'more', 'den', 'ford', 'wick', 'ham', 'mont', 'ridge', 'dale'];

/** A made-up word, so cities don't all sound alike: one or two syllables and sometimes an ending. */
export function inventStem(rng: Rng): string {
  for (;;) {
    let w = '';
    const syll = rng() < 0.55 ? 2 : 1;
    // An ending replaces the last syllable's coda: "rt" + "ton" read as Brourtton.
    const ending = pick(rng, ENDINGS);
    for (let i = 0; i < syll; i++) w += pick(rng, ONSETS) + pick(rng, VOWELS) + (i === syll - 1 && !ending ? pick(rng, CODAS) : '');
    w += ending;
    if (w.length >= 4 && w.length <= 9) return w[0].toUpperCase() + w.slice(1);
  }
}

/** The city's stems: a mix of surnames, nature words, landscape words and invented ones. */
export function drawStems(rng: Rng, n = 12): string[] {
  const out = new Set<string>();
  while (out.size < n) {
    const kind = weighted<Pool | 'invented'>(rng, [[4, 'surname'], [2, 'tree'], [1, 'bird'], [1, 'flower'], [1, 'mineral'], [2, 'landscape'], [2, 'invented']]);
    out.add(kind === 'invented' ? inventStem(rng) : pick(rng, WORDS[kind]));
  }
  return [...out];
}

export interface StemChoice { stem: string; from: 'related' | 'city' | 'unrelated' }

const FALLBACK: Pool[] = ['surname', 'surname', 'tree', 'landscape', 'bird', 'flower'];

export class Namer {
  rng: Rng;
  private readonly seed: number;
  readonly stems: string[];
  readonly familiarity: number;
  private taken = new Set<string>();
  /** the stem of the last name made: stages store it so later names can borrow it (parsing a stem
   *  back out of a name failed on Van Buren and River Mill) */
  lastStem = '';

  constructor(opts: { rng: Rng; stems: string[]; familiarity: number; taken?: Iterable<string> }) {
    this.rng = opts.rng;
    this.seed = Math.floor(opts.rng() * 2 ** 32);
    this.stems = opts.stems.length ? opts.stems : ['Union'];
    this.familiarity = Math.min(1, Math.max(0, opts.familiarity));
    for (const t of opts.taken ?? []) this.take(t);
  }

  /** Choose a stem. `related` are stems of related things (may be empty); `pools` the word lists an
   *  unrelated stem may come from; `describing` words that fit this thing. */
  choose(related: string[], pools: Pool[], describing: string[] = []): StemChoice {
    const c = this.draw(related, pools, describing);
    this.lastStem = c.stem;
    return c;
  }

  private draw(relatedIn: string[], pools: Pool[], describing: string[]): StemChoice {
    // Each stem once: a stem five neighbours share shouldn't be five times as likely.
    const related = [...new Set(relatedIn)];
    const f = this.familiarity, r = this.rng();
    // Familiarity 0.35: ~32% borrowed (when there's something to borrow), ~14% city stems, the rest unrelated.
    const pRelated = related.length ? 0.9 * f : 0;
    const pCity = 0.4 * f;
    if (r < pRelated) return { stem: pick(this.rng, related), from: 'related' };
    if (r < pRelated + pCity) return { stem: pick(this.rng, this.stems), from: 'city' };
    const u = this.rng();
    // Of unrelated stems: 30% describing words where some fit, 12% invented, the rest real words.
    const d = describing.length ? 0.3 : 0;
    if (u < d) return { stem: pick(this.rng, describing), from: 'unrelated' };
    if (u < d + 0.12) return { stem: inventStem(this.rng), from: 'unrelated' };
    return { stem: pick(this.rng, WORDS[pick(this.rng, pools)]), from: 'unrelated' };
  }

  stem(related: string[], pools: Pool[], describing: string[] = []): string {
    return this.choose(related, pools, describing).stem;
  }

  /** Draws what's named next from a stream of its own, so one thing more or less never renames the rest. `key` says
   *  which it is, however many others there are. */
  on(key: string): this { this.rng = pieceStream(this.seed, key); return this; }

  has(name: string): boolean { return this.taken.has(name.toLowerCase()); }
  take(name: string): void { this.taken.add(name.toLowerCase()); }

  /** A full name from `make` that no earlier name shares; after a few clashes `fallback` (which
   *  should use an invented stem), and finally a numbered variant, so it always ends. */
  unique(make: () => string, fallback: (stem: string) => string = s => s): string {
    for (let i = 0; i < 8; i++) {
      const n = make();
      if (!this.has(n)) { this.take(n); return n; }
    }
    // Real words first (a borrowed stem that ran out of forms fell straight to made-up words, and a
    // third of a city's streets sounded invented), then invented ones.
    for (let i = 0; i < 24; i++) {
      const stem = i < 16 ? pick(this.rng, WORDS[pick(this.rng, FALLBACK)]) : inventStem(this.rng), n = fallback(stem);
      if (!this.has(n)) { this.take(n); this.lastStem = stem; return n; }
    }
    for (let k = 2; ; k++) {
      const n = `${make()} ${k}`;
      if (!this.has(n)) { this.take(n); return n; }
    }
  }
}
