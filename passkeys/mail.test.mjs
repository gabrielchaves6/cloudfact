/* global Buffer, Response */
import assert from 'node:assert/strict';
import test from 'node:test';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { build } from 'esbuild';

test('an app can request only a branded login code via the catalog mail binding', { timeout: 15000 }, async () => {
  const bundle = await build({
    stdin: {
      contents: `export { WORKER_SOURCE } from './src/backends/workers/gate-worker.ts';
      export { MAIL_RPC } from './src/backends/workers/mail-js.ts';`,
      resolveDir: '..',
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
  });
  const { WORKER_SOURCE, MAIL_RPC } = await import(
    'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64')
  );
  const client = 'https://scout.example.workers.dev';
  const users = ['a@example.com', 'b@example.com'];
  const sender = 'Cloudfact <login@example.com>';
  const received = [];
  let sent;
  const bindings = {
    CLOUDFACT_ACCESS: '1',
    CLOUDFACT_ACCESS_TEAM: 'team.cloudflareaccess.com',
    CLOUDFACT_ACCESS_AUD: 'site',
    CLOUDFACT_ACCESS_EMAILS: users.join(','),
    CLOUDFACT_SESSION_SECRET: 'for-tests',
  };
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      workers: [
        {
          name: 'app',
          modules: true,
          compatibilityDate: '2026-10-01',
          script: WORKER_SOURCE,
          bindings,
          serviceBindings: { CLOUDFACT_MAILER: { name: 'catalog', entrypoint: 'CloudfactMailer' } },
          durableObjects: { LOGIN: { className: 'CloudfactLogin', useSQLite: true } },
        },
        {
          name: 'catalog',
          modules: true,
          compatibilityDate: '2026-10-01',
          script: WORKER_SOURCE + MAIL_RPC,
          bindings: { ...bindings, CLOUDFACT_MAIL_CLIENTS: client, CLOUDFACT_MAIL_FROM: sender, RESEND_API_KEY: 'test' },
          outboundService: async (req) => {
            assert.equal(req.url, 'https://api.resend.com/emails');
            received.push(await req.json());
            sent.resolve();
            return Response.json({ id: 'test' });
          },
        },
      ],
    }),
  );
  try {
    async function post(route, body, origin = client) {
      const r = await mf.dispatchFetch(origin + '/.cloudfact/' + route, {
        method: 'POST',
        headers: {
          origin,
          'accept-language': 'pt-BR',
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
      });
      assert.equal(r.status, 200);
      return r.json();
    }
    for (const email of users) {
      const count = received.length;
      sent = Promise.withResolvers();
      const { request, ttl } = await post('code', { email });
      await sent.promise;
      assert.equal(ttl, 600000);
      assert.equal(received.length, count + 1);
      const msg = received.at(-1);
      assert.equal(msg.from, sender);
      assert.equal(msg.subject, 'Código de acesso · Scout');
      assert.deepEqual(msg.to, [email]);
      const code = msg.text.match(/[0-9]{6}/)[0];
      assert.ok(msg.html.includes(code) && msg.html.includes('cid:cloudfact-mark'));
      assert.equal((await post('enter', { request, code })).ok, true);
    }
    await post('code', { email: 'unknown@example.com' });
    await post('code', { email: users[0] }, 'https://another.example.workers.dev');
    assert.equal(received.length, 2);
  } finally {
    await mf.dispose();
  }
});
