import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { fakeCloudflareApi } from './fake-cloudflare.js';
import { tmpDir, writeSite } from './helpers.js';

describe('Cloudflare Access', () => {
  let home: string;
  let site: string;
  const api = fakeCloudflareApi();

  beforeAll(() => {
    home = tmpDir();
    site = tmpDir('cloudfact-site-');
    writeSite(site);
    process.env.CLOUDFACT_HOME = home;
    process.env.CLOUDFLARE_API_TOKEN = 'test-token';
    process.env.CLOUDFLARE_ACCOUNT_ID = 'acc123';
    process.env.FAKE_WRANGLER_LOG = path.join(home, 'wrangler.log');
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(path.join(home, 'config.json'), JSON.stringify({ wranglerCommand: path.resolve('tests/fixtures/fake-wrangler.sh') }));
    vi.stubGlobal('fetch', api.fetchImpl);
  });
  afterAll(() => {
    vi.unstubAllGlobals();
    delete process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
    fs.rmSync(home, { recursive: true, force: true });
    fs.rmSync(site, { recursive: true, force: true });
  });

  it('creates the team, the one-time PIN provider and the app; deploys the worker in access mode', async () => {
    const { deploy } = await import('../src/cloudfact.js');
    const r = await deploy({
      path: site,
      name: 'team-site',
      backend: 'workers',
      access: ['Ana@Example.com', 'bob@example.com', 'ana@example.com'],
    });
    expect(r.url).toBe('https://team-site.example-sub.workers.dev');
    expect(r.privateUrl).toBeNull(); // identity replaces the key link
    expect(r.access).toEqual({
      appId: 'app-1',
      aud: 'aud-1',
      domain: 'team-site.example-sub.workers.dev',
      emails: ['ana@example.com', 'bob@example.com'],
      teamDomain: 'cloudfact-acc123.cloudflareaccess.com',
    });
    expect(api.state.org?.auth_domain).toBe('cloudfact-acc123.cloudflareaccess.com');
    expect(api.state.idps.map((i) => i.type)).toEqual(['onetimepin']);
    const app = api.state.apps[0].body as { type: string; domain: string; policies: { include: { email: { email: string } }[] }[] };
    expect(app.type).toBe('self_hosted');
    expect(app.domain).toBe('team-site.example-sub.workers.dev/.cloudfact/login'); // Access guards the sign-in path only
    expect(app.policies[0].include.map((i) => i.email.email)).toEqual(['ana@example.com', 'bob@example.com']);
    const log = fs.readFileSync(path.join(home, 'wrangler.log'), 'utf8');
    expect(log).toContain(
      '--var CLOUDFACT_ACCESS:1 --var CLOUDFACT_ACCESS_AUD:aud-1 --var CLOUDFACT_ACCESS_TEAM:cloudfact-acc123.cloudflareaccess.com --var CLOUDFACT_ACCESS_EMAILS:ana@example.com,bob@example.com',
    );
    expect(log).not.toContain('secret put');
    expect(log).not.toContain('CLOUDFACT_PASSKEYS');
    // the sign-in key ships with the version, is kept for the next deploy and never leaves in a summary
    const shipped = JSON.parse(fs.readFileSync(path.join(home, 'wrangler.log.secrets'), 'utf8')) as Record<string, string>;
    const kept = JSON.parse(fs.readFileSync(path.join(home, 'deploys', 'team-site', 'state.json'), 'utf8')) as { sessionSecret: string };
    expect(shipped.CLOUDFACT_SESSION_SECRET).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(kept.sessionSecret).toBe(shipped.CLOUDFACT_SESSION_SECRET);
    expect(JSON.stringify(r)).not.toContain(shipped.CLOUDFACT_SESSION_SECRET);
    expect(fs.readdirSync(path.join(home, 'deploys', 'team-site', 'worker'))).not.toContain('.deploy-secrets.json');
    expect(log.split('\n').filter((l) => l.startsWith('deploy'))).toHaveLength(1); // app created first: no second deploy needed
  });

  it('redeploy updates the existing app (PUT) instead of creating another', async () => {
    const { deploy } = await import('../src/cloudfact.js');
    const before = JSON.parse(fs.readFileSync(path.join(home, 'wrangler.log.secrets'), 'utf8')) as Record<string, string>;
    await deploy({ path: site, name: 'team-site', backend: 'workers', access: ['carol@example.com'] });
    expect(api.state.apps).toHaveLength(1);
    expect(api.calls.filter((c) => c.method === 'PUT' && c.path.includes('/access/apps/'))).toHaveLength(1);
    // same sign-in key: a redeploy signs nobody out
    const after = JSON.parse(fs.readFileSync(path.join(home, 'wrangler.log.secrets'), 'utf8')) as Record<string, string>;
    expect(after.CLOUDFACT_SESSION_SECRET).toBe(before.CLOUDFACT_SESSION_SECRET);
  });

  it('updates the sign-in path app when a legacy whole-host app also exists', async () => {
    const { deploy } = await import('../src/cloudfact.js');
    const current = api.state.apps[0];
    const legacy = { ...current, id: 'legacy-root', aud: 'legacy-aud', domain: 'team-site.example-sub.workers.dev' };
    const stateFile = path.join(home, 'deploys', 'team-site', 'state.json');
    const before = fs.readFileSync(stateFile);
    api.state.apps.unshift(legacy); // Cloudflare may list the whole-host app first after an older client redeploys it.
    try {
      const r = await deploy({ path: site, name: 'team-site', backend: 'workers', access: ['carol@example.com'] });
      expect(r.access?.appId).toBe(current.id);
      expect(api.calls.filter((c) => c.method === 'PUT' && c.path.includes('/access/apps/')).at(-1)?.path).toBe(
        `/accounts/acc123/access/apps/${current.id}`,
      );
      expect(api.state.apps).toHaveLength(2); // neither application is deleted or moved onto the other's destination
    } finally {
      api.state.apps.splice(api.state.apps.indexOf(legacy), 1);
      fs.writeFileSync(stateFile, before);
    }
  });

  it('binds the private registry only for configured origins and preserves Access provider restrictions', async () => {
    const { deploy } = await import('../src/cloudfact.js');
    const app = api.state.apps[0];
    api.state.idps.push({ id: 'keys', type: 'passkeys' });
    const file = path.join(home, 'passkeys.json');
    fs.writeFileSync(file, JSON.stringify({ origins: ['https://team-site.example-sub.workers.dev'] }));
    const redeploy = () => deploy({ path: site, name: 'team-site', backend: 'workers', access: ['carol@example.com'] });
    const log = () => fs.readFileSync(path.join(home, 'wrangler.log'), 'utf8').trim().split('\n').at(-1);
    expect((await redeploy()).access?.passkeys).toBe(true);
    expect(app.body).toMatchObject({
      auto_redirect_to_identity: false,
      policies: [{ decision: 'allow', include: [{ email: { email: 'carol@example.com' } }] }],
    });
    expect(log()).toContain('--var CLOUDFACT_PASSKEYS:1');
    const config = JSON.parse(fs.readFileSync(path.join(home, 'deploys', 'team-site', 'worker', 'wrangler.jsonc'), 'utf8'));
    expect(config.durable_objects.bindings).toContainEqual({
      name: 'CLOUDFACT_KEYS',
      class_name: 'CloudfactPasskeys',
      script_name: 'cloudfact-passkeys',
    });
    fs.unlinkSync(file);
    app.allowed_idps = [api.state.idps[0].id];
    expect((await redeploy()).access?.passkeys).toBeFalsy();
    expect(app.body).toMatchObject({ allowed_idps: app.allowed_idps, auto_redirect_to_identity: true });
    expect(log()).not.toContain('CLOUDFACT_PASSKEYS');
    expect(api.state.idps.map((p) => p.type)).toEqual(['onetimepin', 'passkeys']);
  });

  it('remove deletes the worker and the access app', async () => {
    const { remove } = await import('../src/cloudfact.js');
    const r = await remove('team-site');
    expect(r.remote).toBe('worker deleted; access app deleted');
    expect(api.state.apps).toHaveLength(0);
  });

  it('--access on the tunnel backend is refused with guidance', async () => {
    const { deploy } = await import('../src/cloudfact.js');
    await expect(deploy({ path: site, backend: 'tunnel', access: ['x@y.z'] })).rejects.toThrow(/workers backend/);
  });
});

describe('Access without an API token', () => {
  it('explains how to get one', async () => {
    const { accessContext } = await import('../src/services/access.js');
    expect(() => accessContext({})).toThrow(/cloudfact login --token/);
  });
});
