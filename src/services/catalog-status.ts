import { createConnection } from 'node:net';
import { newKey } from '../backends/tunnel/index.js';
import { bearer } from './catalog.js';
import { alive, listDeploys, patchState, readState } from './state.js';
import type { DeployState } from '../types.js';

export type LinkStatus = {
  state: 'on' | 'stopped' | 'unavailable' | 'unknown';
  expiresAt?: string;
  href?: string;
};

function listening(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = createConnection({ host: '127.0.0.1', port });
    const done = (ok: boolean) => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(1200);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

function expiringWorker(s: DeployState) {
  return (
    s.backend === 'workers' &&
    s.status === 'deployed' &&
    !s.access &&
    !s.control &&
    !s.internal &&
    !!s.key &&
    !!s.keyExpiresAt &&
    Number.isFinite(Date.parse(s.keyExpiresAt)) &&
    !!s.url &&
    /^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(s.url) &&
    new URL(s.url).hostname.split('.')[0] === s.name
  );
}

// Never send tunnel control keys, sign-in credentials or permanent private links in a status response.
export async function linkStatus(s: DeployState, probe = listening, now = Date.now()): Promise<LinkStatus> {
  if (s.status === 'stopped') return { state: 'stopped' };
  if (s.status === 'dead' || s.status === 'error') return { state: 'unavailable' };
  if (s.backend === 'tunnel') {
    // External supervisors may have no local PID or port for Cloudfact to check.
    if (s.status !== 'running') return { state: 'unknown' };
    if ((s.tunnelPid && !alive(s.tunnelPid)) || (s.ssh && !alive(s.sshPid))) return { state: 'unavailable' };
    const upstream = s.ssh ? s.forwardPort : s.targetPort;
    if (!s.port || (s.mode === 'proxy' && !upstream)) return { state: 'unknown' };
    if (!(await probe(s.port)) || (upstream && !(await probe(upstream)))) return { state: 'unavailable' };
    return { state: 'on' };
  }
  if (!expiringWorker(s)) return { state: s.status === 'deployed' ? 'on' : 'unknown' };
  const expiresAt = s.keyExpiresAt!;
  return { state: 'on', expiresAt, ...(Date.parse(expiresAt) > now ? { href: s.url + '/#key=' + s.key } : {}) };
}

export async function catalogStatus() {
  const rows = listDeploys().filter((s) => !s.internal && !s.control);
  return Object.fromEntries(await Promise.all(rows.map(async (s) => [s.name, await linkStatus(s)] as const)));
}

type Binding = { type: string; name: string; text?: string };
type Settings = { tags?: string[]; bindings: Binding[] };

export function renewalDuration(s: DeployState) {
  if (s.linkLifetimeMs && s.linkLifetimeMs > 0) return s.linkLifetimeMs;
  const elapsed = Date.parse(s.keyExpiresAt!) - Date.parse(s.deployedAt || s.startedAt);
  // Older records only have the completion time. Recover the original interval to the nearest minute.
  if (!Number.isFinite(elapsed) || elapsed <= 0) throw Error('Unknown link lifetime');
  return elapsed > 60000 ? Math.round(elapsed / 60000) * 60000 : elapsed;
}

export async function renewLink(name: string, expected: string, client = bearer(), send = fetch) {
  const s = readState(name);
  if (
    !s ||
    s.name !== name ||
    !expiringWorker(s) ||
    s.keyExpiresAt !== expected ||
    !(Date.parse(expected) <= Date.now()) ||
    !client?.accountId ||
    !/^[a-z0-9][a-z0-9-]{0,63}$/.test(name)
  )
    throw Error('Not an expired private Worker');
  const root = 'https://api.cloudflare.com/client/v4/accounts/' + client.accountId + '/workers/scripts/' + name;
  const call = async <T>(path: string, body?: FormData): Promise<T> => {
    const res = await send(root + path, {
      method: body ? 'PATCH' : 'GET',
      body,
      headers: { authorization: 'Bearer ' + client.token },
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw Error('Worker settings unavailable (' + res.status + ')');
    const result = (await res.json()) as { success: boolean; result: T };
    if (!result.success) throw Error('Worker settings update failed');
    return result.result;
  };
  const [settings, domain] = await Promise.all([call<Settings>('/settings'), call<{ enabled: boolean }>('/subdomain')]);
  const tags = settings.tags || [];
  const bindings = new Map(settings.bindings.map((b) => [b.name, b]));
  if (
    !domain.enabled ||
    !tags.includes('cloudfact') ||
    !tags.includes('cloudfact:vis:private') ||
    tags.includes('cloudfact:off') ||
    tags.includes('cloudfact:catalog') ||
    bindings.has('CLOUDFACT_ACCESS') ||
    bindings.has('CLOUDFACT_CONTROL') ||
    bindings.get('CLOUDFACT_KEY')?.type !== 'secret_text' ||
    bindings.get('CLOUDFACT_KEY_EXPIRES')?.text !== expected ||
    readState(name)?.keyExpiresAt !== expected
  )
    throw Error('Private link settings changed');
  const key = newKey();
  const linkLifetimeMs = renewalDuration(s);
  const keyExpiresAt = new Date(Date.now() + linkLifetimeMs).toISOString();
  const body = new FormData();
  body.set(
    'settings',
    JSON.stringify({
      bindings: settings.bindings.map((b) => {
        if (b.name === 'CLOUDFACT_KEY') return { name: b.name, type: 'secret_text', text: key };
        if (b.name === 'CLOUDFACT_KEY_EXPIRES') return { name: b.name, type: 'plain_text', text: keyExpiresAt };
        return { name: b.name, type: 'inherit' };
      }),
    }),
  );
  // Replace key and expiry together. A failed update can never revive the old URL.
  await call('/settings', body);
  const current = patchState(name, { key, keyExpiresAt, linkLifetimeMs, privateUrl: s.url + '/#key=' + key });
  return linkStatus(current);
}
