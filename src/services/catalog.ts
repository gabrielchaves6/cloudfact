/**
 * Account-wide catalog: every cloudfact deploy that lives in the Cloudflare account, not just the ones
 * this machine remembers. Cloudflare Workers carry script tags, so cloudfact marks what it creates with
 * `cloudfact` plus `cloudfact:project:<project>`; listing the account's scripts is then enough to rebuild
 * the whole picture from any machine, even after a reinstall.
 *
 * Quick tunnels have no account-side resource: they exist only while the machine that started them runs,
 * so they can only ever come from local state (`local: true`, `inAccount: false`).
 */
import path from 'node:path';
import { catalogAddress, readConfig, writeConfig, type Config } from '../config.js';
import { credentials, oauthToken } from './wrangler.js';
import { deployDir, listDeploys, pathBytes } from './state.js';
import { discoverTunnels, tunnelName } from './local-tunnels.js';
import { LOGIN_PATH } from './access.js';
import type { CatalogEntry, CatalogResult, DeployKind, DeployOrigin, DeployState, Visibility } from '../types.js';

const API = 'https://api.cloudflare.com/client/v4';
export const TAG = 'cloudfact';
export const PROJECT_TAG = 'cloudfact:project:';
const VIS_TAG = 'cloudfact:vis:';
/** The published catalog page marks itself, so any machine can find and refresh it. */
export const CATALOG_TAG = 'cloudfact:catalog';
const KIND_TAG = 'cloudfact:kind:';
/** Size of the published files, so any machine can show it without the files at hand. */
const SIZE_TAG = 'cloudfact:size:';
/** A Worker turned off: its workers.dev address is disabled, and the tag lets one listing tell. */
export const OFF_TAG = 'cloudfact:off';

export function projectTag(project: string): string {
  return PROJECT_TAG + slugProject(project);
}

/** Project names travel inside a tag, so keep them short and unambiguous. Accents fold to ASCII. */
export function slugProject(input: string): string {
  return (
    input
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'default'
  );
}

/**
 * Everything the catalog shows comes back in the scripts listing, so it travels in the tags: what the
 * deploy is (static files vs an app served through a proxy) and who can open it (open to anyone, a
 * key-gated link, or Cloudflare Access sign-in).
 */
export function tagsFor(
  opts: {
    project?: string | null;
    visibility?: Visibility | null;
    kind?: DeployKind | null;
    catalog?: boolean;
    off?: boolean;
    bytes?: number | null;
  } = {},
): string[] {
  const tags = [TAG];
  if (opts.project) tags.push(projectTag(opts.project));
  if (opts.visibility) tags.push(VIS_TAG + opts.visibility);
  if (opts.kind) tags.push(KIND_TAG + opts.kind);
  if (opts.catalog) tags.push(CATALOG_TAG);
  if (opts.off) tags.push(OFF_TAG);
  if (typeof opts.bytes === 'number' && Number.isFinite(opts.bytes) && opts.bytes >= 0) tags.push(SIZE_TAG + Math.round(opts.bytes));
  return tags;
}

const tagValue = (tags: string[] | undefined, prefix: string): string | null =>
  (tags ?? []).find((t) => t.startsWith(prefix))?.slice(prefix.length) || null;

export function projectFromTags(tags: string[] | undefined): string | null {
  const t = (tags ?? []).find((x) => x.startsWith(PROJECT_TAG));
  return t ? t.slice(PROJECT_TAG.length) || null : null;
}

/**
 * Bearer token for the REST API. The API token is preferred; the browser login (wrangler OAuth) also
 * yields a usable token, with narrower scopes — enough to list and tag scripts.
 */
export function bearer(cfg: Config = readConfig()): { token: string; accountId: string | null } | null {
  const creds = credentials(cfg);
  if (creds?.token) return { token: creds.token, accountId: creds.accountId };
  const oauth = oauthToken();
  if (oauth) return { token: oauth, accountId: creds?.accountId ?? cfg.cloudflareAccountId ?? null };
  return null;
}

interface ScriptRow {
  id: string;
  tags?: string[];
  created_on?: string;
  modified_on?: string;
  has_assets?: boolean;
}

interface Envelope<T> {
  success: boolean;
  result: T;
  errors?: { code: number; message: string }[];
}

