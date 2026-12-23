/* global Buffer, Response, URL, document, getComputedStyle, innerWidth, process, window */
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
  const names = ['lumen', 'atlas-viagens', 'financas-pessoais', 'mapa-de-entregas', 'notas', 'terminal'];
  const selected = {};
  const links = {
    lumen: { state: 'on' },
    'financas-pessoais': { state: 'on', expiresAt: '2020-01-01T00:00:00Z' },
    'mapa-de-entregas': { state: 'on', expiresAt: '2020-01-01T00:00:00Z' },
  };
  const renewals = [];
  let preferred = null;
  const deploys = names.map((name, i) => ({
    name,
    url: 'https://' + name + (i === 2 || i === 3 ? '.sample.workers.dev' : '.example.com'),
    visibility: i === 0 ? 'access' : 'private',
    kind: i < 2 ? 'app' : 'static',
    origin: i < 2 ? 'vm' : i === 5 ? 'ssh' : 'cloudflare',
    inAccount: true,
    removable: true,
    switchable: true,
    off: i === 4,
    bytes: i < 2 ? null : 1024000,
    modifiedAt: '2026-12-20T12:00:00Z',
    project: i < 2 ? 'studio' : null,
  }));
  const gallery = galleryHtml({ accountId: 'example', projects: [{ project: 'studio', deploys }] }, { control: true }).replace(
    '</h1>',
    '</h1><span class="slogan">Old subtitle</span>',
  );
  const symbol = 'data:image/png;base64,' + (await readFile('../brand/favicon.png')).toString('base64');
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
            CLOUDFACT_API_TOKEN: 'test-only',
            CLOUDFACT_ACCOUNT_ID: 'fixture',
            CLOUDFACT_CONTROL_TARGETS: JSON.stringify({
              workers: names.slice(0, 5),
              manager: { url: 'https://manager.example.com', names, key: 'fixture', cookieKey: 'fixture' },
            }),
            CLOUDFACT_PASSKEYS: '1',
            CLOUDFACT_SESSION_SECRET: 'test-only',
            RESEND_API_KEY: 'test-only',
          },
          durableObjects: {
            STORE: { className: 'CloudfactStore', useSQLite: true },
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
            if (req.url.startsWith('https://api.cloudflare.com/'))
              return Response.json({
                success: true,
                result: names.map((id) => ({ id, tags: id === 'notas' ? ['cloudfact:off'] : ['cloudfact:vis:private'] })),
              });
            if (req.url.startsWith('https://manager.example.com/')) {
              assert.equal(req.headers.get('authorization'), 'Bearer fixture');
              if (req.url.endsWith('/state')) return Response.json({ names });
              if (req.url.endsWith('/state?live=1')) return Response.json({ names, links });
              if (req.url.endsWith('/renew')) {
                const { name, expiresAt } = await req.json();
                assert.equal(links[name].expiresAt, expiresAt);
                renewals.push(name);
                links[name] = {
                  state: 'on',
                  expiresAt: new Date(Date.now() + 86400000).toISOString(),
                  href: 'https://' + name + '.sample.workers.dev/#key=fixture',
                };
                return Response.json({ name, link: links[name] });
              }
              if (req.url.endsWith('/icon')) {
                const { name, icon, worker } = await req.json();
                if (icon) selected[name] = icon;
                else delete selected[name];
                return Response.json({ name, applied: worker });
              }
              assert.ok(req.url.endsWith('/machines'));
              if (req.method === 'POST') preferred = (await req.json()).id;
              return Response.json({
                machines: [
                  { id: 'vm', kind: 'vm', label: 'servidor', connected: true, apps: names.slice(0, 2) },
                  { id: 'ssh:studio:22', kind: 'ssh', label: 'studio', connected: false, apps: ['terminal'] },
                ],
                preferred,
                checkedAt: Date.now(),
                icons: { 'project:studio': symbol },
                selected,
              });
            }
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
  await page.addInitScript(() => window.localStorage.setItem('cloudfact-view-v2', 'grid'));
  await page.goto(origin);
  const avatar = page.locator('#cf-profile summary');
  assert.equal(await avatar.count(), 0);
  await page.locator('#email').fill(email);
  await page.locator('#emailForm button[type=submit]').click();
  await page.locator('#code').fill(await code.promise);
  await page.locator('#codeForm button').click();
  await avatar.waitFor();
  assert.equal(await page.locator('body.list').count(), 1);
  assert.equal(await page.locator('#view, .shot, iframe').count(), 0);
  assert.equal(await avatar.innerText(), 'A');
  const fresh = await page.request.get(origin + '/index.html', { headers: { 'if-none-match': '"static"' } });
  assert.equal(fresh.status(), 200);
  assert.equal(fresh.headers()['cache-control'], 'private, no-store');
  assert.equal(fresh.headers().etag, undefined);
  assert.ok((await fresh.text()).includes('ana&amp;team@example.com'));
  const main = page.locator('main');
  const first = main.locator('[data-name=lumen]');
  const favicon = first.locator('button.cf-favicon');
  const picker = page.locator('#cf-picker');
  const filters = page.getByRole('tablist', { name: 'Hospedagem' });
  const allPlaces = filters.getByRole('tab', { name: /^Todos / });
  const state = page.locator('#cf-filter-state');
  const options = page.getByRole('listbox', { name: 'Estado do link' });
  const refresh = page.locator('#cf-refresh');
  const archive = first.locator('.cf-arch');
  const dialogSave = picker.getByRole('button', { name: 'Salvar' });
  await first.locator('.cf-favicon.loaded').waitFor();
  assert.equal(await page.locator('.slogan').count(), 0);
  assert.equal(await first.locator('.title a').getAttribute('href'), 'https://lumen.example.com');
  const expiredTab = page.locator('[data-tab=expired]');
  const catalogTab = page.locator('[data-tab=catalog]');
  const expired = main.locator('[data-name=financas-pessoais]');
  await expiredTab.locator('.cf-count', { hasText: '2' }).waitFor();
  assert.equal(await catalogTab.locator('.cf-count').innerText(), '4');
  assert.equal(await main.locator('.card:visible').count(), 4);
  assert.equal(await expired.isVisible(), false);
  assert.equal(await page.locator('#cf-renew-all').isVisible(), false);
  const badIcon = await page.request.post(origin + '/.cloudfact/icon', {
    headers: { origin, 'x-cloudfact': '1' },
    data: { name: 'lumen', icon: '<svg></svg>' },
  });
  assert.equal(badIcon.status(), 400);
  const badOrigin = await page.request.post(origin + '/.cloudfact/archive', {
    headers: { origin: 'https://invalid.example', 'x-cloudfact': '1' },
    data: { name: 'lumen', archived: true },
  });
  assert.equal(badOrigin.status(), 403);
  const unknown = await page.request.post(origin + '/.cloudfact/archive', {
    headers: { origin, 'x-cloudfact': '1' },
    data: { name: 'other', archived: true },
  });
  assert.equal(unknown.status(), 404);
  assert.equal(await page.locator('#cf-checked, #cf-bar select').count(), 0);
  assert.equal(await page.locator('header #q + #cf-refresh + #cf-profile').count(), 1);
  assert.equal(await refresh.innerText(), '');
  assert.equal(await refresh.getAttribute('aria-label'), 'Atualizar');
  await refresh.hover();
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#cf-refresh'), '::after').visibility === 'visible');
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).scrollbarWidth), 'none');
  assert.equal(await allPlaces.getAttribute('aria-selected'), 'true');
  assert.equal(await allPlaces.innerText(), '4');
  assert.equal(await allPlaces.locator('svg path').getAttribute('d'), await catalogTab.locator('svg path').getAttribute('d'));
  const revision = await page.locator('body').getAttribute('data-cf-version');
  assert.match(revision, /^[a-f0-9]{12}$/);
  // Reproduce an open tab that predates the icon and a newer version returned by live status.
  await page.evaluate(() => {
    document.body.dataset.cfVersion = 'previous';
    document.querySelector('#cf-place-all svg').replaceWith('Todos');
  });
  await Promise.all([page.waitForEvent('domcontentloaded'), refresh.click()]);
  await allPlaces.locator('svg').waitFor();
  await expiredTab.locator('.cf-count', { hasText: '2' }).waitFor();
  assert.equal(await page.locator('body').getAttribute('data-cf-version'), revision);
  assert.equal(await allPlaces.innerText(), '4');
  await filters.locator('[data-place=vm]').click();
  assert.equal(await main.locator('.card:visible').count(), 2);
  await page.keyboard.press('ArrowRight');
  assert.equal(await filters.getByRole('tab', { selected: true }).getAttribute('data-place'), 'ssh');
  assert.equal(await main.locator('.card:visible').count(), 1);
  await page.keyboard.press('Home');
  assert.equal(await main.locator('.card:visible').count(), 4);
  await state.click();
  assert.equal(await options.getByRole('option').count(), 5);
  await options.getByRole('option', { name: 'Links desligados' }).click();
  assert.equal(await main.locator('.card:visible').count(), 1);
  assert.equal(await state.innerText(), 'Links desligados');
  await state.press('ArrowDown');
  assert.equal(await options.getByRole('option', { selected: true }).innerText(), 'Links desligados');
  await page.keyboard.press('Escape');
  assert.ok(await state.evaluate((el) => document.activeElement === el));
  await state.click();
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  assert.equal(await state.innerText(), 'Todos os links');
  assert.equal(await main.locator('.card:visible').count(), 4);
  links.lumen.state = 'stopped';
  const originalDocument = await page.locator('body').elementHandle();
  await refresh.click();
  await first.locator('.cf-health').getByText('Desligado').waitFor();
  assert.ok(await originalDocument.evaluate((body) => body.isConnected));
  assert.ok(await first.locator('[data-power]').isDisabled());
  assert.equal(await first.locator('[data-power]').getAttribute('aria-checked'), 'false');
  assert.equal(renewals.length, 0);
  await expiredTab.click();
  await expired.waitFor();
  assert.equal(new URL(page.url()).hash, '#expired');
  assert.equal(await state.isVisible(), false);
  assert.equal(await main.locator('.card:visible').count(), 2);
  await page.reload();
  await expired.waitFor();
  await expired.locator('.cf-arch').click();
  await expired.waitFor({ state: 'hidden' });
  assert.equal(await expiredTab.locator('.cf-count').innerText(), '1');
  await page.locator('[data-tab=archive]').click();
  await expired.locator('.cf-arch').click();
  await expired.waitFor({ state: 'hidden' });
  await expiredTab.click();
  await expired.waitFor();
  await expired.locator('.cf-renew').click();
  await expired.waitFor({ state: 'hidden' });
  assert.equal(await expiredTab.locator('.cf-count').innerText(), '1');
  assert.equal(await catalogTab.locator('.cf-count').innerText(), '5');
  assert.equal(await expired.locator('.title a').getAttribute('href'), links['financas-pessoais'].href);
  assert.equal(await expired.locator('.actions [data-copy]').getAttribute('data-copy'), links['financas-pessoais'].href);
  await page.locator('#cf-renew-all').click();
  await page.locator('#cf-renew-all').waitFor({ state: 'hidden' });
  assert.deepEqual(renewals, ['financas-pessoais', 'mapa-de-entregas']);
  assert.equal(await page.locator('#cf-extra-empty').innerText(), 'Nenhum link expirado.');
  await catalogTab.click();
  await expired.waitFor();
  assert.equal(await main.locator('.card:visible').count(), 6);
  links.lumen.state = 'on';
  await refresh.click();
  await first.locator('.cf-health').waitFor({ state: 'hidden' });
  assert.ok(await first.locator('[data-power]').isEnabled());
  await favicon.click();
  await picker.locator('.cf-swatch').first().click();
  await page.keyboard.press('Escape');
  assert.equal(selected.lumen, undefined);
  await favicon.click();
  await picker.locator('.cf-swatch').first().click();
  await dialogSave.click();
  await picker.waitFor({ state: 'detached' });
  assert.ok(selected.lumen.startsWith('data:image/png;base64,'));
  await page.reload();
  await first.locator('.cf-favicon.loaded').waitFor();
  await expired.locator('.title a[href$="fixture"]').waitFor({ state: 'attached' });
  assert.equal(await favicon.locator('img').getAttribute('src'), selected.lumen);
  await favicon.click();
  await picker.locator('input[type=file]').setInputFiles('../brand/favicon.png');
  await picker.locator('[aria-label="Imagem enviada"][aria-pressed=true]').waitFor();
  await picker.locator('.cf-original').click();
  await dialogSave.click();
  await picker.waitFor({ state: 'detached' });
  assert.equal(selected.lumen, undefined);
  assert.equal(await favicon.locator('img').getAttribute('src'), symbol);
  await archive.click();
  await first.waitFor({ state: 'hidden' });
  assert.equal(await main.locator('.card:visible').count(), 5);
  await page.reload();
  await page.locator('[data-tab=archive] .cf-count', { hasText: '1' }).waitFor();
  assert.equal(await first.isVisible(), false);
  await page.locator('[data-tab=archive]').click();
  await first.waitFor();
  assert.equal(await main.locator('.card:visible').count(), 1);
  await archive.click();
  await first.waitFor({ state: 'hidden' });
  await page.locator('[data-tab=catalog]').click();
  await first.locator('[data-host-for]').click();
  const hosts = page.locator('#cf-machines');
  await hosts.locator('.cf-highlight').waitFor();
  assert.ok(await refresh.isHidden());
  assert.ok(await main.isHidden());
  const makeDefault = hosts.getByRole('button', { name: 'Definir como padrão' });
  assert.equal(await makeDefault.count(), 2);
  assert.equal(await makeDefault.last().isDisabled(), true);
  await makeDefault.first().click();
  await hosts.locator('.cf-badge').waitFor();
  assert.equal(preferred, 'vm');
  await hosts.getByText('Usar seleção automática').click();
  await hosts.locator('.cf-badge').waitFor({ state: 'hidden' });
  assert.equal(preferred, null);
  await hosts.locator('.cf-highlight').click();
  await first.waitFor();
  assert.equal(await main.locator('.card:visible').count(), 1);
  await page.locator('#q').fill('');
  await favicon.click();
  await page.keyboard.press('Escape');
  const menu = page.locator('#cf-profile .cf-menu');
  assert.equal(await menu.isVisible(), false);
  for (const width of [1280, 1024, 768, 460, 390, 320]) {
    await page.setViewportSize({ width, height: 760 });
    assert.ok(
      await main
        .locator('.card:visible')
        .evaluateAll(([first, second]) => second.getBoundingClientRect().top >= first.getBoundingClientRect().bottom),
      'Expected a single list column at ' + width + 'px',
    );
    assert.ok(await page.locator('#cf-tabs').evaluate((node) => node.scrollWidth <= node.clientWidth));
    assert.ok(await filters.evaluate((node) => node.scrollWidth <= node.clientWidth));
    assert.ok(await allPlaces.locator('svg').isVisible());
    await state.click();
    assert.ok(await options.evaluate((el) => el.getBoundingClientRect().left >= 0 && el.getBoundingClientRect().right <= innerWidth));
    await avatar.click();
    assert.ok(await options.isHidden());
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
