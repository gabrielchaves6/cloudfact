import type { AccessApp } from './services/access.js';

export type Backend = 'tunnel' | 'workers';
export type BackendChoice = Backend | 'auto' | 'pages';
/** dir/file = static site; proxy = app behind a reverse proxy (`expose`). */
export type DeployMode = 'dir' | 'file' | 'proxy';
/**
 * Who can open a deploy: anyone, whoever holds the key link, the emails allowed by Cloudflare Access, or
 * — for something published outside cloudfact — whoever knows the app's own username and password.
 */
export type Visibility = 'public' | 'private' | 'access' | 'app-login';
/** Static files uploaded/served, or an app with its own server behind the proxy. */
export type DeployKind = 'static' | 'app';
/** Where a deploy is actually served from: Cloudflare's edge, this machine (through a tunnel), or another
 *  machine reached over SSH from this one. */
export type DeployOrigin = 'cloudflare' | 'vm' | 'ssh';
export type DeployStatus = 'starting' | 'running' | 'reconnecting' | 'stopped' | 'dead' | 'error' | 'deploying' | 'deployed';

export interface DeployState {
  name: string;
  backend: Backend;
  mode: DeployMode;
  root: string | null;
  file: string | null;
  status: DeployStatus;
  startedAt: string;
  url?: string | null;
  privateUrl?: string | null;
  /** Private-mode key. Never returned raw; use summarize(). */
  key?: string | null;
  /** ISO date after which the private key stops working (null = never). */
  keyExpiresAt?: string | null;
  /** Lifetime retained across catalog renewals, independent of the original upload date. */
  linkLifetimeMs?: number;
  /** Turned off: the link stays reserved but answers nothing until the deploy is turned back on. */
  off?: boolean;
  /** Secret for the tunnel host's on/off switch. Never part of a link; never returned (see summarize()). */
  controlKey?: string | null;
  /** Key that signs the site's own sign-in cookie behind Access. Never returned (see summarize()). */
  sessionSecret?: string | null;
  /** The shared store at /.cloudfact/store is on (deploy --store). */
  store?: boolean;
  error?: string | null;
  // tunnel
  hostPid?: number | null;
  tunnelPid?: number | null;
  port?: number | null;
  local?: string | null;
  restarts?: number;
  urlAt?: string;
  /** Public hostname of the tunnel that serves this deploy when a Worker fronts it. */
  tunnelUrl?: string | null;
  stoppedAt?: string;
  // proxy (expose)
  targetPort?: number | null;
  ssh?: SshTarget | null;
  /** Local port of the SSH forward (proxy → forward → remote app). */
  forwardPort?: number | null;
  sshPid?: number | null;
  // workers
  files?: number;
  /** Total size of the files published, in bytes. */
  bytes?: number;
  /** Project this deploy belongs to in the account catalog. */
  project?: string | null;
  /** How to get into the app behind the link (its own login, not cloudfact's). Never leaves this machine
   *  except into a catalog page that is itself behind sign-in. */
  creds?: { user?: string | null; password?: string | null; note?: string | null } | null;
  /** Cloudflare Access app in front of this deploy (identity sign-in). */
  access?: AccessApp | null;
  versionId?: string | null;
  deployedAt?: string;
  /** Catalog page only: its Worker holds the secrets that let the page turn deploys off and on. */
  control?: boolean;
  /** Internal service tunnel, never listed as a user deploy. */
  internal?: boolean;
}

/** State without the private key (privateUrl already carries it), the switch's key and the sign-in key. */
export type DeploySummary = Omit<DeployState, 'key' | 'controlKey' | 'sessionSecret'>;

export interface SshTarget {
  /** user@host or host */
  destination: string;
  port?: number;
  identity?: string;
  /** Require the host key to be in known_hosts already (StrictHostKeyChecking=yes). */
  strictHostKey?: boolean;
}