async function api<T>(token: string, method: string, path: string, body?: unknown, fetchImpl: typeof fetch = fetch): Promise<T> {
  const res = await fetchImpl(API + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let env: Envelope<T> | undefined;
  try {
    env = (await res.json()) as Envelope<T>;
  } catch {
    /* no body */
  }
  if (!res.ok || env?.success === false) {
    const msg = env?.errors?.map((e) => `${e.code}: ${e.message}`).join('; ') || `HTTP ${res.status}`;
    throw new Error(`Cloudflare API ${method} ${path} failed — ${msg}`);
  }
  return env!.result;
}

/** Marks a worker as cloudfact's, with its project, visibility and kind. Idempotent; a deploy resets tags. */
export async function tagWorker(
  name: string,
  opts: {
    project?: string | null;
    visibility?: Visibility | null;
    kind?: DeployKind | null;
    catalog?: boolean;
    bytes?: number | null;
  } = {},
  fetchImpl?: typeof fetch,
): Promise<void> {
  const b = bearer();
  if (!b?.accountId) return; // best effort: tagging must never fail a deploy
  await api(b.token, 'PUT', `/accounts/${b.accountId}/workers/scripts/${encodeURIComponent(name)}/tags`, tagsFor(opts), fetchImpl);
}

/** What a local record says, for tunnels and as a fallback when an old deploy has no tags yet. */
export function visibilityOf(s: DeployState): Visibility {
  if (s.access) return 'access';
  return s.key ? 'private' : 'public';
}
export function kindOf(s: DeployState): DeployKind {
  return s.mode === 'proxy' ? 'app' : 'static';
}

/**
 * Size of what a deploy publishes, from this machine's files: the staged copy a Worker was deployed from,
 * or the folder/file a tunnel serves. Apps behind a proxy upload nothing, so they have no size.
 */
export function localBytes(s: DeployState): number | null {
  if (s.mode === 'proxy') return null;
  if (typeof s.bytes === 'number') return s.bytes;
  if (s.backend === 'workers') return pathBytes(path.join(deployDir(s.name), 'site'));
  return pathBytes(s.mode === 'file' ? s.file : s.root);
}

/** Where a locally recorded deploy is served from. */
export function originOf(s: DeployState): DeployOrigin {
  if (s.backend !== 'tunnel') return 'cloudflare';
  return s.ssh ? 'ssh' : 'vm';
}

const sizeFromTags = (tags: string[] | undefined): number | null => {
  const n = Number(tagValue(tags, SIZE_TAG));
  return tagValue(tags, SIZE_TAG) !== null && Number.isFinite(n) && n >= 0 ? n : null;
};

interface AccessAppRow {
  id: string;
  name?: string;
  domain?: string;
  aud?: string;
}

/**
 * The account's cloudfact deploys, grouped by project, merged with what this machine knows.
 * Three API calls: scripts, the workers.dev subdomain and (best effort) the Access applications.
 */
export async function catalog(opts: { project?: string; fetchImpl?: typeof fetch; scanLocal?: boolean } = {}): Promise<CatalogResult> {
  const cfg = readConfig();
  const b = bearer(cfg);
  if (!b) throw new Error('not signed in to Cloudflare: run `cloudfact login --device` or `cloudfact login --token <token>`');
  if (!b.accountId) throw new Error('Cloudflare account id unknown; run `cloudfact login` again (it discovers the account)');
  const f = opts.fetchImpl;
  const scripts = await api<ScriptRow[]>(b.token, 'GET', `/accounts/${b.accountId}/workers/scripts`, undefined, f);
  let subdomain: string | null = null;
  try {
    subdomain =
      (await api<{ subdomain?: string }>(b.token, 'GET', `/accounts/${b.accountId}/workers/subdomain`, undefined, f)).subdomain ?? null;
  } catch {
    /* no subdomain yet */
  }
  let apps: AccessAppRow[] = [];
  try {
    apps = await api<AccessAppRow[]>(b.token, 'GET', `/accounts/${b.accountId}/access/apps?per_page=100`, undefined, f);
  } catch {
    /* the token may not carry Access scopes: the catalog still works without sign-in details */
  }

  const local = new Map(listDeploys().map((s) => [s.name, s]));
  // a deploy can be tunnel-backed here and still own a Worker in the account (an Access proxy in front
  // of the tunnel), so membership is decided by the account's script names, not by the tag alone
  const accountNames = new Set(scripts.map((s) => s.id));
  const offInAccount = new Set(scripts.filter((s) => (s.tags ?? []).includes(OFF_TAG)).map((s) => s.id));
  const entries: CatalogEntry[] = [];
  for (const s of scripts) {
    if (!(s.tags ?? []).includes(TAG)) continue;
    const url = subdomain ? `https://${s.id}.${subdomain}.workers.dev` : null;
    const state = local.get(s.id);
    // a cloudfact's Access app guards its sign-in path (host/.cloudfact/login); older ones, the whole host
    const host = url ? new URL(url).host : null;
    const app = host ? (apps.find((a) => a.domain === host + LOGIN_PATH) ?? apps.find((a) => a.domain === host)) : undefined;
    const visibility = (tagValue(s.tags, VIS_TAG) as Visibility | null) ?? (state ? visibilityOf(state) : app ? 'access' : 'public');
    const kind = (tagValue(s.tags, KIND_TAG) as DeployKind | null) ?? (state ? kindOf(state) : s.has_assets ? 'static' : 'app');
    entries.push({
      name: s.id,
      project: projectFromTags(s.tags) ?? state?.project ?? null,
      url: url && visibility === 'access' && s.tags?.includes(CATALOG_TAG) ? catalogAddress(url) : url,
      inAccount: true,
      local: Boolean(state),
      access: app ? { emails: state?.access?.emails ?? [], appId: app.id } : null,
      visibility,
      kind,
      hasAssets: Boolean(s.has_assets),
      bytes: kind === 'app' ? null : (sizeFromTags(s.tags) ?? (state ? localBytes(state) : null)),
      // without a local record, a Worker with no files of its own is the sign-in front of a tunnel elsewhere
      origin: state ? originOf(state) : kind === 'app' && !s.has_assets ? 'vm' : 'cloudflare',
      createdAt: s.created_on ?? null,
      modifiedAt: s.modified_on ?? null,
      backend: state?.backend ?? 'workers',
      status: state?.status ?? 'deployed',
      off: offInAccount.has(s.id),
    });
  }
  // tunnels live only on this machine; show them so the catalog is the whole picture, flagged as such
  for (const s of local.values()) {
    if (entries.some((e) => e.name === s.name)) continue;
    if (s.backend !== 'tunnel') continue;
    entries.push({
      name: s.name,
      project: s.project ?? null,
      url: s.url ?? null,
      inAccount: accountNames.has(s.name),
      local: true,
      access: s.access ? { emails: s.access.emails, appId: s.access.appId } : null,
      visibility: visibilityOf(s),
      kind: kindOf(s),
      hasAssets: s.mode !== 'proxy',
      bytes: localBytes(s),
      origin: originOf(s),
      createdAt: s.startedAt ?? null,
      modifiedAt: s.urlAt ?? s.startedAt ?? null,
      backend: 'tunnel',
      status: s.status,
      // behind an Access proxy the public address is the Worker's, and that is what gets switched off
      off: Boolean(s.off) || offInAccount.has(s.name),
    });
  }

  // pages served from this machine through a quick tunnel that cloudfact never recorded (published
  // before cloudfact, or by another tool) would otherwise be invisible: the account cannot see them
  if (opts.scanLocal !== false) {
    // a tunnel can also be the private origin behind an Access proxy: that one belongs to its deploy
    const known = new Set<string>();
    for (const s of listDeploys({ includeInternal: true })) if (s.internal && s.url) known.add(s.url);
    for (const e of entries) if (e.url) known.add(e.url);
    for (const s of local.values()) {
      if (s.url) known.add(s.url);
      if (s.tunnelUrl) known.add(s.tunnelUrl);
    }
    for (const t of await discoverTunnels()) {
      if ([...known].some((u) => u.startsWith(t.url))) continue;
      entries.push({
        name: tunnelName(t),
        project: null,
        url: t.url,
        inAccount: false,
        local: true,
        access: null,
        visibility: t.gated ? 'private' : t.challenges ? 'app-login' : 'public',
        kind: 'app',
        hasAssets: false,
        bytes: null,
        origin: 'vm',
        createdAt: null,
        modifiedAt: null,
        backend: 'tunnel',
        status: 'running',
        off: false,
        untracked: true,
      });
    }
  }

  const wanted = opts.project ? slugProject(opts.project) : null;
  const kept = wanted ? entries.filter((e) => (e.project ?? '') === wanted) : entries;
  kept.sort((a, b2) => (b2.modifiedAt ?? '').localeCompare(a.modifiedAt ?? '') || a.name.localeCompare(b2.name));
  const names = [...new Set(kept.map((e) => e.project ?? ''))].sort();
  return {
    accountId: b.accountId,
    accountName: cfg.cloudflareAccountName ?? null,
    subdomain,
    projects: names.map((p) => ({ project: p || null, deploys: kept.filter((e) => (e.project ?? '') === p) })),
  };
}

/**
 * Name of the catalog page already published in this account, or null. Read from local config first
 * (no network) and confirmed against the account, so it also works from a machine that never published it.
 */
export async function publishedCatalogName(fetchImpl?: typeof fetch): Promise<string | null> {
  const cfg = readConfig();
  if (cfg.catalogDeploy) return cfg.catalogDeploy;
  const b = bearer(cfg);
  if (!b?.accountId) return null;
  try {
    const scripts = await api<ScriptRow[]>(b.token, 'GET', `/accounts/${b.accountId}/workers/scripts`, undefined, fetchImpl);
    const found = scripts.find((s) => (s.tags ?? []).includes(CATALOG_TAG))?.id ?? null;
    if (found) writeConfig({ ...readConfig(), catalogDeploy: found });
    return found;
  } catch {
    return null;
  }
}

/** Email of whoever is signed in, used to put Access in front of the catalog page without asking. */
export async function accountEmail(fetchImpl?: typeof fetch): Promise<string | null> {
  const b = bearer();
  if (!b) return null;
  try {
    return (await api<{ email?: string }>(b.token, 'GET', '/user', undefined, fetchImpl)).email ?? null;
  } catch {
    return null;
  }
}

/** Files an existing deploy under a project (or clears it with null), without redeploying. */
export async function setProject(name: string, project: string | null, fetchImpl?: typeof fetch): Promise<CatalogEntry> {
  const b = bearer();
  if (!b?.accountId) throw new Error('not signed in to Cloudflare: run `cloudfact login --token <token>`');
  const current = (await catalog({ fetchImpl })).projects.flatMap((p) => p.deploys).find((d) => d.name === name);
  if (!current) throw new Error(`deploy "${name}" is not in the account catalog`);
  await api(
    b.token,
    'PUT',
    `/accounts/${b.accountId}/workers/scripts/${encodeURIComponent(name)}/tags`,
    tagsFor({ project, visibility: current.visibility, kind: current.kind, off: current.off, bytes: current.bytes }),
    fetchImpl,
  );
  const found = (await catalog({ fetchImpl })).projects.flatMap((p) => p.deploys).find((d) => d.name === name);
  if (!found) throw new Error(`deploy "${name}" is not in the account catalog`);
  return found;
}

/**
 * Turns a Worker's workers.dev address off, or back on. Nothing else changes (files, secrets, the Access
 * app), so turning it on serves the same page at the same address. Preview URLs stay off both ways: they
 * would otherwise keep serving the page while it is meant to be off.
 *
 * Only a cloudfact is switched: a Worker without the `cloudfact` tag is refused unless the caller knows it
 * as one of its own deploys (`known`: an older deploy, from before the tags).
 */
export async function switchWorker(name: string, on: boolean, opts: { known?: boolean; fetchImpl?: typeof fetch } = {}): Promise<void> {
  const b = bearer();
  if (!b) throw new Error('not signed in to Cloudflare: run `cloudfact login --device` or `cloudfact login --token <token>`');
  if (!b.accountId) throw new Error('Cloudflare account id unknown; run `cloudfact login` again (it discovers the account)');
  const script = `/accounts/${b.accountId}/workers/scripts/${encodeURIComponent(name)}`;
  const tags = (await api<string[] | null>(b.token, 'GET', `${script}/tags`, undefined, opts.fetchImpl)) ?? [];
  if (!tags.includes(TAG) && !opts.known) throw new Error(`"${name}" is a Worker in this account but not a cloudfact; leaving it alone`);
  // the address first: that is what takes the page down, or brings it back
  await api(b.token, 'POST', `${script}/subdomain`, { enabled: on, previews_enabled: false }, opts.fetchImpl);
  await api(b.token, 'PUT', `${script}/tags`, [...tags.filter((t) => t !== OFF_TAG), ...(on ? [] : [OFF_TAG])], opts.fetchImpl);
}
