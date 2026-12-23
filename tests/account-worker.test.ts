import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { accountDirectory, accountWorker } from '../src/backends/workers/account.js';
import { WORKER_SOURCE, wranglerConfig } from '../src/backends/workers/gate-worker.js';
import { PROXY_WORKER_SOURCE, proxyWranglerConfig } from '../src/backends/workers/proxy-worker.js';

const catalog = 'https://catalog.test.workers.dev';
const app = 'https://app.test.workers.dev';
const separate = 'https://other.test.workers.dev';
const directory = {
  origins: [catalog, app, separate],
  sso: [catalog, app],
  mail: { origin: catalog, clients: [app], from: 'Cloudfact <login@example.com>' },
};
const gate = wranglerConfig('catalog', '2026-10-01', true);
const proxy = proxyWranglerConfig('app', '2026-10-01', true);

describe('Optional account links', () => {
  it('only gives the named entry point and sender to the mail host', () => {
    const a = accountWorker(catalog, WORKER_SOURCE, gate, directory);
    const b = accountWorker(app, PROXY_WORKER_SOURCE, proxy, directory);
    expect(a.source).toContain('class CloudfactMailer extends WorkerEntrypoint');
    expect(JSON.parse(a.config).vars).toEqual({
      CLOUDFACT_MAIL_FROM: directory.mail.from,
      CLOUDFACT_MAIL_CLIENTS: app,
      CLOUDFACT_SSO_PEERS: app,
    });
    expect(b.source).not.toContain('extends WorkerEntrypoint');
    expect(JSON.parse(b.config).vars).toEqual({ CLOUDFACT_SSO_PEERS: catalog });
    expect(JSON.parse(b.config).services).toEqual([{ binding: 'CLOUDFACT_MAILER', service: 'catalog', entrypoint: 'CloudfactMailer' }]);
  });
  it('leaves standalone and unregistered apps alone', () => {
    for (const origin of [separate, 'https://unrelated.example.com']) {
      const out = accountWorker(origin, PROXY_WORKER_SOURCE, proxy, directory);
      expect(JSON.parse(out.config)).toEqual(JSON.parse(proxy));
      expect(out.source).toBe(PROXY_WORKER_SOURCE);
    }
  });
  it('rejects unknown peers, wildcards, non-HTTPS hosts and invalid mail groups', () => {
    for (const bad of ['http://catalog.example.com', 'https://*.example.com', 'https://host.example.com/path']) {
      expect(() => accountWorker(catalog, WORKER_SOURCE, gate, { origins: [catalog, bad], sso: [catalog, bad] })).toThrow();
    }
    expect(() => accountWorker(app, PROXY_WORKER_SOURCE, proxy, { ...directory, sso: [app, 'https://unlisted.example.com'] })).toThrow();
    expect(() => accountWorker(catalog, WORKER_SOURCE, gate, { ...directory, mail: { origin: catalog, clients: [catalog] } })).toThrow();
  });
});

