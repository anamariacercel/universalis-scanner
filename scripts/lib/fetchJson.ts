// Shared fetch helper for the data build scripts (Node, not the browser).
import fs from 'node:fs';
import path from 'node:path';
import { RateLimiter, sleep } from '../../src/lib/rateLimit';

const HEADERS = { 'User-Agent': 'universalis-scanner-data-build' };

// Universalis allows ~25 req/s; the nightly build has time to spare, so it
// stays far below that (~6 req/s).
export const universalisLimiter = new RateLimiter(3, 160);

export async function fetchJson<T = any>(url: string, limiter?: RateLimiter, tries = 8): Promise<T> {
  const attempt = async () => {
    const res = await fetch(url, { headers: HEADERS });
    if (res.status === 429 || res.status >= 500) {
      const retryAfter = Number(res.headers.get('retry-after'));
      throw new Retryable(`${res.status} ${url}`, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 0);
    }
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    return (await res.json()) as T;
  };
  for (let i = 1; ; i++) {
    try {
      return limiter ? await limiter.run(attempt) : await attempt();
    } catch (err) {
      const retry = err instanceof Retryable || (err instanceof TypeError); // TypeError = network failure
      if (!retry || i >= tries) throw err;
      const wait = err instanceof Retryable && err.waitMs ? err.waitMs : 2000 * 2 ** (i - 1);
      await sleep(Math.min(wait, 60_000));
    }
  }
}

class Retryable extends Error {
  constructor(message: string, readonly waitMs = 0) {
    super(message);
  }
}

// Fetch a JSON file, or read it from $DATA_CACHE when that directory holds a
// copy (handy for local runs — Teamcraft's extracts.json is ~30 MB).
export async function fetchCachedJson<T = any>(url: string): Promise<T> {
  const cacheDir = process.env.DATA_CACHE;
  if (cacheDir) {
    const file = path.join(cacheDir, path.basename(new URL(url).pathname));
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
    const data = await fetchJson<T>(url);
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data));
    return data;
  }
  return fetchJson<T>(url);
}

export function writeJson(file: string, data: unknown) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data));
  const kb = (fs.statSync(file).size / 1024).toFixed(0);
  console.log(`  wrote ${file} (${kb} KB)`);
}
