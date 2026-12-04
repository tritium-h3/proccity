import { describe, it, expect } from 'vitest';
import { redirectLocation } from './redirect.js';

describe('redirectLocation', () => {
  it('swaps in the public HTTPS port and keeps path and query', () => {
    expect(redirectLocation('samarkand.hopto.org:81', '/x?y=1', 444)).toBe('https://samarkand.hopto.org:444/x?y=1');
  });

  it('defaults the host to samarkand when the header is missing', () => {
    expect(redirectLocation(undefined, '/', 444)).toBe('https://samarkand.hopto.org:444/');
  });

  it('defaults the path to / when the url is missing', () => {
    expect(redirectLocation('torment-nexus.local', undefined, 444)).toBe('https://torment-nexus.local:444/');
  });
});
