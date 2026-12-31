import { GRADES, type LandKind } from './terrain/elevation.js';
// What a finished city piece could take for one of its own decisions: the candidates its stage's rule
// computes from its context, for the inspector, from the same functions the stages call. (A structure's
// come from deriving it again: its tree lists them.) Undefined where nothing narrows the catalog's.

import type { RegionNode } from '../doc/types.js';
import { isRange } from '../levels/decide.js';
import { houseRoof, STYLES } from '../levels/house.js';
import { countName, goesWith, partsFor, roofFor, type SeesDeclared } from '../levels/stories.js';
import type { Candidates } from '../levels/types.js';
import { DISTRICT_ZONES } from './blocks/rules.js';
import { zoneCandidates } from './blocks/zones.js';
import { typeCandidates, type TerrainKind, type DistrictType } from './districts/rules.js';
import { rowCandidates } from './layout/rows.js';
import { stepCandidates } from './subdistricts/rules.js';

/** `path`: the way down to the piece, the site first. */
export function optionsAt(path: RegionNode[], name: string): Candidates | undefined {
  const n = path.at(-1)!, type = path.find(p => p.kind === 'district')?.attrs['district.type'] as DistrictType | undefined;
  switch (`${n.kind} ${name}`) {
    case 'flat region.grade': case 'slope region.grade': case 'hills region.grade': { const [min, max] = GRADES[n.kind as LandKind]; return { min, max, step: 0.1 }; }
    case 'flat region.elevation': return { min: Number(n.attrs.minElevation ?? 1), max: 400, step: 1 };
    case 'district district.type': return typeCandidates(n.attrs.terrain as TerrainKind);
    case 'subdistrict subdistrict.step': return type && stepCandidates(type);
    case 'block block.zone': return type && zoneCandidates(type, Number(path.find(p => p.kind === 'subdistrict')?.attrs['subdistrict.step']), n.data?.sides ?? []).candidates;
    // (on a block it steers the zone: rows can be had wherever one of the district's zones takes them)
    case 'block layout.party-wall': return rowCandidates(type && DISTRICT_ZONES[type].some(z => z[0] === 'H') ? 'H' : String(n.attrs['block.zone'] ?? ''));
    default: return undefined;
  }
}

/** What a lot's stories could be: held on the lot, but settled in its buildings, within whatever height is declared. */
export function storyOptions(name: string, zone: string, sees: SeesDeclared): Candidates | undefined {
  const others: SeesDeclared = n => (n === name ? undefined : sees(n)), height = others('layout.height');
  const most = height === undefined ? MOST_HEIGHT : isRange(height) ? height.max : Number(height);
  if (name === 'body.stories') {
    const style = others('building.style'), fit = Object.entries(STYLES).filter(([k, s]) => !s.flat && goesWith([k], style)).flatMap(([, s]) => s.stories);
    return { values: [...new Set(fit)].sort().filter(n => n * 2.6 + houseRoof(8, x => (x === name ? n : others(x))) <= most).map(value => ({ value })) };
  }
  const parts = partsFor(zone, others), i = parts.findIndex(p => countName(p.use) === name);
  if (i < 0) return undefined;
  const rest = parts.filter((_, j) => j !== i), room = most - roofFor(others)[0] - rest.reduce((t, p) => t + p.count[0] * p.h[0], 0);
  const least = rest.length ? 0 : 1, usual = parts[i].usual;
  return { values: Array.from({ length: Math.max(0, Math.floor(room / parts[i].h[0] + 1e-6) + 1 - least) }, (_, k) => k + least).map(value => (value >= usual[0] && value <= usual[1] ? { value } : { value, unusual: true })) };
}
const MOST_HEIGHT = 150;
