import fs from 'node:fs';
import { timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WORKER_SOURCE, wranglerConfig } from '../src/backends/workers/gate-worker.js';
import { tmpDir } from './helpers.js';

interface Mod {
  default: { fetch: (req: Request, env: unknown, ctx: unknown) => Promise<Response> };
  CloudfactStore: new (state: unknown) => { fetch: (req: Request) => Promise<Response> };
}

/** One in-memory Durable Object behind a namespace, storage API as Cloudflare's. */
function fakeStore(mod: Mod) {
  const data = new Map<string, unknown>();
  const storage = {
    get: async (k: string) => structuredClone(data.get(k)),
    put: async (k: string, v: unknown) => void data.set(k, structuredClone(v)),
    delete: async (k: string) => data.delete(k),
    list: async ({ prefix }: { prefix: string }) =>
      new Map([...data].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k, structuredClone(v)])),
  };
  const object = new mod.CloudfactStore({ storage });
  return {
    data,
    ns: { idFromName: (n: string) => n, get: () => ({ fetch: (url: string, init: RequestInit) => object.fetch(new Request(url, init)) }) },
  };
}

interface Listed {
  items: { k: string; v: unknown; at: number }[];
}
const listed = async (res: Response) => (await res.json()) as Listed;
const body = async (res: Response) => (await res.json()) as Record<string, unknown>;

describe('gate worker: shared store (deploy --store)', () => {
  const KEY = 'k'.repeat(43);
  const HOST = 'https://site.example.workers.dev';
  let dir: string;
  let mod: Mod;
  let env: Record<string, unknown>;
  let data: Map<string, unknown>;
  const call = (
    method: string,
    q: string,
    opts: { cookie?: boolean; body?: unknown; headers?: Record<string, string>; e?: unknown } = {},
  ) =>
    mod.default.fetch(
      new Request(HOST + '/.cloudfact/store' + q, {
        method,
        headers: {
          ...(opts.cookie === false ? {} : { cookie: 'cloudfact_access=' + KEY }),
          ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
          ...opts.headers,
        },
        body: opts.body === undefined ? undefined : typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body),
      }),
      opts.e ?? env,
      {},
    );

  // the key check uses crypto.subtle.timingSafeEqual, which only the Workers runtime has
  const subtle = crypto.subtle as unknown as Record<string, unknown>;
  const hadTse = 'timingSafeEqual' in subtle;
  beforeAll(async () => {
    if (!hadTse) subtle.timingSafeEqual = (a: Uint8Array, b: Uint8Array) => timingSafeEqual(Buffer.from(a), Buffer.from(b));
    dir = tmpDir();
    const file = path.join(dir, 'worker.mjs');
    fs.writeFileSync(file, WORKER_SOURCE);
    mod = (await import(file)) as Mod;
    const s = fakeStore(mod);
    data = s.data;
    env = { CLOUDFACT_KEY: KEY, CLOUDFACT_STORE: '1', STORE: s.ns, ASSETS: { fetch: async () => new Response('page') } };
  });
  afterAll(() => {
    if (!hadTse) delete subtle.timingSafeEqual;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('saves, lists by prefix and deletes items for a visitor with the key cookie', async () => {
    const put = await call('PUT', '?k=fav:123', { body: { v: { por: 'Ana', nota: 'ver check-in' } }, headers: { origin: HOST } });
    expect(put.status).toBe(200);
    expect((await body(put)).k).toBe('fav:123');
    await call('PUT', '?k=filtro:praia', { body: { v: 'v=grid' } });
    const list = await listed(await call('GET', '?prefix=fav:'));
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({ k: 'fav:123', v: { por: 'Ana', nota: 'ver check-in' } });
    expect(typeof list.items[0].at).toBe('number');
    expect((await listed(await call('GET', ''))).items).toHaveLength(2);
    expect(await body(await call('DELETE', '?k=fav:123'))).toEqual({ k: 'fav:123', deleted: true });
    expect((await listed(await call('GET', '?prefix=fav:'))).items).toHaveLength(0);
  });

  it('keeps visitors without the cookie out, as JSON (never the gate page)', async () => {
    const res = await call('GET', '', { cookie: false });
    expect(res.status).toBe(401);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect((await call('PUT', '?k=x', { cookie: false, body: { v: 1 } })).status).toBe(401);
  });

  it('refuses writes from another site, non-JSON bodies, bad keys and oversized values', async () => {
    expect((await call('PUT', '?k=x', { body: { v: 1 }, headers: { origin: 'https://evil.example' } })).status).toBe(403);
    expect((await call('DELETE', '?k=x', { headers: { origin: 'https://evil.example' } })).status).toBe(403);
    expect((await call('PUT', '?k=x', { body: 'v=1', headers: { 'content-type': 'text/plain' } })).status).toBe(415);
    expect((await call('PUT', '?k=x', { body: '{nope' })).status).toBe(400);
    expect((await call('PUT', '?k=x', { body: { other: 1 } })).status).toBe(400);
    expect((await call('PUT', '', { body: { v: 1 } })).status).toBe(400);
    expect((await call('PUT', '?k=' + 'a'.repeat(201), { body: { v: 1 } })).status).toBe(400);
    expect((await call('PUT', '?k=big', { body: { v: 'x'.repeat(33 * 1024) } })).status).toBe(413);
    expect(data.has('i:big')).toBe(false);
  });

  it('answers 404 when the deploy has no store, and stops at 2000 items', async () => {
    expect((await call('GET', '', { e: { ...env, CLOUDFACT_STORE: undefined } })).status).toBe(404);
    for (let i = data.size; i < 2000; i++) data.set('i:n' + i, { v: i, at: 0 });
    expect((await call('PUT', '?k=one-more', { body: { v: 1 } })).status).toBe(507);
    expect((await call('PUT', '?k=n5', { body: { v: 'changed' } })).status).toBe(200); // an existing item can still change
  });

  it('declares the STORE Durable Object next to LOGIN in the gate config', () => {
    const cfg = JSON.parse(wranglerConfig('site', '2026-11-28'));
    expect(cfg.durable_objects.bindings.map((b: { name: string }) => b.name)).toEqual(['LOGIN', 'STORE']);
    expect(cfg.migrations.map((m: { tag: string }) => m.tag)).toEqual(['login-v1', 'store-v1']);
  });
});
