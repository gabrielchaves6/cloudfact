/* global Buffer, Request, Response, URL, crypto, fetch, process */
import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from 'playwright-core';
import { build } from 'esbuild';
import { CloudfactPasskeys } from './worker.mjs';

test(
  'one catalog session opens registered proxies and static sites, respecting local permissions and logout',
  { timeout: 30000 },
  async (t) => {
    const site = 'https://app.example.workers.dev',
      legacy = 'https://catalog.example.workers.dev';
    const client = 'https://backups.example.workers.dev',
      other = 'https://other.example.workers.dev';
    const owner = 'owner@example.com',
      guest = 'guest@example.com';
    const origins = [site, legacy, client, other];
    const settings = {
      origins,
      rpID: 'example.workers.dev',
      sso: [site, legacy],
      catalog: { source: legacy, address: site, audience: 'catalog-alias', clients: 'registered' },
    };
    const sql = new DatabaseSync(':memory:');
    t.after(() => sql.close());
    const keys = new CloudfactPasskeys(
      {
        storage: {
          sql: {
            exec(statement, ...values) {
              const rows = sql.prepare(statement).all(...values);
              return { toArray: () => rows };
            },
          },
        },
      },
      {
        RP_ID: 'example.workers.dev',
        ORIGINS: origins.join(','),
        ACCOUNTS: JSON.stringify([
          { id: 'owner', emails: [owner] },
          { id: 'guest', emails: [guest] },
        ]),
      },
    );
    const bundle = await build({
      stdin: {
        contents:
          "export { WORKER_SOURCE,wranglerConfig } from './src/backends/workers/gate-worker.ts';export { PROXY_WORKER_SOURCE,proxyWranglerConfig } from './src/backends/workers/proxy-worker.ts';export { accountWorker } from './src/backends/workers/account.ts';",
        resolveDir: '..',
      },
      bundle: true,
      format: 'esm',
      platform: 'node',
      write: false,
      define: { 'import.meta.url': JSON.stringify(import.meta.url) },
    });
    const moduleFrom = async (source) => import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
    const { WORKER_SOURCE, wranglerConfig, PROXY_WORKER_SOURCE, proxyWranglerConfig, accountWorker } = await moduleFrom(
      bundle.outputFiles[0].text,
    );
    const catalogBuild = accountWorker(legacy, WORKER_SOURCE, wranglerConfig('catalog', '2026-10-01', true), settings);
    const proxyBuild = accountWorker(client, PROXY_WORKER_SOURCE, proxyWranglerConfig('backups', '2026-10-01', true), settings);
    const staticBuild = accountWorker(other, WORKER_SOURCE, wranglerConfig('other', '2026-10-01', true), settings);
    const staticSite = await moduleFrom(staticBuild.source);
    const catalog = await moduleFrom(
      catalogBuild.source.replace(
        "import { WorkerEntrypoint as CatalogBase } from 'cloudflare:workers';",
        'class CatalogBase { constructor(env){this.env=env;this.ctx={}} }',
      ) + '\nexport {sessionCookie};',
    );
    const proxy = await moduleFrom(
      proxyBuild.source +
        '\nasync function fetch(target,init) {if(new URL(target).origin!=="https://origin.invalid" || init.headers.has("cookie")) throw Error("unexpected proxy request");return new Response("backup content",{headers:{"content-type":"text/html"}})}',
    );
    const env = (aud, config, allowed) => ({
      ...JSON.parse(config).vars,
      CLOUDFACT_ACCESS: '1',
      CLOUDFACT_PASSKEYS: '1',
      CLOUDFACT_ACCESS_TEAM: 'team.cloudflareaccess.com',
      CLOUDFACT_ACCESS_AUD: aud,
      CLOUDFACT_SESSION_SECRET: crypto.randomUUID(),
      CLOUDFACT_KEYS: { idFromName: (v) => v, get: () => ({ fetch: (url, init) => keys.fetch(new Request(url, init)) }) },
      CLOUDFACT_ACCESS_EMAILS: allowed.join(','),
    });
    const catalogEnv = {
      ...env('main', catalogBuild.config, [owner, guest]),
      ASSETS: {
        fetch: () =>
          new Response(
            '<a target="_blank" rel="noopener" id="open" href="' +
              client +
              '/snapshots?tab=all">Backups</a><a target="_blank" rel="noopener" id="other" href="' +
              other +
              '/">Other</a>',
            {
              headers: { 'content-type': 'text/html' },
            },
          ),
      },
    };
    const appEnv = { ...env('vault', proxyBuild.config, [owner]), CLOUDFACT_ORIGIN: 'https://origin.invalid' };
    const staticEnv = {
      ...env('other', staticBuild.config, [owner]),
      ASSETS: { fetch: () => new Response('static content', { headers: { 'content-type': 'text/html' } }) },
    };
    const alias = new catalog.CloudfactCatalog(catalogEnv);
    const browser = await chromium.launch(
      process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chrome' },
    );
    t.after(() => browser.close());
    const context = await browser.newContext();
    context.setDefaultTimeout(9000);
    const visits = [];
    await context.route('**/*', async (route) => {
      const raw = route.request(),
        url = new URL(raw.url());
      if (!origins.includes(url.origin)) return route.abort();
      const req = new Request(raw.url(), { method: raw.method(), headers: await raw.allHeaders(), body: raw.postData() || undefined });
      const res =
        url.origin === site
          ? await alias.fetch(req)
          : url.origin === legacy
            ? await catalog.default.fetch(req, catalogEnv, {})
            : url.origin === client
              ? await proxy.default.fetch(req, appEnv, {})
              : await staticSite.default.fetch(req, staticEnv, {});
      visits.push([url.origin, url.pathname, req.method, res.status]);
      return route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: await res.text() });
    });
    const signIn = async (email) => {
      const cookie = await catalog.sessionCookie({ ...catalogEnv, CLOUDFACT_ACCESS_AUD: settings.catalog.audience }, email, true);
      await context.addCookies([
        { url: site, name: 'cloudfact_session', value: cookie.split(';')[0].split('=')[1], secure: true, httpOnly: true, sameSite: 'Lax' },
      ]);
    };
    const source = await context.newPage();
    await signIn(owner);
    const catalogResponse = await source.goto(site);
    assert.match(catalogResponse.headers()['x-cloudfact-catalog-version'], /^[a-f0-9]{12}$/);
    const [tab] = await Promise.all([context.waitForEvent('page'), source.locator('#open').click()]);
    await tab.getByText('backup content', { exact: true }).waitFor();
    assert.equal(tab.url(), client + '/snapshots?tab=all');
    const [second] = await Promise.all([context.waitForEvent('page'), source.locator('#other').click()]);
    await second.getByText('static content', { exact: true }).waitFor();
    assert.ok(
      visits.some(([where, path, method, status]) => where === site && path.endsWith('/offer') && method === 'POST' && status === 200),
    );
    assert.ok(visits.some(([where, path, , status]) => where === client && path.endsWith('/accept') && status === 200));
    assert.ok(!visits.some(([, path]) => path.includes('/keys/') || path.endsWith('/code')));
    const sessionCookies = (await context.cookies()).filter((c) => c.name === 'cloudfact_session');
    assert.equal(sessionCookies.length, 3);
    assert.ok(sessionCookies.every((c) => c.httpOnly && c.secure && !c.domain.startsWith('.')));
    for (const origin of [other, site]) {
      const r = await proxy.default.fetch(
        new Request(client + '/.cloudfact/sso/offer', { method: 'OPTIONS', headers: { origin } }),
        appEnv,
        {},
      );
      assert.ok([403, 404].includes(r.status));
      assert.equal(r.headers.has('access-control-allow-origin'), false);
    }
    await source.evaluate(() => fetch('/.cloudfact/logout', { method: 'POST', redirect: 'manual' }).then(() => true));
    for (const page of [tab, second]) {
      await page.reload();
      await page.locator('#email').waitFor();
    }
    await signIn(guest);
    await tab.reload();
    await tab.locator('#email').waitFor();
    assert.ok(visits.some(([where, path, , status]) => where === client && path.endsWith('/accept') && status === 403));
    assert.ok(!visits.some(([, path]) => path.endsWith('/code')));
  },
);
