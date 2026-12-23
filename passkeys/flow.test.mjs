/* global Request, Response, URL, crypto, Buffer, fetch, document, location, innerWidth */
import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from 'playwright-core';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { build } from 'esbuild';
import { CloudfactPasskeys } from './worker.mjs';

const sites = ['https://first.example.workers.dev', 'https://second.example.workers.dev'];
const emails = ['one@example.com', 'alias@example.com'];
const guest = 'other@example.com';
const directory = {
  RP_ID: 'example.workers.dev',
  ORIGINS: sites.join(','),
  ACCOUNTS: JSON.stringify([
    { id: 'a', emails },
    { id: 'b', emails: [guest] },
  ]),
};
function registry() {
  const db = new DatabaseSync(':memory:');
  const sql = {
    exec(statement, ...values) {
      const rows = db.prepare(statement).all(...values.map((x) => (x instanceof ArrayBuffer ? new Uint8Array(x) : x)));
      return { toArray: () => rows };
    },
  };
  return new CloudfactPasskeys({ storage: { sql } }, directory);
}
function invoke(keys, body) {
  return keys.fetch(new Request('https://keys/', { method: 'POST', body: JSON.stringify(body) }));
}

test('only configured accounts and origins may enroll, and challenges expire or get consumed once', async () => {
  const keys = registry();
  const start = { origin: sites[0], action: 'register', owner: emails[0], session: 'a', ticket: crypto.randomUUID() };
  for (const change of [
    { owner: 'stranger@example.com' },
    { origin: 'https://unlisted.example.workers.dev' },
    { owner: null, session: null },
  ]) {
    assert.equal((await invoke(keys, { ...start, ...change })).status, 403);
  }
  assert.equal((await invoke(keys, start)).status, 200);
  const finish = { ...start, action: 'save', session: 'b' };
  assert.equal((await invoke(keys, finish)).status, 403);
  assert.equal(keys.query('SELECT 1 FROM challenges').length, 0);
  await invoke(keys, start);
  keys.sql.exec('UPDATE challenges SET expires=0');
  assert.equal((await invoke(keys, { ...finish, session: 'a' })).status, 403);
  assert.equal(keys.query('SELECT 1 FROM challenges').length, 0);
});

test('session grants are bound to origins and verifier, expire, redeem once and cannot survive logout', async () => {
  const keys = registry();
  const [source, target] = sites;
  const session = { e: emails[0], sid: crypto.randomUUID(), r: 0, exp: Math.floor(Date.now() / 1000) + 900, authAt: 100 };
  const issue = { action: 'sso-issue', origin: source, peer: target, challenge: '1'.repeat(64), session };
  const grant = async () => (await (await invoke(keys, issue)).json()).ticket;
  const accept = async (ticket, change = {}) =>
    invoke(keys, { action: 'sso-redeem', origin: target, peer: source, challenge: issue.challenge, ticket, ...change });
  assert.equal((await invoke(keys, { ...issue, peer: 'https://unauthorized.example.workers.dev' })).status, 403);
  assert.equal((await invoke(keys, { ...issue, session: { ...session, e: 'unknown@example.com' } })).status, 403);
  assert.equal((await accept(await grant(), { challenge: '0'.repeat(64) })).status, 403);
  assert.equal((await accept(await grant(), { origin: source, peer: target })).status, 403);
  const stale = await grant();
  keys.sql.exec('UPDATE grants SET expires=0');
  assert.equal((await accept(stale)).status, 403);
  const ok = await grant();
  assert.deepEqual((await (await accept(ok)).json()).session, session);
  assert.equal((await accept(ok)).status, 403);
  const pending = await grant();
  await invoke(keys, { action: 'sso-revoke', origin: source, session });
  assert.equal((await accept(pending)).status, 403);
  assert.equal((await invoke(keys, issue)).status, 403);
});

