import { describe, expect, it } from 'vitest';
import { pieceStream } from '../../levels/decide.js';
import { peopleOn, planServices, SERVICES, type Place, type Service } from './services.js';

/** 60 × 60 blocks of a hectare and a half, 25 to a sub-district: thin on the left, dense on the right */
const N = 60, city = (more: (i: number, j: number) => Partial<Place> = () => ({})): Place[] => Array.from({ length: N * N }, (_, k) => {
  const i = k % N, j = Math.floor(k / N);
  return { id: `b${k}`, sub: `s${Math.floor(i / 5)},${Math.floor(j / 5)}`, at: [i * 140, j * 140], ha: 1.5, type: i < 30 ? 'town-core' : 'low-urban', step: 5, major: j % 4 === 0, able: true, awkward: 0, ...more(i, j) };
});
const luck = (id: string, what: string) => pieceStream(7, id, what)(), per = (s: Service) => SERVICES[s].per;
const of = (plan: ReturnType<typeof planServices>, use: Service) => [...plan.values()].flat().filter(w => w.use === use).map(w => w.at);
const far = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe('the city’s services', () => {
  const places = city(), plan = planServices(places, per, luck), people = places.reduce((s, p) => s + p.ha * peopleOn(p.type, p.step), 0);
  it('come to about one for so many residents', () => {
    for (const s of ['school', 'worship', 'fire-station', 'library', 'hospital', 'cemetery'] as const) {
      const want = people / per(s), got = of(plan, s).length;
      expect(got, `${s}: ${got} for ${want}`).toBeGreaterThan(0.6 * want - 1);
      expect(got, `${s}: ${got} for ${want}`).toBeLessThan(1.6 * want + 2);
    }
  });
  it('are thicker where more people live, never side by side, and in reach everywhere', () => {
    const schools = of(plan, 'school');
    expect(schools.filter(p => p[0] >= 30 * 140).length).toBeGreaterThan(1.3 * schools.filter(p => p[0] < 30 * 140).length);
    for (const s of Object.keys(SERVICES) as Service[]) { const l = of(plan, s); for (const a of l) for (const b of l) if (a !== b) expect(far(a, b), s).toBeGreaterThanOrEqual(SERVICES[s].apart[0]); }
    for (const p of places) expect(Math.min(...of(plan, 'fire-station').map(f => far(f, p.at)))).toBeLessThan(SERVICES['fire-station'].apart[1]);
  });
  it('are fewer where one is for more residents', () => expect(of(planServices(places, s => 3 * per(s), luck), 'fire-station').length).toBeLessThan(0.6 * of(plan, 'fire-station').length));
  it('stay where they are when a district far off changes', () => {
    const other = planServices(city((i, j) => (i > 50 && j > 50 ? { type: 'urban', step: 8 } : {})), per, luck), near = (p: readonly number[]) => p[0] < 25 * 140;
    expect(of(other, 'school').filter(near)).toEqual(of(plan, 'school').filter(near));
  });
  it('gather in a part of the city asked for more of them', () => {
    const more = planServices(places, (s, sub) => (s === 'hospital' && Number(sub.slice(1).split(',')[0]) >= 9 ? 10_000 : per(s)), luck), there = (p: readonly number[]) => p[0] > 45 * 140, all = of(more, 'hospital');
    expect(all.filter(there).length).toBeGreaterThan(4 * Math.max(1, of(plan, 'hospital').filter(there).length));
    expect(all.filter(p => p[0] < 25 * 140)).toEqual(of(plan, 'hospital').filter(p => p[0] < 25 * 140));
  });
  it('go only where their zone may', () => {
    for (const [sub, l] of plan) for (const w of l) if (SERVICES[w.use].zone === 'UT') expect(Number(sub.slice(1).split(',')[0]), 'a town core takes no utilities').toBe(-1);
    const business = planServices(city(i => (i < 20 ? { type: 'town-business' } : {})), per, luck);
    expect(of(business, 'substation').length).toBeGreaterThan(0);
    for (const p of of(business, 'substation')) expect(p[0]).toBeLessThan(20 * 140);
  });
});
