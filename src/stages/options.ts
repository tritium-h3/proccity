// What a finished city piece could take for one of its own decisions: the candidates its stage's rule
// computes from its context, for the inspector, from the same functions the stages call. (A structure's
// come from deriving it again: its tree lists them.) Undefined where nothing narrows the catalog's.

import type { RegionNode } from '../doc/types.js';
import type { Candidates } from '../levels/types.js';
import type { Category, Developed } from './blocks/rules.js';
import { zoneCandidates } from './blocks/zones.js';
import { typeCandidates, type TerrainKind } from './districts/rules.js';
import { rowCandidates } from './layout/rows.js';
import { stepCandidates } from './subdistricts/rules.js';

/** `path`: the way down to the piece, the site first. */
export function optionsAt(path: RegionNode[], name: string): Candidates | undefined {
  const n = path.at(-1)!, type = path.find(p => p.kind === 'district')?.attrs['district.type'] as Developed | undefined;
  switch (`${n.kind} ${name}`) {
    case 'flat region.elevation': return { min: Number(n.attrs.minElevation ?? 1), max: 400, step: 1 };
    case 'district district.type': return typeCandidates(n.attrs.terrain as TerrainKind);
    case 'subdistrict subdistrict.step': return type && stepCandidates(type);
    case 'block block.zone': return type && zoneCandidates(type, String(n.attrs.faces ?? '').split(',').filter(Boolean) as Category[]).candidates;
    case 'block layout.party-wall': return rowCandidates(String(n.attrs['block.zone'] ?? ''));
    default: return undefined;
  }
}
