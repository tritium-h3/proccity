import type { RequestHandler } from 'express';

export interface RequestRecord {
  ip: string;
  method: string;
  status: number;
  path: string;
  bytes: number;
  ms: number;
}

const MAX_PATH = 300;

/** Escapes control characters (and backslash) so attacker-chosen paths can't
 *  forge extra log lines, then truncates. */
function cleanPath(path: string): string {
  // Matching control characters is the point: they're what would forge log lines.
  // oxlint-disable-next-line no-control-regex
  const escaped = path.replace(/[\\\x00-\x1f\x7f]/g, c =>
    c === '\\' ? '\\\\' : c === '\n' ? '\\n' : c === '\r' ? '\\r' : c === '\t' ? '\\t'
      : `\\x${c.charCodeAt(0).toString(16).padStart(2, '0')}`);
  return escaped.length > MAX_PATH ? escaped.slice(0, MAX_PATH) + '…' : escaped;
}

/** One request, one line, in the fixed format telescreen's web summariser parses:
 *  `[req] <ip> <METHOD> <status> <path> <bytes> <ms>`. */
export function formatRequestLine(r: RequestRecord): string {
  return `[req] ${r.ip} ${r.method} ${r.status} ${cleanPath(r.path)} ${r.bytes} ${r.ms}`;
}

/** Successful hits on fingerprinted assets carry no security signal and would
 *  dominate the journal; everything else is logged. */
export function shouldLog(path: string, status: number): boolean {
  return !(path.startsWith('/assets/') && (status === 304 || (status >= 200 && status < 300)));
}

/** Logs each request when its response finishes. The IP is the socket's: there
 *  is no proxy in front, so X-Forwarded-For would only be attacker input. */
export function requestLogger(): RequestHandler {
  return (req, res, next) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const path = req.originalUrl.split('?')[0];
      if (!shouldLog(path, res.statusCode)) return;
      console.log(formatRequestLine({
        ip: req.socket.remoteAddress ?? '-',
        method: req.method,
        status: res.statusCode,
        path,
        bytes: Number(res.getHeader('content-length') ?? 0) || 0,
        ms: Math.round(Number(process.hrtime.bigint() - start) / 1e6),
      }));
    });
    next();
  };
}
