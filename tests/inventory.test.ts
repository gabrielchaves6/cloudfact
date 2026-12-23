import { afterEach, beforeEach, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import type { DeployState } from '../src/types.js';
import { catalogIcons, deployedIcon } from '../src/services/catalog-icons.js';
import { machineList, preferredSsh, selectMachine } from '../src/services/machines.js';
import { validIcon, selectedIcons, saveFavicon, publishIcon, faviconModule } from '../src/services/favicon.js';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-inventory-'));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});
const local = { name: 'test', backend: 'tunnel', mode: 'proxy', status: 'running' } as DeployState;
const remote = { ...local, name: 'demo', ssh: { destination: 'test-user@host', port: 22 } } as DeployState;
it('lists only apps on actual machines, omits usernames and cannot select an arbitrary SSH destination', () => {
  const rows = [local, remote, { ...local, internal: true }, { ...local, backend: 'workers' as const }];
  const { machines, preferred } = machineList(rows, dir);
  expect(machines).toHaveLength(2);
  expect(machines[0].apps).toEqual(['test']);
  expect(machines[1]).toMatchObject({ label: 'host', connected: false, apps: ['demo'] });
  expect(JSON.stringify(machines)).not.toContain('test-user');
  expect(preferred).toBeNull();
  expect(selectMachine('ssh:elsewhere:22', rows, dir)).toBe(false);
  expect(selectMachine(machines[1].id, rows, dir)).toBe(false);
  expect(selectMachine('vm', rows, dir)).toBe(true);
  expect(machineList(rows, dir).preferred).toBe('vm');
  expect(preferredSsh(() => rows, dir)).toBeNull();
  expect(selectMachine(null, rows, dir)).toBe(true);
  expect(machineList(rows, dir).preferred).toBeNull();
});
it('reads local project icons and refuses external, traversing or symlinked paths', () => {
  const site = path.join(dir, 'site');
  fs.mkdirSync(site);
  const image = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
  fs.writeFileSync(path.join(dir, 'other.svg'), image);
  const set = (src: string) => fs.writeFileSync(path.join(site, 'index.html'), '<head><link rel="icon" href="' + src + '"></head>');
  set('../other.svg');
  expect(deployedIcon(site)).toBeUndefined();
  set('https://invalid.example/favicon.ico');
  expect(deployedIcon(site)).toBeUndefined();
  if (process.platform !== 'win32') {
    fs.symlinkSync(path.join(dir, 'other.svg'), path.join(site, 'bad.svg'));
    set('bad.svg');
    expect(deployedIcon(site)).toBeUndefined();
  }
  fs.writeFileSync(path.join(site, 'brand.svg'), image);
  set('/brand.svg?v=8');
  expect(deployedIcon(site)).toMatch(/^data:image\/svg\+xml;base64,/);
  set('data:image/svg+xml,' + encodeURIComponent(image));
  expect(deployedIcon(site)).toMatch(/^data:image\/svg\+xml;base64,/);
  const icons = path.join(dir, 'catalog-icons', 'projects');
  fs.mkdirSync(icons, { recursive: true });
  fs.writeFileSync(path.join(icons, 'studio.svg'), image);
  expect(catalogIcons([{ ...local, project: 'studio' }], dir)['project:studio']).toMatch(/^data:image/);
});
function chunk(name: string, bytes: Buffer) {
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
const icon =
  'data:image/png;base64,' +
  Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(Buffer.alloc(64 * 257))),
    chunk('IEND', Buffer.alloc(0)),
  ]).toString('base64');
it('uses only small rasterized PNGs and can restore the project default', async () => {
  expect(validIcon(icon)).toBe(true);
  expect(validIcon('data:image/svg+xml,<svg/>')).toBe(false);
  expect(validIcon(icon + '"><script>')).toBe(false);
  expect(() => faviconModule('../fake.js', icon)).toThrow();
  await expect(saveFavicon('../test', icon, false, dir)).rejects.toThrow();
  await saveFavicon('test', icon, false, dir);
  expect(selectedIcons(dir).test).toBe(icon);
  await saveFavicon('test', null, false, dir);
  expect(selectedIcons(dir).test).toBeUndefined();
});
it('refuses to change an app with an unreleased or split version', async () => {
  let writes = 0;
  const call = async (route: string, body?: FormData | string) => {
    if (body) writes++;
    const result =
      route === '/versions'
        ? { items: [{ id: 'pending' }] }
        : route === '/deployments'
          ? { deployments: [{ versions: [{ version_id: 'before', percentage: 100 }] }] }
          : { tags: ['cloudfact'], bindings: [] };
    return Response.json({ success: true, result });
  };
  await expect(publishIcon(call, icon)).rejects.toThrow();
  expect(writes).toBe(0);
});
it('keeps the active version if inherited bindings are missing', async () => {
  const releases: string[] = [];
  const call = async (route: string, body?: FormData | string) => {
    if (route === '/content/v2') {
      const form = new FormData();
      form.set('index.js', new Blob(['export default {};'], { type: 'application/javascript+module' }), 'index.js');
      return new Response(form, { headers: { 'cf-entrypoint': 'index.js' } });
    }
    if (body) releases.push(route);
    const result =
      route === '/versions'
        ? body
          ? { id: 'two' }
          : { items: [{ id: 'one' }] }
        : route === '/deployments'
          ? { deployments: [{ versions: [{ version_id: 'one', percentage: 100 }] }] }
          : route === '/settings'
            ? { tags: ['cloudfact'], bindings: [{ type: 'secret_text', name: 'CLOUDFACT_KEY' }] }
            : { resources: { bindings: [] } };
    return Response.json({ success: true, result });
  };
  await expect(publishIcon(call, icon)).rejects.toThrow('Bindings changed');
  expect(releases).toEqual(['/versions']);
});
