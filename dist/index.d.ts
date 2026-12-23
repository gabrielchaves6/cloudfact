import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { ZodRawShape, z } from 'zod';

declare const VERSION: string;

interface AccessApp {
    appId: string;
    aud: string;
    domain: string;
    emails: string[];
    teamDomain: string;
    /** This origin uses the private Cloudfact credential registry. */
    passkeys?: boolean;
}

type Backend = 'tunnel' | 'workers';
type BackendChoice = Backend | 'auto' | 'pages';
/** dir/file = static site; proxy = app behind a reverse proxy (`expose`). */
type DeployMode = 'dir' | 'file' | 'proxy';
/**
 * Who can open a deploy: anyone, whoever holds the key link, the emails allowed by Cloudflare Access, or
 * — for something published outside cloudfact — whoever knows the app's own username and password.
 */
type Visibility = 'public' | 'private' | 'access' | 'app-login';
/** Static files uploaded/served, or an app with its own server behind the proxy. */
type DeployKind = 'static' | 'app';
/** Where a deploy is actually served from: Cloudflare's edge, this machine (through a tunnel), or another
 *  machine reached over SSH from this one. */
type DeployOrigin = 'cloudflare' | 'vm' | 'ssh';
type DeployStatus = 'starting' | 'running' | 'reconnecting' | 'stopped' | 'dead' | 'error' | 'deploying' | 'deployed';
interface DeployState {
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
    hostPid?: number | null;
    tunnelPid?: number | null;
    port?: number | null;
    local?: string | null;
    restarts?: number;
    urlAt?: string;
    /** Public hostname of the tunnel that serves this deploy when a Worker fronts it. */
    tunnelUrl?: string | null;
    stoppedAt?: string;
    targetPort?: number | null;
    ssh?: SshTarget | null;
    /** Local port of the SSH forward (proxy → forward → remote app). */
    forwardPort?: number | null;
    sshPid?: number | null;
    files?: number;
    /** Total size of the files published, in bytes. */
    bytes?: number;
    /** Project this deploy belongs to in the account catalog. */
    project?: string | null;
    /** How to get into the app behind the link (its own login, not cloudfact's). Never leaves this machine
     *  except into a catalog page that is itself behind sign-in. */
    creds?: {
        user?: string | null;
        password?: string | null;
        note?: string | null;
    } | null;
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
type DeploySummary = Omit<DeployState, 'key' | 'controlKey' | 'sessionSecret'>;
interface SshTarget {
    /** user@host or host */
    destination: string;
    port?: number;
    identity?: string;
    /** Require the host key to be in known_hosts already (StrictHostKeyChecking=yes). */
    strictHostKey?: boolean;
}
interface ExposeOptions {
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
interface DeployOptions {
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
interface DeployResult extends DeploySummary {
    reused: boolean;
}
/** One deploy as seen from the Cloudflare account (plus what this machine knows about it). */
interface CatalogEntry {
    name: string;
    project: string | null;
    url: string | null;
    /** True when the deploy exists in the Cloudflare account (workers). Quick tunnels are local-only. */
    inAccount: boolean;
    /** True when this machine still has the deploy's local record. */
    local: boolean;
    access: {
        emails: string[];
        appId: string;
    } | null;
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
    creds?: {
        user?: string | null;
        password?: string | null;
        note?: string | null;
    } | null;
    /**
     * Live on this machine but with no local record: published by an older cloudfact whose state is gone,
     * from another folder or home, or by another tool entirely. The page works; cloudfact cannot manage it.
     */
    untracked?: boolean;
}
interface CatalogResult {
    accountId: string;
    accountName: string | null;
    subdomain: string | null;
    projects: {
        project: string | null;
        deploys: CatalogEntry[];
    }[];
}
interface Credentials {
    source: 'token' | 'wrangler';
    token: string | null;
    accountId: string | null;
}
/**
 * What the catalog page's Worker may switch off and on: Workers in the account, by name, and tunnels
 * served from this machine, through their host with the host's control key.
 */
interface ControlTargets {
    workers: string[];
    tunnels: Record<string, {
        url: string;
        key: string;
    }>;
    manager?: {
        url: string;
        key: string;
        cookieKey: string;
        names: string[];
    };
}
interface PowerResult {
    name: string;
    /** false = off: the link answers nothing, and nothing was deleted. */
    on: boolean;
    note?: string;
}
/** `cloudfact on` / `cloudfact off` without a name: every deploy on this machine at once. */
interface MachinePowerResult {
    on: boolean;
    /** What was turned off, or brought back, with the link it answers on now. */
    switched: {
        name: string;
        backend: Backend;
        url?: string | null;
        note?: string;
    }[];
    failed: {
        name: string;
        error: string;
    }[];
}

declare function listDeploys(opts?: {
    includeInternal?: boolean;
}): DeployState[];
declare function summarize(state: DeployState): DeploySummary;
declare function readLogs(name: string, lines?: number): Record<string, string>;

/**
 * The account's cloudfact deploys, grouped by project, merged with what this machine knows.
 * Three API calls: scripts, the workers.dev subdomain and (best effort) the Access applications.
 */
declare function catalog(opts?: {
    project?: string;
    fetchImpl?: typeof fetch;
    scanLocal?: boolean;
}): Promise<CatalogResult>;
/** Files an existing deploy under a project (or clears it with null), without redeploying. */
declare function setProject(name: string, project: string | null, fetchImpl?: typeof fetch): Promise<CatalogEntry>;

interface CodexSetup {
    codexHome: string;
    configPath: string;
    skillPath: string;
    files: number;
    registeredWith: 'codex-cli' | 'config.toml';
}
/** Registers the MCP server and installs the skill. Idempotent: run it again after an update. */
declare function setupCodex(): CodexSetup;

interface LoginResult {
    ok: true;
    source: 'token' | 'wrangler';
    accountId?: string | null;
    accountName?: string | null;
    config: string;
}
/** API-token sign-in: validates the token, discovers the account and stores both in the config file (0600). */
declare function loginWithToken(opts: {
    token?: string;
    accountId?: string;
    interactive?: boolean;
    onMessage?: (m: string) => void;
}): Promise<LoginResult>;
/**
 * Browser OAuth sign-in (`wrangler login --device`): emits the link + code through onPrompt and waits
 * for approval. Works on machines without a browser: approve from any device.
 */
declare function loginWithDevice(opts?: {
    onPrompt?: (text: string) => void;
    timeoutMs?: number;
}): Promise<LoginResult>;
declare function logout(): {
    ok: true;
    removed: boolean;
    note?: string;
};

/** Downloads the official cloudflared into ~/.cloudfact/bin (Linux/macOS) and returns its path. */
declare function installCloudflared(onProgress?: (msg: string) => void): Promise<string>;

declare function resolveBackend(choice: DeployOptions['backend']): Backend;
declare function deploy(opts?: DeployOptions): Promise<DeployResult>;
/** Publish an app that already listens on a port, here or on a machine reachable over SSH. Tunnel backend only. Private by default. */
declare function expose(opts: ExposeOptions): Promise<DeployResult>;
/**
 * Fills in what only this machine knows: the link that already carries the private key, and the app's own
 * login. A page open to anyone must never carry either; a page behind sign-in may, and that is the point
 * of it — one place that opens everything you host without asking for a second secret.
 */
declare function withLocalSecrets(c: CatalogResult, states: Map<string, DeployState>, gated: boolean): CatalogResult;
/**
 * Marks what the catalog page may turn off and on, and returns the list its Worker receives: the Workers
 * in the account (never the page itself), and the tunnels this machine serves through a host that has
 * the switch. A page found on this machine without a record of it is left alone.
 */
declare function withControl(c: CatalogResult, states: Map<string, DeployState>, self: string): ControlTargets;
/**
 * Records how to get into the app behind a deploy (its own login, not cloudfact's). Stored with the
 * deploy on this machine and surfaced only on a catalog page that is itself behind sign-in.
 */
declare function setCredentials(name: string, creds: {
    user?: string | null;
    password?: string | null;
    note?: string | null;
} | null): DeploySummary;
/**
 * One-off nudge: once someone has a handful of deploys and no catalog page yet, it is worth telling them
 * the page exists. Returns the line to print exactly once, then never again.
 */
declare function catalogHint(): string | null;
/**
 * Keeps a published catalog page current: it is a snapshot, so a new deploy would leave it stale.
 * Runs detached so the deploy that triggered it returns immediately, and does nothing when no catalog
 * page exists. `CLOUDFACT_NO_CATALOG_REFRESH` stops the refresh from refreshing itself.
 */
declare function refreshCatalogPage(justDeployed: string): Promise<boolean>;
/**
 * Publishes the catalog itself: a page with one row per cloudfact in the account, grouped by project,
 * showing whether each is public, key-gated or behind sign-in, and static or a server app.
 *
 * The page is an index of everything you host, so it asks for identity by default: without an explicit
 * list, Cloudflare Access is put in front of it for the email that owns the account. It falls back to a
 * private key link only when that email cannot be determined, and `public: true` still opts out.
 */
declare function publishCatalog(opts?: {
    name?: string;
    project?: string;
    access?: string[];
    public?: boolean;
    title?: string;
    manage?: boolean;
}): Promise<DeployResult>;
/**
 * Issues a new private key (and optional expiry) for a live tunnel deploy without restarting it: the old
 * link and every session cookie stop working immediately. On a public deploy this turns it private.
 */
declare function rotate(name: string, opts?: {
    expires?: string;
}): Promise<DeployResult>;
/**
 * Gives the sign-in pages of the deploys behind Access their own email: the Resend API key becomes each
 * Worker's RESEND_API_KEY secret, and the page then mails the code itself (from CloudFact
 * <onboarding@resend.dev>) and checks it in its own Durable Object, instead of going through Access. The
 * key comes from the caller (stdin, in the CLI) and is not stored on this machine; the secret outlives
 * redeploys. Without names, every deploy behind Access.
 */
declare function setMailKey(key: string, names?: string[]): {
    set: string[];
    failed: {
        name: string;
        error: string;
    }[];
};
declare function stop(name: string): Promise<{
    name: string;
    stopped: boolean;
    note?: string;
}>;
declare function stopAll(): Promise<{
    name: string;
    stopped: boolean;
}[]>;
/**
 * Turns a cloudfact off, or back on. Off only means that its link answers nothing: the files, the address,
 * the key and the sign-in all stay, so turning it on brings the very same link back. A Worker loses its
 * workers.dev address while off; a tunnel keeps its hostname and answers with a "this page is off" page.
 * Deploying it again also turns it back on.
 */
declare function power(name: string, on: boolean): Promise<PowerResult>;
/**
 * `cloudfact off` and `cloudfact on` without a name: put cloudfact away on this machine, or get it back
 * out. Off turns every live deploy here off and leaves nothing running: a Worker loses its address, as with
 * `power`, and a tunnel ends its processes. What it turned off is remembered in the config, and on brings
 * back exactly that: a Worker on the very same link; a tunnel started again from the same folder or port,
 * on a new link (a quick tunnel cannot keep its trycloudflare address once its process ends). What was
 * already off stays off. A deploy that cannot be switched is reported and the rest still go.
 */
declare function powerMachine(on: boolean): Promise<MachinePowerResult>;
declare function remove(name: string): Promise<{
    name: string;
    removed: true;
    remote?: string;
}>;
interface StatusResult extends DeploySummary {
    reachable?: boolean;
    httpStatus?: number;
    checkError?: string;
}
declare function status(name: string, opts?: {
    check?: boolean;
}): Promise<StatusResult>;
interface DoctorReport {
    version: string;
    node: string;
    home: string;
    cloudflared: {
        path: string;
        version: string | null;
    } | {
        missing: true;
        hint: string;
    };
    cloudflare: {
        loggedIn: true;
        source: 'token' | 'wrangler';
        accountId: string | null;
        accountName: string | null;
    } | {
        loggedIn: false;
        hint: string;
    };
    defaultBackend: Backend;
    /** ssh client available (needed for expose --ssh) */
    ssh: boolean;
    deploys: {
        name: string;
        backend: Backend;
        status: string;
        url: string | null;
    }[];
}
declare function doctor(): Promise<DoctorReport>;

/** Builds the cloudfact McpServer with every tool and the prompt. The caller picks the transport. */
declare function createServer(): McpServer;

interface ToolAnnotations {
    title: string;
    readOnlyHint: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
}
interface ToolDefinition<Schema extends ZodRawShape = ZodRawShape> {
    name: string;
    description: string;
    annotations: ToolAnnotations;
    schema: Schema;
    handler: (params: z.infer<z.ZodObject<Schema>>) => Promise<unknown>;
}

declare const tools: ToolDefinition<any>[];

export { type Backend, type BackendChoice, type CatalogEntry, type CatalogResult, type ControlTargets, type Credentials, type DeployKind, type DeployMode, type DeployOptions, type DeployOrigin, type DeployResult, type DeployState, type DeployStatus, type DeploySummary, type DoctorReport, type ExposeOptions, type MachinePowerResult, type PowerResult, type SshTarget, type StatusResult, type ToolDefinition, VERSION, type Visibility, catalog, catalogHint, createServer, deploy, doctor, expose, installCloudflared, listDeploys, loginWithDevice, loginWithToken, logout, power, powerMachine, publishCatalog, readLogs, refreshCatalogPage, remove, resolveBackend, rotate, setCredentials, setMailKey, setProject, setupCodex, status, stop, stopAll, summarize, tools, withControl, withLocalSecrets };
