/**
 * The catalog page's on/off switch, as JavaScript embedded into the gate Worker (see gate-worker.ts).
 *
 * It runs only behind Cloudflare Access, after the visitor's Access token was verified, and only on a
 * catalog published with the switch (CLOUDFACT_CONTROL=1). Such a Worker holds two secrets: the account's
 * API token and CLOUDFACT_CONTROL_TARGETS, the deploys the page may switch (Workers by name; tunnels by
 * host URL and control key). Anything not on that list is refused, the catalog itself included.
 *
 *   GET  /.cloudfact/state            → { deploys: { <name>: { on } | { error } } }, read live
 *   POST /.cloudfact/power {name, on} → turns one deploy off (link answers nothing) or back on
 *
 * Both require the `x-cloudfact: 1` header and, when the browser sends one, this page's own Origin: a
 * page on another site riding the visitor's Access cookie can do neither.
 */
import { CATALOG_ACTIONS } from './catalog-actions.js';
import { CATALOG_VERSION } from './profile-js.js';

export const CONTROL_JS = `
${CATALOG_ACTIONS}
// --- the catalog page's on/off switch ---
const OFF_TAG = 'cloudfact:off';
const answer = (status, body) => reply(status, JSON.stringify(body), { 'content-type': 'application/json' });
function controlTargets(env) {
  try {
    const t = JSON.parse(env.CLOUDFACT_CONTROL_TARGETS || '{}');
    return { workers: Array.isArray(t.workers) ? t.workers : [], tunnels: t.tunnels && typeof t.tunnels === 'object' ? t.tunnels : {}, manager: t.manager };
  } catch {
    return { workers: [], tunnels: {} };
  }
}
async function cfApi(env, method, path, body) {
  const res = await fetch('https://api.cloudflare.com/client/v4/accounts/' + env.CLOUDFACT_ACCOUNT_ID + path, {
    method,
    headers: { authorization: 'Bearer ' + env.CLOUDFACT_API_TOKEN, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {}
  if (!res.ok || !data || data.success === false) {
    const why = (data && data.errors && data.errors.map((e) => e.message).join('; ')) || 'HTTP ' + res.status;
    throw new Error('Cloudflare API ' + method + ' ' + path + ' failed: ' + why);
  }
  return data.result;
}
async function switchWorker(env, name, on) {
  const script = '/workers/scripts/' + encodeURIComponent(name);
  const tags = (await cfApi(env, 'GET', script + '/tags')) || [];
  // the address first: that is what takes the page down, or brings it back
  await cfApi(env, 'POST', script + '/subdomain', { enabled: on, previews_enabled: false });
  await cfApi(env, 'PUT', script + '/tags', tags.filter((t) => t !== OFF_TAG).concat(on ? [] : [OFF_TAG]));
}
async function switchTunnel(t, on) {
  const res = await fetch(t.url + '/.cloudfact/power', {
    method: on === undefined ? 'GET' : 'POST',
    headers: { authorization: 'Bearer ' + t.key, 'content-type': 'application/json' },
    body: on === undefined ? undefined : JSON.stringify({ on }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error('the tunnel answered HTTP ' + res.status);
  return (await res.json()).on !== false;
}
async function manageCatalog(manager, path, body) {
  const res = await fetch(manager.url + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { authorization: 'Bearer ' + manager.key, cookie: 'cloudfact_access=' + manager.cookieKey, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(path === '/machines' ? 5000 : path.startsWith('/state') ? 12000 : 120000),
  });
  let data;
  try { data = await res.json(); } catch { throw new Error('The management service did not answer. Try again.'); }
  if (!res.ok) throw new Error(data.message || data.error || 'HTTP ' + res.status);
  return data;
}
async function control(request, env, url) {
  if (env.CLOUDFACT_CONTROL !== '1' || !env.CLOUDFACT_ACCOUNT_ID || !env.CLOUDFACT_API_TOKEN) return answer(404, { error: 'not_enabled' });
  const origin = request.headers.get('origin');
  if (request.headers.get('x-cloudfact') !== '1' || (origin && origin !== url.origin)) return answer(403, { error: 'forbidden' });
  const targets = controlTargets(env);
  try {
    if (['/.cloudfact/icon','/.cloudfact/archive','/.cloudfact/machines','/.cloudfact/renew'].includes(url.pathname)) return await catalogAction(request,env,url,targets);
    if (url.pathname === '/.cloudfact/state' && request.method === 'GET') {
      const deploys = Object.create(null);
      const live=url.searchParams.get('live')==='1';
      const privateWorkers=new Set();
      let verified=false;
      if (targets.workers.length)
        for (const s of await cfApi(env, 'GET', '/workers/scripts'))
          if (targets.workers.includes(s.id)) {
            deploys[s.id] = { on: !(s.tags || []).includes(OFF_TAG) };
            if(s.tags?.includes('cloudfact:vis:private'))privateWorkers.add(s.id);
          }
      await Promise.all(
        Object.entries(targets.tunnels).map(async ([name, t]) => {
          try {
            deploys[name] = { on: await switchTunnel(t) };
          } catch {
            deploys[name] = { error: 'unreachable' };
          }
        }),
      );
      if (targets.manager) {
        try {
          const state = await manageCatalog(targets.manager, live ? '/state?live=1' : '/state');
          verified=!!state.links;
          for (const name of targets.manager.names) {
            if (!state.names.includes(name)) deploys[name] = { removed: true };
            else if (live && state.links?.[name]) {
              const link = catalogLink(name,state.links[name],privateWorkers.has(name));
              deploys[name] = {...deploys[name],link};
            }
          }
        } catch { /* the account's switches still work if the publishing machine is unreachable */ }
      }
      return answer(200, live ? {deploys, verified,checkedAt:Date.now(),catalogVersion:'${CATALOG_VERSION}'} : {deploys});
    }
    if (['/.cloudfact/remove', '/.cloudfact/project'].includes(url.pathname) && request.method === 'POST') {
      let body;
      try { body = await request.json(); } catch { return answer(400, { error: 'bad_request' }); }
      if (!body || typeof body.name !== 'string') return answer(400, { error: 'bad_request' });
      if (!targets.manager || !targets.manager.names.includes(body.name)) return answer(404, { error: 'unknown' });
      if (url.pathname.endsWith('/remove') && body.confirm !== body.name) return answer(400, { error: 'confirmation_required' });
      return answer(200, await manageCatalog(targets.manager, url.pathname.replace('/.cloudfact', ''), body));
    }
    if (url.pathname === '/.cloudfact/power' && request.method === 'POST') {
      let body = null;
      try {
        body = await request.json();
      } catch {}
      const name = body && body.name;
      const on = body && body.on;
      if (typeof name !== 'string' || typeof on !== 'boolean') return answer(400, { error: 'bad_request' });
      if (Object.prototype.hasOwnProperty.call(targets.tunnels, name)) return answer(200, { name, on: await switchTunnel(targets.tunnels[name], on) });
      if (targets.workers.includes(name)) {
        await switchWorker(env, name, on);
        return answer(200, { name, on });
      }
      return answer(404, { error: 'unknown', message: 'this page cannot switch ' + name });
    }
  } catch (e) {
    return answer(502, { error: 'failed', message: String((e && e.message) || e) });
  }
  return answer(404, { error: 'not_found' });
}
`;
