import { describe, expect, it } from 'vitest';
import { TYPES } from '../districts/rules.js';
import { curbsideCandidates, DISTRICTS, POWER_SIDE } from './rules.js';

describe('what stands along a street', () => {
  it('has an answer for every decision in every type of district, and on a street in none', () => {
    for (const type of [...TYPES, 'undefined']) for (const name of [...DISTRICTS, POWER_SIDE]) expect(curbsideCandidates(type, name), `${type} ${name}`).toBeTruthy();
  });
});
