/* global Buffer, Response, URL, document, innerWidth, process */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { build } from 'esbuild';

test('the signed-in catalog shows the current account, manages passkeys and signs out', { timeout: 30000 }, async (t) => {
  const bundle = await build({
    stdin: {
      contents: `export { WORKER_SOURCE } from './src/backends/workers/gate-worker.ts';
                 export { galleryHtml } from './src/services/gallery.ts';`,
      resolveDir: '..',
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
  });
  const { WORKER_SOURCE, galleryHtml } = await import(
    'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64')
  );
  const email = 'ana&team@example.com';
  const gallery = galleryHtml({ accountId: 'example', projects: [] }, { control: true });
  assert.ok(!gallery.includes(email));
  const code = Promise.withResolvers();
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      host: '127.0.0.1',
      https: true,
      cf: false,
      workers: [
        {
          name: 'catalog',
          modules: true,
          compatibilityDate: '2026-10-01',
          script:
            WORKER_SOURCE +
            `
        export class EmptyKeys {
          async fetch() { return Response.json({keys:[]}); }
        }`,
          bindings: {
            CLOUDFACT_ACCESS: '1',
            CLOUDFACT_ACCESS_TEAM: 'team.cloudflareaccess.com',
            CLOUDFACT_ACCESS_AUD: 'catalog',
            CLOUDFACT_ACCESS_EMAILS: email,
            CLOUDFACT_CONTROL: '1',
            CLOUDFACT_PASSKEYS: '1',
            CLOUDFACT_SESSION_SECRET: 'test-only',
            RESEND_API_KEY: 'test-only',
          },
          durableObjects: {
            LOGIN: { className: 'CloudfactLogin', useSQLite: true },
            CLOUDFACT_KEYS: { className: 'EmptyKeys', useSQLite: true },
          },
          serviceBindings: {
            ASSETS: async (req) => {
              const file = new URL(req.url).pathname.slice(1);
              if (['symbol.png', 'favicon.png', 'CloudFactsSans-Regular.woff2', 'CloudFactsSans-Medium.woff2'].includes(file))
                return new Response(await readFile('../brand/' + file));
              if (req.headers.has('if-none-match')) return new Response(null, { status: 304 });
              return new Response(gallery, { headers: { 'content-type': 'text/html', etag: '"static"' } });
            },
          },
          outboundService: async (req) => {
            assert.equal(req.url, 'https://api.resend.com/emails');
            code.resolve((await req.json()).text.match(/[0-9]{6}/)[0]);
            return Response.json({ id: 'fixture' });
          },
        },
      ],
    }),
  );
  t.after(() => mf.dispose());
  const { origin } = await mf.ready;
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ locale: 'en-US', ignoreHTTPSErrors: true });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.name));
  await page.goto(origin);
  const avatar = page.locator('#cf-profile summary');
  assert.equal(await avatar.count(), 0);
  await page.locator('#email').fill(email);
  await page.locator('#emailForm button[type=submit]').click();
  await page.locator('#code').fill(await code.promise);
  await page.locator('#codeForm button').click();
  await avatar.waitFor();
  assert.equal(await avatar.innerText(), 'A');
  const fresh = await page.request.get(origin + '/index.html', { headers: { 'if-none-match': '"static"' } });
  assert.equal(fresh.status(), 200);
  assert.equal(fresh.headers()['cache-control'], 'private, no-store');
  assert.equal(fresh.headers().etag, undefined);
  assert.ok((await fresh.text()).includes('ana&amp;team@example.com'));
  const menu = page.locator('#cf-profile .cf-menu');
  assert.equal(await menu.isVisible(), false);
  for (const width of [1280, 768, 460, 390, 320]) {
    await page.setViewportSize({ width, height: 760 });
    await avatar.click();
    assert.equal(await menu.locator('bdi').innerText(), email);
    assert.ok(await menu.evaluate((el) => el.getBoundingClientRect().left >= 0 && el.getBoundingClientRect().right <= innerWidth));
    assert.ok(await page.evaluate(() => document.querySelector('header').scrollWidth <= innerWidth));
    await page.keyboard.press('Escape');
    assert.equal(await menu.isVisible(), false);
    assert.ok(await avatar.evaluate((el) => el === document.activeElement));
  }
  await avatar.click();
  await page.locator('h1').click();
  assert.equal(await menu.isVisible(), false);
  await avatar.press('Enter');
  await page.getByRole('link', { name: 'Passkeys' }).click();
  await page.locator('#register').waitFor();
  await page.locator('a.back').click();
  await avatar.click();
  const logout = page.waitForResponse(origin + '/.cloudfact/logout');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.locator('#email').waitFor();
  assert.equal((await logout).request().method(), 'POST');
  assert.equal((await logout).status(), 303);
  assert.equal(page.url(), origin + '/');
  assert.equal(await avatar.count(), 0);
  await page.reload();
  assert.equal(await avatar.count(), 0);
  assert.deepEqual(errors, []);
});