export interface ExposeOptions {
  port: number;
  name?: string;
  /** Apps are private by default; set public=true to publish without the key gate. */
  public?: boolean;
  /** Key lifetime, e.g. "30m", "24h", "7d". Default: no expiry. */
  expires?: string;
  ssh?: SshTarget | null;
  /** Project to file this deploy under in the account catalog. */
  project?: string;
  /** Emails allowed in through Cloudflare Access. Adds a fixed workers.dev URL in front of the tunnel. */
  access?: string[];
  restart?: boolean;
  timeoutMs?: number;
}

export interface DeployOptions {
  path?: string;
  name?: string;
  /** Deploys are private by default; set public=true to publish without the key gate. */
  public?: boolean;
  /** @deprecated private is the default; kept for compatibility (true forces private). */
  private?: boolean;
  /** Key lifetime for private deploys, e.g. "30m", "24h", "7d". Default: no expiry. */
  expires?: string;
  /** Emails allowed to sign in through Cloudflare Access (workers backend). Replaces the key gate. */
  access?: string[];
  /** Project to file this deploy under in the account catalog. */
  project?: string;
  /**
   * Shared JSON store behind the gate at /.cloudfact/store (private workers deploys). Kept across redeploys
   * once on; pass false to turn it off.
   */
  store?: boolean;
  backend?: BackendChoice;
  restart?: boolean;
  timeoutMs?: number;
}

export interface DeployResult extends DeploySummary {
  reused: boolean;
}

/** One deploy as seen from the Cloudflare account (plus what this machine knows about it). */
export interface CatalogEntry {
  name: string;
  project: string | null;
  url: string | null;
  /** True when the deploy exists in the Cloudflare account (workers). Quick tunnels are local-only. */
  inAccount: boolean;
  /** True when this machine still has the deploy's local record. */
  local: boolean;
  access: { emails: string[]; appId: string } | null;
  visibility: Visibility;
  kind: DeployKind;
  hasAssets: boolean;
  /** Size of the published files in bytes; null for an app (nothing is uploaded) or when unknown. */
  bytes?: number | null;
  /** Where the deploy is served from. */
  origin?: DeployOrigin;
  createdAt: string | null;
  modifiedAt: string | null;
  backend: Backend;
  status: DeployStatus;
  /** Turned off: the link answers nothing until the deploy is turned back on. */
  off: boolean;
  /** The catalog page can turn this deploy off and on (a catalog behind sign-in only). */
  switchable?: boolean;
  removable?: boolean;
  /** Link that opens the page already unlocked (carries the private key). Only for a gated catalog. */
  openUrl?: string | null;
  /** The app's own login, shown on a catalog page that is behind sign-in. */
  creds?: { user?: string | null; password?: string | null; note?: string | null } | null;
  /**
   * Live on this machine but with no local record: published by an older cloudfact whose state is gone,
   * from another folder or home, or by another tool entirely. The page works; cloudfact cannot manage it.
   */
  untracked?: boolean;
}

export interface CatalogResult {
  accountId: string;
  accountName: string | null;
  subdomain: string | null;
  projects: { project: string | null; deploys: CatalogEntry[] }[];
}

export interface Credentials {
  source: 'token' | 'wrangler';
  token: string | null;
  accountId: string | null;
}

/**
 * What the catalog page's Worker may switch off and on: Workers in the account, by name, and tunnels
 * served from this machine, through their host with the host's control key.
 */
export interface ControlTargets {
  workers: string[];
  tunnels: Record<string, { url: string; key: string }>;
  manager?: { url: string; key: string; cookieKey: string; names: string[] };
}

export interface PowerResult {
  name: string;
  /** false = off: the link answers nothing, and nothing was deleted. */
  on: boolean;
  note?: string;
}

/** `cloudfact on` / `cloudfact off` without a name: every deploy on this machine at once. */
export interface MachinePowerResult {
  on: boolean;
  /** What was turned off, or brought back, with the link it answers on now. */
  switched: { name: string; backend: Backend; url?: string | null; note?: string }[];
  failed: { name: string; error: string }[];
}