test('browser enrolls after login, uses a passkey across apps, separates accounts and respects removal', async () => {
  const bundle = await build({
    entryPoints: ['../src/backends/workers/gate-worker.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
  });
  const moduleFrom = async (source) => import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  const { WORKER_SOURCE } = await moduleFrom(bundle.outputFiles[0].text);
  const {
    default: worker,
    sessionCookie,
    CloudfactLogin,
    mail,
  } = await moduleFrom(
    WORKER_SOURCE +
      `
    const mail = {};
    async function fetch(url, init) {
      if (url !== RESEND) throw Error('Unexpected network call');
      mail.pin = JSON.parse(init.body).text.match(/[0-9]{6}/)[0];
      return new Response();
    }
    export {sessionCookie,mail};
  `,
  );
  const cache = new Map();
  const codes = new CloudfactLogin({
    storage: {
      get: (key) => cache.get(key),
      put: (key, value) => cache.set(key, value),
      delete: (key) => cache.delete(key),
      list: ({ prefix }) => [...cache.entries()].filter(([key]) => key.startsWith(prefix)),
    },
  });
  const registryBuild = await build({
    entryPoints: ['worker.mjs'],
    platform: 'browser',
    bundle: true,
    format: 'esm',
    write: false,
    external: ['node:*'],
  });
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      workers: [
        {
          name: 'registry',
          modules: true,
          script: registryBuild.outputFiles[0].text,
          compatibilityDate: '2026-10-01',
          compatibilityFlags: ['nodejs_compat'],
          bindings: directory,
          durableObjects: { KEYS: { className: 'CloudfactPasskeys', useSQLite: true } },
        },
      ],
    }),
  );
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const namespace = await mf.getDurableObjectNamespace('KEYS', 'registry');
    const keys = namespace.get(namespace.idFromName('cloudfact'));
    const context = await browser.newContext({ locale: 'en-US', viewport: { width: 360, height: 780 } });
    const page = await context.newPage();
    const events = [];
    page.on('pageerror', (e) => events.push(e.name));
    page.setDefaultTimeout(5500);
    const cdp = await context.newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });
    const members = [...emails, guest];
    const config = sites.map((_, index) => ({
      CLOUDFACT_ACCESS: '1',
      CLOUDFACT_ACCESS_TEAM: 'team.cloudflareaccess.com',
      CLOUDFACT_ACCESS_AUD: 'app' + index,
      CLOUDFACT_SESSION_SECRET: crypto.randomUUID(),
      CLOUDFACT_PASSKEYS: '1',
      CLOUDFACT_KEYS: namespace,
      RESEND_API_KEY: 'test',
      LOGIN: { idFromName: (x) => x, get: () => ({ fetch: (url, init) => codes.fetch(new Request(url, init)) }) },
      ASSETS: { fetch: () => new Response('account home', { headers: { 'content-type': 'text/html' } }) },
    }));
    const paths = [];
    await context.route('**/*', async (route) => {
      const raw = route.request();
      const url = new URL(raw.url());
      const env = config[sites.indexOf(url.origin)];
      if (!env) return route.abort();
      env.CLOUDFACT_ACCESS_EMAILS = (env.members || members).join(',');
      const request = new Request(url, { method: raw.method(), headers: await raw.allHeaders(), body: raw.postData() || undefined });
      const res = await worker.fetch(request, env, {});
      paths.push([url.pathname, res.status]);
      return route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: await res.text() });
    });
    async function as(email) {
      const cookie = await sessionCookie(config[0], email, true);
      await context.addCookies([
        { name: 'cloudfact_session', value: cookie.split(';')[0].split('=')[1], url: sites[0], secure: true, httpOnly: true },
      ]);
      await page.goto(sites[0] + '/.cloudfact/passkeys');
    }
    await page.goto(sites[0] + '/');
    assert.equal(await page.locator('#passkey').isVisible(), true);
    assert.equal(await page.locator('#register').count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.locator('#email').fill(emails[0]);
    await page.locator('#emailForm button[type=submit]').click();
    await page.locator('#code').waitFor();
    await page.locator('#code').fill(mail.pin);
    await page.locator('#codeForm button').click();
    await page.getByText('account home', { exact: true }).waitFor();
    await page.goto(sites[0] + '/.cloudfact/passkeys');
    await page.locator('#name').fill('Test device');
    await page.locator('#add').click();
    await page.getByText('Test device', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    // An existing session on one site should go straight to the other site's passkey settings.
    config[0].CLOUDFACT_SSO_PEERS = sites[1];
    config[1].CLOUDFACT_SSO_PEERS = sites[0];
    config[1].members = [guest];
    await page.goto(sites[1] + '/.cloudfact/passkeys');
    await page.locator('#email').waitFor();
    assert.equal(await page.locator('#register').count(), 0);
    delete config[1].members;
    await page.reload();
    await page.getByText('Test device', { exact: true }).waitFor();
    const cookies = (await context.cookies()).filter((c) => c.name === 'cloudfact_session');
    assert.equal(cookies.length, 2);
    assert.notEqual(cookies[0].value, cookies[1].value);
    assert.ok(cookies.every((c) => c.httpOnly && c.secure && !c.domain.startsWith('.')));
    await page.goto(sites[1] + '/.cloudfact/passkeys/confirm');
    await page.locator('#email').waitFor();
    await page.locator('#passkey').click();
    await page.getByText('Test device', { exact: true }).waitFor();
    await page.evaluate(() => fetch('/.cloudfact/logout', { redirect: 'manual' }).then((r) => r.type));
    await page.goto(sites[1] + '/');
    await page.locator('#email').waitFor();
    await page.goto(sites[0] + '/');
    await page.locator('#email').waitFor();
    // A signed cookie that predates session IDs may resume, but cannot authorize new credentials.
    const legacy = await sessionCookie(config[0], emails[0], true, {});
    await context.addCookies([
      { name: 'cloudfact_session', value: legacy.split(';')[0].split('=')[1], url: sites[0], secure: true, httpOnly: true },
    ]);
    await page.goto(sites[1] + '/.cloudfact/passkeys');
    await page.getByText('Verify your identity', { exact: true }).waitFor();
    assert.equal(await page.locator('#register').count(), 0);
    await context.clearCookies();
    await page.goto(sites[1] + '/private?tab=2');
    await page.locator('#remember').uncheck();
    await page.locator('#passkey').click();
    await page.getByText('account home', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => location.search), '?tab=2');
    assert.equal((await context.cookies(sites[1])).find((c) => c.name === 'cloudfact_session').expires, -1);
    await page.goto(sites[0] + '/private?view=work');
    await page.getByText('account home', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => location.search), '?view=work');
    assert.equal((await context.cookies(sites[0])).find((c) => c.name === 'cloudfact_session').expires, -1);
    await as(guest);
    await page.waitForLoadState('networkidle');
    assert.equal(await page.locator('#keys li').count(), 0);
    const list = { origin: sites[0], action: 'list', owner: emails[0], session: 'fixture' };
    const [{ ref }] = (await (await invoke(keys, list)).json()).keys;
    const remove = { origin: sites[0], action: 'remove', owner: guest, ref, session: 'test' };
    assert.equal((await (await invoke(keys, remove)).json()).ok, false);
    await as(emails[1]);
    await page.getByText('Test device', { exact: true }).waitFor();
    page.once('dialog', (d) => d.accept());
    await page.locator('.remove').click();
    await page.getByText('Passkey removed.', { exact: true }).waitFor();
    assert.equal((await (await invoke(keys, list)).json()).keys.length, 0);
    await context.clearCookies();
    await page.goto(sites[0] + '/');
    await page.locator('#passkey').click();
    await page.locator('#err').waitFor({ state: 'visible' });
    assert.ok(paths.some(([path, status]) => path === '/.cloudfact/keys/authenticate' && status === 403));
    assert.deepEqual(events, []);
  } finally {
    await browser.close();
    await mf.dispose();
  }
});
