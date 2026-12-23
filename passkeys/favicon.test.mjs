/* global Buffer */
import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { deflateSync, crc32 } from 'node:zlib';

test('the managed favicon changes private app HTML only and keeps named exports', async (t) => {
  const result = await build({
    define: { 'import.meta.url': JSON.stringify(import.meta.url) },
    entryPoints: ['../src/services/favicon.ts'],
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
  });
  const { faviconModule } = await import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64'));

  function chunk(name, bytes) {
    const block = Buffer.alloc(12 + bytes.length);
    block.writeUInt32BE(bytes.length, 0);
    block.write(name, 4);
    bytes.copy(block, 8);
    block.writeUInt32BE(crc32(block.subarray(4, -4)), block.length - 4);
    return block;
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(64, 0);
  head.writeUInt32BE(64, 4);
  head[8] = 8;
  head[9] = 6;
  const pixels = Buffer.alloc(64 * (1 + 64 * 4), 170);
  for (let k = 0; k < 64; k++) pixels[k * 257] = 0;
  const icon =
    'data:image/png;base64,' +
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk('IHDR', head),
      chunk('IDAT', deflateSync(pixels)),
      chunk('IEND', Buffer.alloc(0)),
    ]).toString('base64');

  const wrapper = faviconModule('index.js', icon);
  const original = `export class Store {}
 export default {async fetch(request) {
 const route=new URL(request.url).pathname;
 if(route==='/api')return Response.json({ok:true});
 const headers={'cache-control':route==='/login'?'no-store':'private, no-cache','etag':'demo','content-type':'text/html; charset=utf-8','set-cookie':'session=fixture'};
 return new Response('<html><head><link rel="shortcut icon" href="/app.svg"><link rel="icon" href="/app-2.svg"><link rel="stylesheet" href="/app.css"></head><body>Hello</body></html>',{headers});
 }}`;
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      host: '127.0.0.1',
      cf: false,
      workers: [
        {
          name: 'fixture',
          compatibilityDate: '2026-10-01',
          modules: [
            { type: 'ESModule', path: 'cloudfact-favicon.mjs', contents: wrapper },
            { type: 'ESModule', path: 'index.js', contents: original },
          ],
        },
      ],
    }),
  );
  t.after(() => mf.dispose());
  const res = await mf.dispatchFetch('http://localhost/');
  const html = await res.text();
  assert.ok(html.includes(icon) && html.includes('Hello') && html.includes('/app.css'));
  assert.ok(!html.includes('/app.svg') && !html.includes('/app-2.svg'));
  assert.equal(res.headers.get('etag'), null);
  assert.equal(res.headers.get('set-cookie'), 'session=fixture');
  assert.ok(!(await (await mf.dispatchFetch('http://localhost/login')).text()).includes(icon));
  assert.deepEqual(await (await mf.dispatchFetch('http://localhost/api')).json(), { ok: true });
});
