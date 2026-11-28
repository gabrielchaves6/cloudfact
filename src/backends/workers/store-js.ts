/**
 * A small shared store for a private page (`deploy --store`): whoever holds the link reads and writes the
 * same JSON items, kept in one SQLite-backed Durable Object per site (Workers Free plan). It lives behind
 * the gate, so only people already let in (key cookie or Access session) reach it.
 *
 *   GET    /.cloudfact/store?prefix=fav:     → { items: [{ k, v, at }] }   (at = ms since epoch of the last write)
 *   PUT    /.cloudfact/store?k=fav:123       body { "v": <any JSON> } → { k, at }
 *   DELETE /.cloudfact/store?k=fav:123       → { k, deleted: true|false }
 *
 * Writes need a JSON body and, when the browser sends one, an Origin equal to the site's own; with the
 * SameSite=Lax cookie that keeps other sites from writing on a visitor's behalf. Limits: keys up to 200
 * characters, values up to 32 KB, 2000 items per site.
 * Embedded as a string into the generated gate Worker, which exports the class as the STORE binding's.
 */
export const STORE_JS = String.raw`
// --- shared store (deploy --store): one Durable Object per site ---
const STORE_MAX_KEY = 200;
const STORE_MAX_VALUE = 32 * 1024;
const STORE_MAX_ITEMS = 2000;
const storeJson = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
export class CloudfactStore {
  constructor(state) {
    this.storage = state.storage;
  }
  async fetch(request) {
    const url = new URL(request.url);
    const k = url.searchParams.get('k');
    if (request.method === 'GET') {
      const prefix = url.searchParams.get('prefix') || '';
      const items = [];
      for (const [key, row] of await this.storage.list({ prefix: 'i:' + prefix })) items.push({ k: key.slice(2), v: row.v, at: row.at });
      return storeJson(200, { items });
    }
    if (typeof k !== 'string' || !k || k.length > STORE_MAX_KEY) return storeJson(400, { error: 'bad_key' });
    if (request.method === 'DELETE') return storeJson(200, { k, deleted: await this.storage.delete('i:' + k) });
    if (request.method === 'PUT') {
      const text = await request.text();
      if (text.length > STORE_MAX_VALUE) return storeJson(413, { error: 'too_large' });
      let body;
      try {
        body = JSON.parse(text);
      } catch {
        return storeJson(400, { error: 'bad_json' });
      }
      if (!body || typeof body !== 'object' || !('v' in body)) return storeJson(400, { error: 'bad_json' });
      if ((await this.storage.get('i:' + k)) === undefined) {
        const count = (await this.storage.list({ prefix: 'i:' })).size;
        if (count >= STORE_MAX_ITEMS) return storeJson(507, { error: 'full' });
      }
      const at = Date.now();
      await this.storage.put('i:' + k, { v: body.v, at });
      return storeJson(200, { k, at });
    }
    return storeJson(405, { error: 'method' });
  }
}
/** The /.cloudfact/store route, for a visitor already through the gate. */
async function storeRoute(request, env, url) {
  if (env.CLOUDFACT_STORE !== '1' || !env.STORE) return storeJson(404, { error: 'no_store' });
  if (request.method !== 'GET') {
    const origin = request.headers.get('origin');
    if (origin && origin !== url.origin) return storeJson(403, { error: 'origin' });
    if (request.method === 'PUT' && !(request.headers.get('content-type') || '').toLowerCase().startsWith('application/json'))
      return storeJson(415, { error: 'json_only' });
  }
  const stub = env.STORE.get(env.STORE.idFromName('store'));
  return stub.fetch('https://store' + url.pathname + url.search, { method: request.method, headers: { 'content-type': 'application/json' }, body: request.method === 'PUT' ? await request.text() : undefined });
}
`;

/** Wrangler config for the STORE binding: a SQLite-backed Durable Object class, like LOGIN. */
export const STORE_CONFIG = {
  binding: { name: 'STORE', class_name: 'CloudfactStore' },
  migration: { tag: 'store-v1', new_sqlite_classes: ['CloudfactStore'] },
};