describe('Private catalog address', () => {
  const alias = { source: catalog, address: separate, audience: 'alias-audience' };
  const registry = { ...directory, catalog: alias, sso: [separate, catalog, app] };
  it('reloads the catalog client configuration on subsequent publications', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-sso-'));
    try {
      const receiver = 'https://receiver.test.workers.dev';
      const later = 'https://later.test.workers.dev';
      const register = (...sites: string[]) =>
        fs.writeFileSync(
          path.join(home, 'passkeys.json'),
          JSON.stringify({ ...registry, rpID: 'test.workers.dev', origins: [...registry.origins, ...sites] }),
        );
      register(receiver);
      const clients = path.join(home, 'catalog-clients.json');
      const vars = (site = receiver, config = proxy) => JSON.parse(accountWorker(site, '', config, accountDirectory(home)).config).vars;
      expect(vars()).toBeUndefined();
      fs.writeFileSync(clients, JSON.stringify([receiver]));
      expect(vars()).toEqual({ CLOUDFACT_SSO_SOURCES: [separate, catalog].join(',') });
      fs.writeFileSync(clients, JSON.stringify('registered'));
      expect(vars(catalog, gate).CLOUDFACT_SSO_CLIENTS).toBe(receiver);
      expect(vars(later, gate)).toBeUndefined();
      register(receiver, later, receiver);
      expect(vars(catalog, gate).CLOUDFACT_SSO_CLIENTS).toBe([receiver, later].join(','));
      expect(vars(later, gate)).toEqual(vars());
      expect(vars(app)).toEqual({ CLOUDFACT_SSO_PEERS: [separate, catalog].join(',') });
      register(later);
      expect(vars(catalog, gate).CLOUDFACT_SSO_CLIENTS).toBe(later);
      expect(vars()).toBeUndefined();
      for (const bad of ['https://other.eviltest.workers.dev', 'https://*.test.workers.dev', 'http://other.test.workers.dev']) {
        register(receiver, bad);
        expect(() => vars(catalog, gate)).toThrow();
      }
      register(receiver);
      fs.writeFileSync(clients, '[]');
      expect(vars()).toBeUndefined();
      fs.writeFileSync(clients, '{}');
      expect(() => vars()).toThrow();
    } finally {
      fs.rmSync(home, { recursive: true, force: true });
    }
  });
  it('lets the private catalog sign in a named client without giving the client authority over any other site', () => {
    const receiver = 'https://receiver.test.workers.dev';
    const other = 'https://unrelated.test.workers.dev';
    const entries = { ...registry, origins: [...registry.origins, receiver, other], catalog: { ...alias, clients: [receiver] } };
    const settings = (origin: string, config = proxy) => JSON.parse(accountWorker(origin, '', config, entries).config).vars;
    expect(settings(catalog, gate)).toMatchObject({ CLOUDFACT_SSO_CLIENTS: receiver, CLOUDFACT_SSO_PEERS: registry.sso.join(',') });
    expect(settings(receiver)).toEqual({ CLOUDFACT_SSO_SOURCES: [separate, catalog].join(',') });
    expect(settings(app)).toEqual({ CLOUDFACT_SSO_PEERS: [separate, catalog].join(',') });
    expect(settings(other)).toBeUndefined();
    expect(() => settings(receiver, proxyWranglerConfig('receiver', '2026-10-01', false))).toThrow();
    for (const bad of [catalog, separate, app, 'https://unknown.test.workers.dev', 'https://*.test.workers.dev']) {
      expect(() => accountWorker(catalog, '', gate, { ...entries, catalog: { ...alias, clients: [bad] } })).toThrow();
    }
  });
  it('keeps the mail service and emits the same protected address on future catalog builds', () => {
    const site = accountWorker(catalog, WORKER_SOURCE, gate, registry);
    const client = accountWorker(app, PROXY_WORKER_SOURCE, proxy, registry);
    expect(site.source).toContain('export class CloudfactCatalog');
    expect(site.source).toContain('export class CloudfactMailer');
    expect(JSON.parse(site.config).vars).toMatchObject({
      CLOUDFACT_CATALOG_ADDRESS: separate,
      CLOUDFACT_CATALOG_AUD: alias.audience,
      CLOUDFACT_CATALOG_REDIRECT: '1',
      CLOUDFACT_SSO_PEERS: registry.sso.join(','),
    });
    expect(JSON.parse(client.config).vars).toEqual({ CLOUDFACT_SSO_PEERS: [separate, catalog].join(',') });
    expect(client.source).not.toContain('export class CloudfactCatalog');
  });
  it('rejects aliases without an isolated audience, passkey binding or explicit trust', () => {
    for (const update of [{ audience: '' }, { address: catalog }, { address: 'https://unknown.test.workers.dev' }])
      expect(() => accountWorker(catalog, WORKER_SOURCE, gate, { ...registry, catalog: { ...alias, ...update } })).toThrow();
    expect(() => accountWorker(catalog, WORKER_SOURCE, gate, { ...registry, sso: [catalog, app] })).toThrow();
    expect(() => accountWorker(catalog, WORKER_SOURCE, wranglerConfig('catalog', '2026-10-01', false), registry)).toThrow();
  });
});
