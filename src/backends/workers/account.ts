import fs from 'node:fs';
import path from 'node:path';
import { HOME } from '../../config.js';
import type { AccessApp } from '../../services/access.js';
import { MAIL_RPC } from './mail-js.js';

interface Directory {
  origins: string[];
  sso?: string[];
  mail?: { origin: string; clients: string[]; from?: string };
}

/** All cross-application links are opt-in. Only the mail host gets an RPC entry point. */
export function accountWorker(origin: string, source: string, config: string, directory?: Directory) {
  if (!directory?.origins?.includes(origin)) return { source, config };
  const settings = JSON.parse(config);
  const members = new Set(directory.origins);
  const valid = (site: string) =>
    members.has(site) && /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(site) && new URL(site).origin === site;
  const peers = new Set(directory.sso ?? []);
  if (!Array.from(peers).every(valid)) throw Error('SSO requires registered HTTPS origins');
  const vars: Record<string, string> = { ...settings.vars };
  if (peers.delete(origin) && peers.size) vars.CLOUDFACT_SSO_PEERS = [...peers].join(',');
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

export function writeAccountWorker(dir: string, app: AccessApp, source: string, config: string) {
  const file = path.join(HOME, 'passkeys.json');
  const registry = app.passkeys && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : undefined;
  const worker = accountWorker('https://' + app.domain, source, config, registry);
  fs.writeFileSync(path.join(dir, 'index.js'), worker.source);
  fs.writeFileSync(path.join(dir, 'wrangler.jsonc'), worker.config);
}
