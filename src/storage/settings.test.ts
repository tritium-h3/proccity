import { expect, it } from 'vitest';
import { DEFAULTS, SETTINGS, settingsIn } from './settings.js';

it('every setting is shown, once, and its default is one it can have', () => {
  expect(SETTINGS.map(s => s.key).sort()).toEqual(Object.keys(DEFAULTS).sort());
  expect(settingsIn(JSON.stringify(DEFAULTS))).toEqual(DEFAULTS);
});
it('reads back what was kept, with the defaults for the rest', () => {
  expect(settingsIn('{"glide":false,"sharpness":2}')).toEqual({ ...DEFAULTS, glide: false, sharpness: 2 });
});
it('takes a default for what makes no sense', () => {
  for (const t of [null, '', 'x', '[]', 'null', '{"glide":"no","turnSpeed":900,"sharpness":1.2,"gone":1}']) expect(settingsIn(t)).toEqual(DEFAULTS);
});
