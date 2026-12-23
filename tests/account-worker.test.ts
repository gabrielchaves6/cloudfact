import { describe, it, expect } from 'vitest';
import { accountWorker } from '../src/backends/workers/account.js';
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
