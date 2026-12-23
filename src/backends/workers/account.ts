import fs from 'node:fs';
import path from 'node:path';
import { HOME } from '../../config.js';
import type { AccessApp } from '../../services/access.js';
import { MAIL_RPC } from './mail-js.js';
import { CATALOG_VERSION } from './profile-js.js';

interface Directory {
  origins: string[];
  rpID?: string;
  sso?: string[];
  catalog?: {
    source: string;
    address: string;
    audience: string;
    /** Receive-only apps. "registered" follows the private registry and excludes mutual SSO peers. */
    clients?: string[] | 'registered';
  };
  mail?: { origin: string; clients: string[]; from?: string };
}

// Only the alias Worker binds this entry point. If the catalog becomes public or loses
// its allowlist, sign-in bindings or separate Access audience, the alias stops serving.
const CATALOG_ENTRY = String.raw`
import { WorkerEntrypoint as CatalogBase } from 'cloudflare:workers';
export class CloudfactCatalog extends CatalogBase {
  async fetch(request) {
    const e = this.env;
    const url = new URL(request.url);
    if (url.origin !== e.CLOUDFACT_CATALOG_ADDRESS || e.CLOUDFACT_ACCESS !== '1' ||
        !e.CLOUDFACT_CATALOG_AUD || e.CLOUDFACT_CATALOG_AUD === e.CLOUDFACT_ACCESS_AUD ||
        !e.CLOUDFACT_SESSION_SECRET || !allowedEmails(e).length || !keyEnabled(e)) return reply(503,null);
    const env = { ...e, CLOUDFACT_ACCESS_AUD: e.CLOUDFACT_CATALOG_AUD };
    const response = await siteGate.fetch(request, env, this.ctx);
    if (request.method !== 'GET' || !['/', '/index.html'].includes(url.pathname)) return response;
    // Verify which catalog build the alias serves even when a probe lands on the sign-in screen.
    const page = new Response(response.body, response);
    page.headers.set('x-cloudfact-catalog-version', '${CATALOG_VERSION}');
    return page;
  }
}
`;

/** All cross-application links are opt-in. */
export function accountWorker(origin: string, source: string, config: string, directory?: Directory) {
  if (!directory?.origins?.includes(origin)) return { source, config };
  const settings = JSON.parse(config);
  const members = new Set(directory.origins);
  const valid = (site: string) =>
    members.has(site) && /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(site) && new URL(site).origin === site;
  const peers = new Set(directory.sso ?? []);
  if (!Array.from(peers).every(valid)) throw Error('SSO requires registered HTTPS origins');
  const vars: Record<string, string> = { ...settings.vars };
  const catalog = directory.catalog;
  const clients = new Set(catalog?.clients === 'registered' ? [] : catalog?.clients);
  if (catalog?.clients === 'registered') {
    for (const site of members) {
      if (!directory.rpID || !valid(site) || !new URL(site).hostname.endsWith('.' + directory.rpID))
        throw Error('Catalog sign-in requires exact HTTPS origins under the registered RP ID');
      if (!peers.has(site)) clients.add(site);
    }
  }
  const hasKeys = settings.durable_objects?.bindings?.some((item: { name: string }) => item.name === 'CLOUDFACT_KEYS');
  if (catalog && clients.size) {
    const providers = [catalog.address, catalog.source];
    if (
      !catalog.audience ||
      catalog.address === catalog.source ||
      !providers.every((site) => peers.has(site) && valid(site)) ||
      !Array.from(clients).every((site) => valid(site) && !peers.has(site))
    )
      throw Error('Catalog clients must be registered separately from trusted sign-in providers');
    if (clients.has(origin)) {
      if (!hasKeys) throw Error('Catalog sign-in requires the account registry binding');
      vars.CLOUDFACT_SSO_SOURCES = providers.join(',');
    }
    if (catalog.source === origin) vars.CLOUDFACT_SSO_CLIENTS = [...clients].join(',');
  }
  if (peers.delete(origin) && peers.size) vars.CLOUDFACT_SSO_PEERS = [...peers].join(',');
  if (catalog?.source === origin) {
    const { address, audience } = catalog;
    if (
      !settings.assets?.run_worker_first ||
      !valid(address) ||
      !peers.has(address) ||
      !directory.sso?.includes(origin) ||
      !audience ||
      address === origin ||
      !hasKeys
    )
      throw Error('Catalog address requires a private catalog, its Access audience and two registered SSO origins');
    // One catalog runs on two origins. ssoPeers removes the current host per request.
    vars.CLOUDFACT_SSO_PEERS = directory.sso.join(',');
    vars.CLOUDFACT_CATALOG_SOURCE = origin;
    vars.CLOUDFACT_CATALOG_ADDRESS = address;
    vars.CLOUDFACT_CATALOG_AUD = audience;
    vars.CLOUDFACT_CATALOG_REDIRECT = '1';
    source += CATALOG_ENTRY;
  }
  const mail = directory.mail;
  if (mail && (origin === mail.origin || mail.clients.includes(origin))) {
    if (!valid(mail.origin) || !mail.clients.every(valid) || mail.clients.includes(mail.origin))
      throw Error('Invalid Cloudfact mail group');
    if (origin === mail.origin) {
      if (!settings.assets) throw Error('Use a private static site or the catalog as the Cloudfact mail host');
      if (mail.from) vars.CLOUDFACT_MAIL_FROM = mail.from;
      vars.CLOUDFACT_MAIL_CLIENTS = mail.clients.join(',');
      source += MAIL_RPC;
    } else {
      settings.services = [
        { binding: 'CLOUDFACT_MAILER', service: new URL(mail.origin).hostname.split('.')[0], entrypoint: 'CloudfactMailer' },
      ];
    }
  }
  if (Object.keys(vars).length) settings.vars = vars;
  return { source, config: JSON.stringify(settings, null, 2) };
}

/** Load the local catalog policy on every publication, without rewriting the account directory. */
export function accountDirectory(home = HOME): Directory | undefined {
  const file = path.join(home, 'passkeys.json');
  if (!fs.existsSync(file)) return;
  const registry: Directory = JSON.parse(fs.readFileSync(file, 'utf8'));
  const clients = path.join(home, 'catalog-clients.json');
  if (fs.existsSync(clients)) {
    const entries: unknown = JSON.parse(fs.readFileSync(clients, 'utf8'));
    if (!registry.catalog || (entries !== 'registered' && (!Array.isArray(entries) || !entries.every((item) => typeof item === 'string'))))
      throw Error('Catalog clients require a configured catalog and either "registered" or an array of HTTPS origins');
    registry.catalog.clients = entries;
  }
  return registry;
}

export function writeAccountWorker(dir: string, app: AccessApp, source: string, config: string) {
  const registry = app.passkeys ? accountDirectory() : undefined;
  const worker = accountWorker('https://' + app.domain, source, config, registry);
  fs.writeFileSync(path.join(dir, 'index.js'), worker.source);
  fs.writeFileSync(path.join(dir, 'wrangler.jsonc'), worker.config);
}
