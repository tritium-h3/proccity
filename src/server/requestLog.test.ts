import { describe, it, expect, vi, afterEach } from 'vitest';
import http from 'http';
import type { AddressInfo } from 'net';
import express from 'express';
import { formatRequestLine, shouldLog, requestLogger } from './requestLog.js';

afterEach(() => { vi.restoreAllMocks(); });

describe('formatRequestLine', () => {
  it('formats the fixed compact line', () => {
    expect(formatRequestLine({ ip: '1.2.3.4', method: 'GET', status: 200, path: '/penrose', bytes: 512, ms: 3 }))
      .toBe('[req] 1.2.3.4 GET 200 /penrose 512 3');
  });

  it('escapes control characters so a path cannot forge a second line', () => {
    const line = formatRequestLine({ ip: '1.2.3.4', method: 'GET', status: 404, path: '/x\n[req] 6.6.6.6 GET 200 /fake', bytes: 0, ms: 1 });
    expect(line).not.toContain('\n');
    expect(line).toContain('/x\\n[req] 6.6.6.6');
  });

  it('truncates long paths to 300 chars', () => {
    const line = formatRequestLine({ ip: '1.2.3.4', method: 'GET', status: 404, path: '/' + 'a'.repeat(399), bytes: 0, ms: 1 });
    const path = line.split(' ')[4];
    expect(path).toBe('/' + 'a'.repeat(299) + '…');
  });
});

describe('shouldLog', () => {
  it('skips successful asset hits only', () => {
    expect(shouldLog('/assets/index-abc.js', 200)).toBe(false);
    expect(shouldLog('/assets/index-abc.js', 304)).toBe(false);
    expect(shouldLog('/assets/missing.js', 404)).toBe(true);
    expect(shouldLog('/.env', 404)).toBe(true);
    expect(shouldLog('/penrose', 200)).toBe(true);
  });
});

describe('requestLogger', () => {
  async function hit(urlPath: string, headers: Record<string, string> = {}): Promise<string[]> {
    const lines: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => { lines.push(args.join(' ')); });
    const app = express();
    app.use(requestLogger());
    app.get('/x', (_req, res) => { res.send('ok'); });
    const server = app.listen(0);
    await new Promise<void>(r => server.once('listening', () => r()));
    const { port } = server.address() as AddressInfo;
    await new Promise<void>((resolve, reject) => {
      http.get({ host: '127.0.0.1', port, path: urlPath, headers }, res => { res.resume(); res.on('end', () => resolve()); }).on('error', reject);
    });
    await new Promise<void>(r => server.close(() => r()));
    return lines.filter(l => l.startsWith('[req]'));
  }

  it('logs the path without its query string', async () => {
    const lines = await hit('/x?secret=1');
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^\[req\] \S+ GET 200 \/x \d+ \d+$/);
    expect(lines[0]).not.toContain('secret');
  });

  it('takes the IP from the socket, ignoring X-Forwarded-For', async () => {
    const lines = await hit('/x', { 'X-Forwarded-For': '9.9.9.9' });
    expect(lines[0]).not.toContain('9.9.9.9');
    expect(lines[0]).toMatch(/^\[req\] (127\.0\.0\.1|::ffff:127\.0\.0\.1) /);
  });
});
