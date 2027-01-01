import { describe, expect, it } from 'vitest';
import { rect } from '../../grammar/polygon.js';
import { together } from './together.js';

describe('open land that is one place', () => {
  const at = (id: string, x: number, z = 0) => ({ id, fp: rect(x, z, x + 100, z + 100) });
  it('joins blocks across a street, and on from one to the next', () => {
    expect([...together([at('c', 236), at('b', 118), at('a', 0)])].sort()).toEqual([['a', 'a'], ['b', 'a'], ['c', 'a']]);
  });
  it('leaves apart blocks with more than a street between them', () => {
    expect(together([at('a', 0), at('b', 118), at('c', 400)]).get('c')).toBe('c');
  });
  it('joins a small block beside the middle of a long one', () => {
    expect(together([{ id: 'a', fp: rect(0, 0, 1000, 100) }, { id: 'b', fp: rect(480, 112, 520, 150) }]).get('b')).toBe('a');
  });
});
