import { createRequire as __cloudfactRequire } from 'node:module'; const require = __cloudfactRequire(import.meta.url);

// src/backends/tunnel/host.ts
import fs9 from "fs";
import http2 from "http";
import path8 from "path";
import { spawn } from "child_process";

// src/config.ts
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
var here = path.dirname(fileURLToPath(import.meta.url));
var HOME = process.env.CLOUDFACT_HOME ?? path.join(os.homedir(), ".cloudfact");
var DEPLOYS_DIR = path.join(HOME, "deploys");
var BIN_DIR = path.join(HOME, "bin");
var CONFIG_FILE = path.join(HOME, "config.json");
var WRANGLER_CONFIG = path.join(
  process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), ".config"),
  ".wrangler",
  "config",
  "default.toml"
);
var HOST_SCRIPT = process.env.CLOUDFACT_HOST_SCRIPT ?? path.join(here, "host.js");
var BRAND_DIR = process.env.CLOUDFACT_BRAND_DIR ?? path.join(here, "brand");
var SERVER_SCRIPT = process.env.CLOUDFACT_SERVER_SCRIPT ?? path.join(here, "server.js");
var SKILL_DIR = process.env.CLOUDFACT_SKILL_DIR ?? [path.join(here, "..", "skills", "cloudfact"), path.join(here, "skills", "cloudfact")].find((p) => fs.existsSync(p)) ?? path.join(here, "..", "skills", "cloudfact");
var BIN_SCRIPT = process.env.CLOUDFACT_BIN_SCRIPT ?? path.join(here, "bin.js");
function readVersion() {
  for (const candidate of [path.join(here, "..", "package.json"), path.join(here, "..", "..", "package.json")]) {
    try {
      return JSON.parse(fs.readFileSync(candidate, "utf8")).version;
    } catch {
    }
  }
  return "0.0.0";
}
var VERSION = readVersion();
function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
  } catch {
    return {};
  }
}

// src/logger.ts
var log = {
  info(message) {
    if (!process.env.CLOUDFACT_QUIET) process.stderr.write(`${message}
`);
  },
  ts(...parts) {
    process.stderr.write(`${(/* @__PURE__ */ new Date()).toISOString()} ${parts.map(String).join(" ")}
`);
  }
};

// src/services/cloudflared.ts
import fs2 from "fs";
import os2 from "os";
import path2 from "path";
import { spawnSync } from "child_process";
import { Readable } from "stream";
import { pipeline } from "stream/promises";
import { createGunzip } from "zlib";
function findCloudflared(cfg = readConfig()) {
  const candidates = [
    cfg.cloudflaredPath,
    process.env.CLOUDFLARED,
    path2.join(BIN_DIR, "cloudflared"),
    "cloudflared",
    path2.join(os2.homedir(), ".local/bin/cloudflared"),
    "/usr/local/bin/cloudflared",
    "/usr/bin/cloudflared"
  ].filter((c) => Boolean(c));
  for (const c of candidates) {
    if (c.includes("/")) {
      if (fs2.existsSync(c)) return c;
      continue;
    }
    const r = spawnSync("sh", ["-c", `command -v ${c}`], { encoding: "utf8" });
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
  }
  return null;
}

// src/services/state.ts
import fs3 from "fs";
import path3 from "path";
function deployDir(name2) {
  return path3.join(DEPLOYS_DIR, name2);
}
function readState(name2) {
  try {
    return JSON.parse(fs3.readFileSync(path3.join(deployDir(name2), "state.json"), "utf8"));
  } catch {
    return null;
  }
}
function writeState(name2, state) {
  const dir2 = deployDir(name2);
  fs3.mkdirSync(dir2, { recursive: true, mode: 448 });
  const tmp = path3.join(dir2, `.state.${process.pid}.tmp`);
  fs3.writeFileSync(tmp, JSON.stringify(state, null, 2) + "\n", { mode: 384 });
  renameOver(tmp, path3.join(dir2, "state.json"));
}
function renameOver(from, to, tries = 50) {
  for (let i = 1; ; i++) {
    try {
      fs3.renameSync(from, to);
      return;
    } catch (e) {
      const code = e.code;
      if (i >= tries || !(code === "EPERM" || code === "EACCES" || code === "EBUSY")) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
}
function patchState(name2, patch) {
  const current2 = readState(name2);
  if (!current2) throw new Error(`deploy "${name2}" does not exist`);
  const next = { ...current2, ...patch };
  writeState(name2, next);
  return next;
}

// src/backends/workers/index.ts
import crypto2 from "crypto";
import fs7 from "fs";
import path6 from "path";

// src/services/wrangler.ts
import fs4 from "fs";
import { spawnSync as spawnSync2 } from "child_process";
var stripAnsi = (s) => s.replace(/\x1b\[[0-9;]*m/g, "");
function credentials(cfg = readConfig()) {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID ?? cfg.cloudflareAccountId ?? null;
  const token = process.env.CLOUDFLARE_API_TOKEN ?? cfg.cloudflareApiToken;
  if (token) return { source: "token", token, accountId };
  try {
    if (/oauth_token\s*=\s*"[^"]+"/.test(fs4.readFileSync(WRANGLER_CONFIG, "utf8"))) {
      return { source: "wrangler", token: null, accountId };
    }
  } catch {
  }
  return null;
}
function wranglerCommand(cfg = readConfig()) {
  return cfg.wranglerCommand ? cfg.wranglerCommand.split(" ") : ["npx", "--yes", "wrangler@4"];
}
function wranglerEnv(creds) {
  const env = { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" };
  if (creds?.token) env.CLOUDFLARE_API_TOKEN = creds.token;
  if (creds?.accountId) env.CLOUDFLARE_ACCOUNT_ID = creds.accountId;
  return env;
}
function runWrangler(args, opts = {}) {
  const cfg = opts.cfg ?? readConfig();
  const [cmd, ...base] = wranglerCommand(cfg);
  const r = spawnSync2(cmd, [...base, ...args], {
    encoding: "utf8",
    env: wranglerEnv(opts.creds ?? credentials(cfg)),
    cwd: opts.cwd,
    input: opts.input,
    maxBuffer: 16 * 1024 * 1024
  });
  const text = stripAnsi((r.stdout ?? "") + (r.stderr ?? ""));
  if (opts.logFile) fs4.appendFileSync(opts.logFile, `
$ wrangler ${args.join(" ")}
${text}`);
  return { status: r.status, text };
}

// src/backends/tunnel/gate.ts
import crypto from "crypto";
var COOKIE_NAME = "cloudfact_access";
var RATE_LIMIT = { attempts: 10, windowMs: 6e4 };
var FAVICON = "data:image/png;base64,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";
var MARK = "data:image/png;base64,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";
var PAGE_HEAD = `<!doctype html><html lang="en"><meta charset="utf-8"><title>CloudFacts</title>
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<link rel="icon" href="${FAVICON}" sizes="any">
<style>:root{color-scheme:dark}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0d0d0d;
color:#f4f4f1;font:16px/1.55 'CloudFacts Sans',ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.box{max-width:26rem;padding:2rem;text-align:center}img{width:44px;height:44px}
h1{font-size:19px;font-weight:500;margin:.9rem 0 .35rem;letter-spacing:-.005em}
p{margin:0;color:#8e8e89;font-size:14.5px}</style>
`;
var OFF_HTML = `${PAGE_HEAD}<body><div class="box"><img src="${MARK}" alt=""><h1>This page is off</h1>
<p>Its owner turned it off. The link works again as soon as they turn it back on.</p></div></body></html>`;
var GATE_HTML = `${PAGE_HEAD}<body><div class="box"><img src="${MARK}" alt=""><h1>CloudFacts</h1><p id="m">Signing in\u2026</p></div>
<script>(async()=>{const el=document.getElementById('m');const m=location.hash.match(/key=([^&]+)/);
if(!m){el.textContent='Private page: open it through the full link (with #key=\u2026).';return}
const r=await fetch('/api/session',{method:'POST',headers:{Authorization:'Bearer '+decodeURIComponent(m[1])}});
if(r.ok){history.replaceState(null,'',location.pathname+location.search);location.reload();return}
let msg='Invalid key.';try{const j=await r.json();if(j.error==='expired')msg='This link has expired. Ask for a new one.';if(r.status===429)msg='Too many attempts. Try again in a minute.'}catch{}
el.textContent=msg})()</script></body></html>`;
function timingEqual(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function clientIp(req) {
  const cf = req.headers["cf-connecting-ip"];
  if (typeof cf === "string" && cf) return cf;
  return req.socket.remoteAddress ?? "unknown";
}
function cookieValue(req, cookieName) {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === cookieName) return v.join("=");
  }
  return null;
}
function reply(res, code, body, headers) {
  const buf = Buffer.from(body);
  res.writeHead(code, { "Content-Length": buf.length, "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", ...headers });
  res.end(buf);
}
function createGate(opts) {
  const cookieName = opts.cookieName ?? COOKIE_NAME;
  const log2 = opts.log ?? (() => {
  });
  const now = opts.now ?? Date.now;
  const failures = /* @__PURE__ */ new Map();
  const current2 = () => {
    const info = opts.getKey();
    const expired = Boolean(info.expiresAt && Date.parse(info.expiresAt) <= now());
    return { key: info.key, expired };
  };
  const limited = (ip) => {
    const entry = failures.get(ip);
    if (!entry) return false;
    if (now() - entry.windowStart > RATE_LIMIT.windowMs) {
      failures.delete(ip);
      return false;
    }
    return entry.count >= RATE_LIMIT.attempts;
  };
  const recordFailure = (ip) => {
    const entry = failures.get(ip);
    if (!entry || now() - entry.windowStart > RATE_LIMIT.windowMs) failures.set(ip, { count: 1, windowStart: now() });
    else entry.count += 1;
    if (failures.size > 1e4) failures.clear();
  };
  const authorized = (req) => {
    const { key, expired } = current2();
    if (!key) return true;
    if (expired) return false;
    const value = cookieValue(req, cookieName);
    return value !== null && timingEqual(value, key);
  };
  const handle = (req, res) => {
    const { key, expired } = current2();
    if (!key) return false;
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname === "/api/session" && req.method === "POST") {
      const ip = clientIp(req);
      if (limited(ip)) {
        log2(`gate: rate limit hit from ${ip}`);
        reply(res, 429, '{"error":"rate_limited"}', {
          "Content-Type": "application/json",
          "Retry-After": String(RATE_LIMIT.windowMs / 1e3)
        });
        return true;
      }
      const auth = req.headers.authorization ?? "";
      const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
      if (expired) {
        recordFailure(ip);
        log2(`gate: expired key presented from ${ip}`);
        reply(res, 401, '{"error":"expired"}', { "Content-Type": "application/json" });
      } else if (timingEqual(token, key)) {
        failures.delete(ip);
        log2(`gate: session opened for ${ip}`);
        reply(res, 204, "", { "Set-Cookie": `${cookieName}=${key}; Path=/; HttpOnly; Secure; SameSite=Lax` });
      } else {
        recordFailure(ip);
        log2(`gate: invalid key from ${ip}`);
        reply(res, 401, '{"error":"invalid"}', { "Content-Type": "application/json" });
      }
      return true;
    }
    if (authorized(req)) return false;
    reply(res, 200, GATE_HTML, { "Content-Type": "text/html; charset=utf-8" });
    return true;
  };
  return { handle, authorized, enabled: () => Boolean(current2().key) };
}
function staticGate(key, cookieName) {
  return createGate({ getKey: () => ({ key: key ?? null }), cookieName });
}

// src/backends/workers/control-js.ts
var CONTROL_JS = `
// --- the catalog page's on/off switch ---
const OFF_TAG = 'cloudfact:off';
const answer = (status, body) => reply(status, JSON.stringify(body), { 'content-type': 'application/json' });
function controlTargets(env) {
  try {
    const t = JSON.parse(env.CLOUDFACT_CONTROL_TARGETS || '{}');
    return { workers: Array.isArray(t.workers) ? t.workers : [], tunnels: t.tunnels && typeof t.tunnels === 'object' ? t.tunnels : {} };
  } catch {
    return { workers: [], tunnels: {} };
  }
}
async function cfApi(env, method, path, body) {
  const res = await fetch('https://api.cloudflare.com/client/v4/accounts/' + env.CLOUDFACT_ACCOUNT_ID + path, {
    method,
    headers: { authorization: 'Bearer ' + env.CLOUDFACT_API_TOKEN, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {}
  if (!res.ok || !data || data.success === false) {
    const why = (data && data.errors && data.errors.map((e) => e.message).join('; ')) || 'HTTP ' + res.status;
    throw new Error('Cloudflare API ' + method + ' ' + path + ' failed: ' + why);
  }
  return data.result;
}
async function switchWorker(env, name, on) {
  const script = '/workers/scripts/' + encodeURIComponent(name);
  const tags = (await cfApi(env, 'GET', script + '/tags')) || [];
  // the address first: that is what takes the page down, or brings it back
  await cfApi(env, 'POST', script + '/subdomain', { enabled: on, previews_enabled: false });
  await cfApi(env, 'PUT', script + '/tags', tags.filter((t) => t !== OFF_TAG).concat(on ? [] : [OFF_TAG]));
}
async function switchTunnel(t, on) {
  const res = await fetch(t.url + '/.cloudfact/power', {
    method: on === undefined ? 'GET' : 'POST',
    headers: { authorization: 'Bearer ' + t.key, 'content-type': 'application/json' },
    body: on === undefined ? undefined : JSON.stringify({ on }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error('the tunnel answered HTTP ' + res.status);
  return (await res.json()).on !== false;
}
async function control(request, env, url) {
  if (env.CLOUDFACT_CONTROL !== '1' || !env.CLOUDFACT_ACCOUNT_ID || !env.CLOUDFACT_API_TOKEN) return answer(404, { error: 'not_enabled' });
  const origin = request.headers.get('origin');
  if (request.headers.get('x-cloudfact') !== '1' || (origin && origin !== url.origin)) return answer(403, { error: 'forbidden' });
  const targets = controlTargets(env);
  try {
    if (url.pathname === '/.cloudfact/state' && request.method === 'GET') {
      const deploys = {};
      if (targets.workers.length)
        for (const s of await cfApi(env, 'GET', '/workers/scripts'))
          if (targets.workers.includes(s.id)) deploys[s.id] = { on: !(s.tags || []).includes(OFF_TAG) };
      await Promise.all(
        Object.entries(targets.tunnels).map(async ([name, t]) => {
          try {
            deploys[name] = { on: await switchTunnel(t) };
          } catch {
            deploys[name] = { error: 'unreachable' };
          }
        }),
      );
      return answer(200, { deploys });
    }
    if (url.pathname === '/.cloudfact/power' && request.method === 'POST') {
      let body = null;
      try {
        body = await request.json();
      } catch {}
      const name = body && body.name;
      const on = body && body.on;
      if (typeof name !== 'string' || typeof on !== 'boolean') return answer(400, { error: 'bad_request' });
      if (Object.prototype.hasOwnProperty.call(targets.tunnels, name)) return answer(200, { name, on: await switchTunnel(targets.tunnels[name], on) });
      if (targets.workers.includes(name)) {
        await switchWorker(env, name, on);
        return answer(200, { name, on });
      }
      return answer(404, { error: 'unknown', message: 'this page cannot switch ' + name });
    }
  } catch (e) {
    return answer(502, { error: 'failed', message: String((e && e.message) || e) });
  }
  return answer(404, { error: 'not_found' });
}
`;

// src/backends/workers/access-js.ts
var ACCESS_JS = `const enc = new TextEncoder();
const reply = (status, body, headers) =>
  new Response(body, { status, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', ...headers } });

// --- Cloudflare Access JWT verification (RS256 against the team's JWKS, cached in the isolate) ---
let certsCache = { team: null, keys: null, at: 0 };
async function accessKeys(team, force) {
  if (!force && certsCache.team === team && certsCache.keys && Date.now() - certsCache.at < 600000) return certsCache.keys;
  const res = await fetch('https://' + team + '/cdn-cgi/access/certs');
  if (!res.ok) throw new Error('access certs: HTTP ' + res.status);
  const data = await res.json();
  const keys = [];
  for (const jwk of data.keys || []) {
    if (jwk.kty !== 'RSA') continue;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    keys.push({ kid: jwk.kid, key });
  }
  certsCache = { team, keys, at: Date.now() };
  return keys;
}
function b64url(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  const pad = s.length % 4;
  if (pad) s += '='.repeat(4 - pad);
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function accessToken(request) {
  const header = request.headers.get('cf-access-jwt-assertion');
  if (header) return header;
  for (const part of (request.headers.get('cookie') || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === 'CF_Authorization') return v.join('=');
  }
  return null;
}
async function verifyAccess(request, team, aud) {
  return verifyToken(accessToken(request), team, aud);
}
/** The token's claims (email\u2026) when it is a valid Access JWT for this team and app; otherwise false. */
async function verifyToken(token, team, aud) {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  let header, payload;
  try {
    header = JSON.parse(new TextDecoder().decode(b64url(parts[0])));
    payload = JSON.parse(new TextDecoder().decode(b64url(parts[1])));
  } catch {
    return false;
  }
  if (!header || header.alg !== 'RS256' || !payload) return false;
  let keys = await accessKeys(team, false);
  let entry = keys.find((k) => k.kid === header.kid);
  if (!entry) {
    keys = await accessKeys(team, true); // key rotation: refresh once
    entry = keys.find((k) => k.kid === header.kid);
  }
  if (!entry) return false;
  const ok = await crypto.subtle.verify({ name: 'RSASSA-PKCS1-v1_5' }, entry.key, b64url(parts[2]), enc.encode(parts[0] + '.' + parts[1]));
  if (!ok) return false;
  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= now) return false;
  if (typeof payload.nbf === 'number' && payload.nbf > now + 60) return false;
  if (payload.iss !== 'https://' + team) return false;
  const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  return auds.includes(aud) ? payload : false; // the claims (email) when valid
}
`;

// src/backends/workers/passkey-js.ts
var browser = String.raw`
async function keyAction(action, body = {}) {
  const res = await fetch('/.cloudfact/keys/' + action, {
    method:'POST', credentials:'same-origin', cache:'no-store',
    headers:{'content-type':'application/json','x-cloudfact-keys':'1'}, body:JSON.stringify(body)
  });
  if (!res.ok) throw new Error(res.status === 401 ? 'session' : 'failed');
  return res.json();
}
function canUseKeys() {
  return !!window.PublicKeyCredential?.parseCreationOptionsFromJSON && !!window.PublicKeyCredential?.parseRequestOptionsFromJSON;
}
`;
var PASSKEY_LOGIN = browser + String.raw`
if (passkey) {
  if (!canUseKeys()) { passkey.hidden = true; $("#keyDivider").hidden = true; }
  passkey.addEventListener("click", async () => {
    if (passkey.disabled) return;
    passkey.disabled = true;
    $("#msg").textContent = ""; $("#err").textContent = "";
    try {
      const {options} = await keyAction('login');
      const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON(options);
      const credential = await navigator.credentials.get({publicKey});
      const data = await keyAction('authenticate', { credential:credential.toJSON(), next, remember:$("#remember").checked });
      pending.clear();
      location.replace(data.next);
    } catch (error) {
      $("#err").textContent = error.name === 'NotAllowedError' ? say.cancelled : say.keyError;
    } finally { passkey.disabled = false; }
  });
}
`;
var manage = browser + String.raw`
const $ = (s) => document.querySelector(s);
const t = JSON.parse($("#labels").textContent);
function notify(message, failure=false) {
  $("#status").textContent=message;
  $("#status").classList.toggle("error",failure);
}
function failed(error){
  if(error.message === 'session'){ location.reload(); return; }
  notify(error.name==='NotAllowedError'?t.cancelled:error.name==='InvalidStateError'?t.existing:t.failure,true);
}
async function showKeys(){
  const {keys}=await keyAction("list");
  const list=$("#keys");
  list.replaceChildren();
  for(const key of keys){
    const row=document.createElement('li');
    const name=document.createElement('strong');
    name.textContent=key.label;
    const time=document.createElement('small');
    time.textContent=(key.used ? t.last : t.created) + ' ' + new Date(key.used || key.created).toLocaleDateString(document.documentElement.lang);
    const action=document.createElement('button');
    action.className="remove";
    action.type="button";
    action.textContent=t.remove;
    action.setAttribute('aria-label',t.remove+' '+key.label);
    action.addEventListener('click', async () => {
      if(!confirm(t.confirm+' '+key.label+'?'))return;
      action.disabled=true;
      try {
        await keyAction('remove',{ref:key.ref});
        notify(t.removed);
        await showKeys();
      }catch(error){failed(error);action.disabled=false}
    });
    row.append(name,time,action);
    list.append(row);
  }
  list.hidden=!keys.length;
}
const form=$("#register");
if(form){
  const add=$("#add");
  if(!canUseKeys()){add.disabled=true;notify(t.browser,true)}
  form.addEventListener("submit",async (event)=>{
    event.preventDefault();
    const label=$("#name").value.trim() || t.defaultName;
    add.disabled=true;
    notify(t.wait);
    try{
      const data=await keyAction('register');
      if(data.full){notify(t.full,true);return}
      const publicKey=PublicKeyCredential.parseCreationOptionsFromJSON(data.options);
      const credential=await navigator.credentials.create({publicKey});
      await keyAction('save',{credential:credential.toJSON(),label});
      form.reset();
      notify(t.done);
      await showKeys();
    }catch(error){failed(error)}
    finally{add.disabled=false}
  });
  showKeys().catch(failed);
}
`;
var markup = `${PAGE_HEAD.replace('lang="en"', 'lang="{{lang}}"')}<style>
*{box-sizing:border-box}
.box{width:min(100%,26rem);min-width:0;padding:2rem 1.5rem}
h1{font-size:24px;margin:.65rem 0 .25rem}
p{font-size:14px;line-height:1.55;color:#aaa9a4}
label{display:block;text-align:left;font-size:14px;color:#ccc;margin:1.45rem 0 .4rem}
input,button,.action{display:block;width:100%;font:inherit;border-radius:10px;padding:.7rem .85rem;border:0}
button,.action{cursor:pointer;color:#141413;background:#f4f4f1;font-weight:500;margin-top:.75rem;text-decoration:none}
button:disabled{opacity:.6;cursor:default}
input{background:#161615;border:1px solid #383837;color:inherit}
#keys{padding:0;margin:1.4rem 0 1rem}
li{display:grid;text-align:left;align-items:center;grid-template-columns:minmax(0,1fr) auto;gap:.15rem 1rem;border-bottom:1px solid #2c2c2a;padding:.9rem 0}
strong{overflow-wrap:anywhere;font-size:15px;font-weight:500}
small{font-size:13px;color:#aaa9a4}
.remove{background:transparent;color:#ff998e;border:1px solid #54342f;padding:.4rem .65rem;grid-area:1/2/3;font-size:13px;margin:0}
#status:not(:empty){margin-top:.85rem;color:#81d9ad}
#status.error:not(:empty){color:#ff998e}
.back{display:inline-block;padding:.45rem;color:#d6d6d1;font-size:14px;margin-top:1.05rem;text-decoration:none}
a:hover{text-decoration:underline} [hidden]{display:none!important}
</style><body><main class="box">
<img src="${MARK}" alt="Cloudfact"><h1>Passkeys</h1>
<p>{{description}}</p>
{{content}}
<p id="status" role="status" aria-live="polite"></p>
<a class="back" href="/">\u2190 {{back}} {{site}}</a>
</main><script type="application/json" id="labels">{{labels}}</script><script>${manage}</script></body></html>`;
var PASSKEY_JS = String.raw`
const KEYS_PAGE='/.cloudfact/passkeys';
const KEYS_API='/.cloudfact/keys/';
const KEY_TICKET='__Host-cloudfact_challenge';
const keyEnabled=env=>env.CLOUDFACT_PASSKEYS==='1' && !!env.CLOUDFACT_KEYS;
const management=${JSON.stringify(markup)};
const keyLabels={
 en:{description:'Use a fingerprint, face scan or device PIN to log in to Cloudfact apps. Email codes stay available.',
 stale:'Please verify your identity again before changing your passkeys.', verify:'Verify your identity',back:'Back to',
 label:'Passkey name (optional)',defaultName:'My passkey',add:'Register passkey',remove:'Remove',confirm:'Remove this passkey from Cloudfact',removed:'Passkey removed.',
 last:'Last used',created:'Added',wait:'Follow the instructions on your device.',done:'Passkey registered. You can use it next time you log in.',
 browser:'Update your browser to register a passkey.',existing:'This passkey is already registered.',cancelled:'Passkey registration cancelled.',
 full:'Remove an old passkey before adding another.',failure:'Could not update your passkeys. Reload this page and try again.'},
 pt:{description:'Use a digital, o rosto ou o PIN do dispositivo para entrar nos apps do Cloudfact. Você ainda pode usar o código por e-mail.',
 stale:'Confirme sua identidade novamente antes de alterar suas passkeys.',verify:'Confirmar identidade',back:'Voltar para',
 label:'Nome da passkey (opcional)',defaultName:'Minha passkey',add:'Cadastrar passkey',remove:'Remover',confirm:'Remover esta passkey do Cloudfact',removed:'Passkey removida.',
 last:'Último uso',created:'Criada em',wait:'Siga as instruções do seu dispositivo.',done:'Passkey cadastrada. Use-a no próximo login.',
 browser:'Atualize seu navegador para cadastrar uma passkey.',existing:'Esta passkey já foi cadastrada.',cancelled:'Cadastro da passkey cancelado.',
 full:'Remova uma passkey antiga antes de adicionar outra.',failure:'Não foi possível atualizar suas passkeys. Recarregue a página e tente novamente.'},
};
function recent(session) {
  const age = Date.now()/1000 - session?.authAt;
  return !!session?.sid && age >= 0 && age < 900;
}
function keyPage(request, url, session) {
  const lang=langOf(request), t=keyLabels[lang];
  const fresh=recent(session);
  const content=fresh ?
    '<ul id="keys" hidden></ul><form id="register"><label for="name">'+t.label+'</label><input id="name" placeholder="'+t.defaultName+'" autocomplete="off" maxlength="64"><button id="add" type="submit">'+t.add+'</button></form>' :
    '<a class="action" href="/.cloudfact/passkeys/confirm">'+t.verify+'</a>';
  const data={lang,content,site:escapeHtml(siteOf(url)),back:t.back,description:fresh?t.description:t.stale,labels:JSON.stringify(t)};
  return reply(200,management.replace(/\{\{(\w+)\}\}/g,(_,k)=>data[k]),LOGIN_HEADERS);
}
async function keyRoute(request,env,url){
  if(!keyEnabled(env))return reply(404,null);
  const action=url.pathname.slice(KEYS_API.length);
  const login=action==='login'||action==='authenticate';
  if(!['login','authenticate','list','register','save','remove'].includes(action))return reply(404,null);
  if(request.method!=='POST')return reply(405,null,{allow:'POST'});
  if(request.headers.get('origin')!==url.origin || request.headers.get('x-cloudfact-keys')!=='1' ||
     (request.headers.get('content-type')||'').split(';')[0]!=='application/json')return reply(403,null);
  const session=login?null:await readSession(request,env);
  if(!login && !recent(session))return reply(401,null);
  if(!env.CLOUDFACT_SESSION_SECRET)return reply(503,null);
  if(await limited(env,request,'key-'+action))return reply(429,null);
  if(Number(request.headers.get('content-length'))>32768)return reply(413,null);
  try{
    const raw=await request.text();
    if(raw.length>32768)return reply(413,null);
    const input=JSON.parse(raw);
    const start=action==='login'||action==='register';
    const ticket=start?crypto.randomUUID():cookieNamed(request,KEY_TICKET);
    const body={origin:url.origin, action,ticket,owner:session?.e??null,session:session?.sid??null,
      credential:input.credential,ref:input.ref,label:input.label};
    const stub=env.CLOUDFACT_KEYS.get(env.CLOUDFACT_KEYS.idFromName('cloudfact'));
    const res=await stub.fetch('https://keys/',{method:'POST',body:JSON.stringify(body)});
    if(!res.ok)return reply(403,null);
    const result=await res.json();
    if(start && result.options)return jsonReply(200,{options:result.options},{
      'set-cookie':KEY_TICKET+'='+ticket+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=120'
    });
    if(action==='authenticate'){
      if(!allowedEmails(env).includes(result.email))return reply(403,null);
      return jsonReply(200,{next:safeNext(input.next)},{'set-cookie':await freshSession(request,env,url,result.email,input.remember!==false)});
    }
    if(action==='list')return jsonReply(200,{keys:result.keys});
    if(result.full)return jsonReply(200,{full:true});
    if(result.ok)return jsonReply(200,{ok:true});
    return reply(403,null);
  }catch{return reply(400,null)}
}
`;

// src/backends/workers/mail-js.ts
var MAIL_HTML = `<!doctype html>
<html lang="{{lang}}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><title>{{subject}}</title></head>
<body style="margin:0;padding:0;background:#0d0d0d;color:#f4f4f1">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">{{preview}}</div>
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="#0d0d0d">
<tr><td align="center" style="padding:36px 16px 40px">
<!--[if mso]><table role="presentation" width="476"><tr><td><![endif]-->
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="max-width:476px;font-family:Arial,Helvetica,sans-serif">
<tr><td style="padding:0 4px 26px">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td><img width="32" height="32" src="cid:cloudfact-mark" alt="" style="display:block;border:0"></td>
<td style="padding-left:10px;font:600 23px/32px Arial,Helvetica,sans-serif;letter-spacing:-1px;color:#f4f4f1">Cloudfact</td>
</tr></table></td></tr>
<tr><td bgcolor="#171716" style="padding:28px 24px 26px;border:1px solid #333331;border-radius:18px">
<h1 style="margin:0;color:#f4f4f1;font-size:24px;line-height:30px;letter-spacing:-.7px">{{title}}</h1>
<p style="margin:12px 0 22px;color:#c7c7c3;font-size:15px;line-height:23px">{{intro}} <strong style="color:#f4f4f1">{{site}}</strong>.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="center" dir="ltr" bgcolor="#f4f4f1" style="border-radius:12px;padding:16px 0 16px 6px;font:700 32px/42px 'Courier New',monospace;color:#101010;letter-spacing:6px;white-space:nowrap;-webkit-user-select:all;user-select:all">{{code}}</td></tr>
</table>
<p style="margin:18px 0 0;font-size:14px;line-height:21px;color:#c7c7c3">{{valid}}</p>
</td></tr>
<tr><td style="padding:22px 4px 0;color:#aaa9a4;font-size:13px;line-height:20px">{{security}}</td></tr>
</table><!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
var MAIL_JS = String.raw`
const MAIL_HTML=${JSON.stringify(MAIL_HTML)};
const MAIL_MARK=${JSON.stringify(MARK.split(",")[1])};
function loginMessage(lang,host,code) {
  const slug=host.split('.')[0];
  const site=/^cloudfacts?$/i.test(slug)?'Cloudfact':slug.split('-').map(p=>p.charAt(0).toUpperCase()+p.slice(1)).join(' ');
  const minutes=CODE_TTL/60;
  const content=lang==='pt'?{
    lang:'pt-BR',site,code,
    subject:'Código de acesso · '+site,
    title:'Seu código de acesso',
    intro:'Volte à aba em que pediu o código e digite os seis números para entrar em',
    valid:'Este código vale por '+minutes+' minutos e só pode ser usado uma vez.',
    security:'Não compartilhe este código com ninguém. Se você não tentou entrar, ignore este e-mail.'
  }:{
    lang:'en',site,code,
    subject:'Sign-in code · '+site,
    title:'Your sign-in code',
    intro:'Return to the tab where you requested this code and enter the six digits to sign in to',
    valid:'This code expires in '+minutes+' minutes and can only be used once.',
    security:'Never share this code. If you didn’t try to sign in, you can ignore this email.'
  };
  const text=['Cloudfact',content.intro+' '+site+'.',code,content.valid,content.security].join('\n\n');
  const html=MAIL_HTML.replace(/\{\{(\w+)\}\}/g,(_,k)=>escapeHtml(k==='preview'?content.subject+'. '+content.valid:content[k]));
  return {subject:content.subject,text,html,attachments:[{filename:'cloudfact.png',content:MAIL_MARK,content_id:'cloudfact-mark',content_type:'image/png'}]};
}
`;
var MAIL_RPC = String.raw`
import { WorkerEntrypoint } from 'cloudflare:workers';
export class CloudfactMailer extends WorkerEntrypoint {
  async sendLogin(origin,lang,address,code,id) {
    const env=this.env;
    if(!env.RESEND_API_KEY || !(env.CLOUDFACT_MAIL_CLIENTS||'').split(',').includes(origin) ||
      !allowedEmails(env).includes(address) || !['pt','en'].includes(lang) ||
      typeof code!=='string' || !/^\d{6}$/.test(code) || typeof id!=='string' || !/^[A-Za-z0-9_-]{32}$/.test(id))return false;
    return sendCode(env,lang,new URL(origin),address,code,id);
  }
}
`;

// src/backends/workers/sso-js.ts
var SSO_BROWSER = String.raw`
async function resumeSession(){
  const peers = say.peers ? say.peers.split(',') : [];
  if (!peers.length) return false;
  let timeout;
  async function send(url,body) {
    const res=await fetch(url,{method:'POST',mode:'cors',redirect:'error',credentials:'include',cache:'no-store',
      headers:{'content-type':'application/json','x-cloudfact-sso':'1'},body:JSON.stringify(body),signal:timeout});
    if(!res.ok || res.status===204) return null;
    return res.json();
  }
  $("#msg").textContent=say.checking;
  try {
    timeout=AbortSignal.timeout(3500);
    const {challenge,next:active}=await send('/.cloudfact/sso/start',{next});
    if(active) { pending.clear(); location.replace(active); return true; }
    for (const peer of peers) {
      const offered=await send(peer+'/.cloudfact/sso/offer',{challenge}).catch(()=>null);
      if (!offered?.ticket) continue;
      const done=await send('/.cloudfact/sso/accept',{peer,ticket:offered.ticket,next});
      if(done?.next){
        pending.clear();
        location.replace(done.next);
        return true;
      }
    }
  } catch {}
  return false;
}
`;
var SSO_JS = String.raw`
const SSO_PATH='/.cloudfact/sso/';
const SSO_COOKIE='__Host-cloudfact_verifier';
function ssoPeers(env,url){
  if(!keyEnabled(env) || !env.CLOUDFACT_SSO_PEERS) return [];
  return env.CLOUDFACT_SSO_PEERS.split(',').filter(peer=>{
    try {
      const p=new URL(peer);
      return p.protocol==='https:' && p.origin===peer && p.origin!==url.origin;
    }catch{return false}
  });
}
async function ssoRegistry(env,origin,action,values) {
  const ns=env.CLOUDFACT_KEYS;
  const response=await ns.get(ns.idFromName('cloudfact')).fetch('https://keys/',{
    method:'POST', body:JSON.stringify({origin,action,...values})
  });
  if(!response.ok) return null;
  return response.json();
}
async function ssoRoute(request,env,url){
  const peers=ssoPeers(env,url);
  const action=url.pathname.slice(SSO_PATH.length);
  if(!peers.length || !['start','offer','accept'].includes(action))return reply(404,null);
  const from=request.headers.get('origin');
  const offer=action==='offer';
  if(offer ? !peers.includes(from) : from!==url.origin)return reply(403,null);
  const headers=offer ? {
    'access-control-allow-origin':from,'access-control-allow-credentials':'true','vary':'Origin',
    'access-control-allow-methods':'POST','access-control-allow-headers':'content-type, x-cloudfact-sso',
    'access-control-max-age':'300'
  }:{};
  if(offer && request.method==='OPTIONS')return reply(204,null,headers);
  if(request.method!=='POST'||request.headers.get('x-cloudfact-sso')!=='1'||
    request.headers.get('content-type')?.split(';')[0]!=='application/json')return reply(403,null);
  if(Number(request.headers.get('content-length'))>4096)return reply(413,null);
  try {
    const body=await request.text();
    if(body.length>4096)return reply(413,null);
    const input=JSON.parse(body);
    const session=await readSession(request,env);
    if(offer) {
      if(!session?.sid || !/^[a-f0-9]{64}$/.test(input.challenge))return reply(204,null,headers);
      if(await limited(env,request,'sso-offer'))return reply(429,null,headers);
      const grant=await ssoRegistry(env,url.origin,'sso-issue',{session,peer:from,challenge:input.challenge});
      return grant?.ticket ? jsonReply(200,{ticket:grant.ticket},headers) : reply(204,null,headers);
    }
    // Never silently replace a signed-in account.
    if(session)return jsonReply(200,{next:safeNext(input.next)});
    if(action==='start') {
      const verifier=newRequest();
      return jsonReply(200,{challenge:await sha256(verifier)},{
        'set-cookie':SSO_COOKIE+'='+verifier+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=60'
      });
    }
    const verifier=cookieNamed(request,SSO_COOKIE);
    if(!verifier || !peers.includes(input.peer) || typeof input.ticket!=='string')return reply(403,null);
    if(await limited(env,request,'sso-accept'))return reply(429,null);
    const grant=await ssoRegistry(env,url.origin,'sso-redeem',{ticket:input.ticket,peer:input.peer,challenge:await sha256(verifier)});
    const claims=grant?.session;
    if(!claims || !allowedEmails(env).includes(claims.e) || !env.CLOUDFACT_SESSION_SECRET)return reply(403,null);
    return jsonReply(200,{next:safeNext(input.next)},{
      'set-cookie':await sessionCookie(env,claims.e,claims.r===1,claims,true)
    });
  }catch{return reply(400,null,headers)}
}
`;

// src/backends/workers/session-js.ts
var PAGE_JS = String.raw`(() => {
  const PENDING = "cloudfact.loginRequest";
  const $ = (selector) => document.querySelector(selector);
  const box = $("#lock"), say = box.dataset;
  const next = location.pathname === "/.cloudfact/passkeys/confirm" ? "/.cloudfact/passkeys" : location.pathname + location.search;
  const pending = {
    read() { try { const p = JSON.parse(localStorage.getItem(PENDING) || "null"); return p && p.request && p.until > Date.now() ? p : null; } catch { return null; } },
    save(value, ttl) { try { localStorage.setItem(PENDING, JSON.stringify(Object.assign({}, value, { until: Date.now() + ttl }))); } catch {} },
    clear() { try { localStorage.removeItem(PENDING); } catch {} },
  };
  async function post(route, payload) {
    let response;
    try {
      response = await fetch("/.cloudfact/" + route, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
                                                        cache: "no-store", credentials: "same-origin", signal: AbortSignal.timeout(30000) });
    } catch { throw new Error(say.offline); }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { const error = new Error(data.error || say.failed); error.official = data.official; throw error; }
    return data;
  }
  let asked = pending.read();
  const passkey = $("#passkey");
  ${PASSKEY_LOGIN}
  function show(step, message) {
    const code = step === "code";
    $("#title").textContent = code ? say.check : say.site;
    $("#hint").textContent = code ? asked.email : ""; $("#hint").hidden = !code;
    $("#emailForm").hidden = code; $("#codeForm").hidden = !code; $("#back").hidden = !code; $("#official").hidden = true;
    $("#msg").textContent = message || ""; $("#err").textContent = "";
    if (code || !passkey) (code ? $("#code") : $("#email")).focus();
  }
  async function submit(event, work) {
    event.preventDefault();
    const button = event.currentTarget.querySelector("button[type=submit]");
    button.disabled = true; $("#err").textContent = ""; $("#official").hidden = true;
    try { await work(); } catch (error) {
      $("#err").textContent = error.message;
      if (error.official) { $("#official").href = error.official; $("#official").hidden = false; }
    }
    button.disabled = false;
  }
  $("#emailForm").addEventListener("submit", (event) => submit(event, async () => {
    const email = $("#email").value.trim(), remember = $("#remember").checked;
    const data = await post("code", { email, remember, next });
    asked = { request: data.request, email, remember };
    pending.save(asked,data.ttl || 600000);
    $("#codeForm").reset();
    show("code", data.message);
  }));
  $("#codeForm").addEventListener("submit", (event) => submit(event, async () => {
    $("#msg").textContent = "";
    const data = await post("enter", { request: asked.request, code: $("#code").value, remember: asked.remember, next });
    pending.clear();
    location.replace(data.next);
    await new Promise(() => {}); // keep the button off while the page opens
  }));
  $("#back").addEventListener("click", () => {
    $("#email").value = (asked && asked.email) || "";
    pending.clear(); asked = null;
    show("email");
  });
  ${SSO_BROWSER}
  resumeSession().then(done=>{
    if(done)return;
    if (asked) { $("#email").value = asked.email; $("#remember").checked = asked.remember !== false; show("code"); } else show("email");
  });
})();`;
var PASSKEY_HTML = `<div class="divider" id="keyDivider">{{or}}</div>
<button type="button" id="passkey">
<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
<circle cx="9" cy="7.4" r="3.5"/><path d="M2 20v-1.5C2 15.8 5 14 9 14q2 0 3.4.6"/><circle cx="18" cy="12.5" r="3.2"/><path d="M18 16v5m0-2h2"/></svg>
{{passkey}}</button>`;
var PAGE_HTML = `${PAGE_HEAD.replace('lang="en"', 'lang="{{lang}}"')}<style>
#lock{width:17rem;max-width:calc(100vw - 4rem)}
form{margin:1.2rem auto 0;text-align:left}
label.field{display:block;font-size:13px;color:#8e8e89;margin:0 0 .35rem}
input[type=email],#code{box-sizing:border-box;width:100%;padding:.7rem .8rem;border:1px solid #2c2c2a;
border-radius:10px;background:#161615;color:#f4f4f1;font:inherit;outline:none}
#code{font-size:24px;font-weight:600;letter-spacing:.3em;text-align:center}
input[type=email]:focus,#code:focus{border-color:#8e8e89}
input:-webkit-autofill{-webkit-box-shadow:0 0 0 40px #161615 inset;-webkit-text-fill-color:#f4f4f1;caret-color:#f4f4f1}
.check{display:flex;gap:.6rem;align-items:center;font-size:15px;color:#d6d6d1;cursor:pointer;padding:.7rem 0 0}
input[type=checkbox]{width:18px;height:18px;margin:0;accent-color:#f4f4f1}
button{font:inherit;cursor:pointer;border:0;border-radius:10px}
form button,#passkey{box-sizing:border-box;width:100%;padding:.75rem 1rem;background:#f4f4f1;color:#0d0d0d;font-weight:500}
form button{margin-top:1rem}
#passkey{display:flex;align-items:center;justify-content:center;gap:.55rem;margin:0;background:#1b1b19;color:#f4f4f1;border:1px solid #393936}
#passkey:hover{background:#252523}
.divider{display:flex;align-items:center;gap:.8rem;margin:1rem 0 .75rem;font-size:13px;color:#aaa9a4}
.divider:before,.divider:after{content:"";flex:1;height:1px;background:#30302e}
button:disabled{opacity:.45;cursor:default}button:focus-visible{outline:2px solid #f4f4f1;outline-offset:3px}
#hint{margin:.1rem 0 0;font-size:14.5px;color:#8e8e89;overflow-wrap:anywhere}
#msg,#err{margin:.9rem 0 0;font-size:13.5px;line-height:1.5;overflow-wrap:anywhere}#msg{color:#b9b9b4}#err{color:#ff8a80}
#msg:empty,#err:empty{display:none}
.alt{display:block;margin:1rem auto 0;background:none;padding:.3rem;text-align:center;font-size:14px;color:#8e8e89}
[hidden]{display:none!important}
</style><body><div class="box" id="lock" data-site="{{site}}" data-check="{{check}}" data-offline="{{offline}}" data-failed="{{failed}}" data-cancelled="{{cancelled}}" data-key-error="{{keyError}}" data-peers="{{peers}}" data-checking="{{checking}}">
<img src="${MARK}" alt=""><h1 id="title">{{site}}</h1><p id="hint" hidden></p>
<form id="emailForm" hidden><label class="field" for="email">{{yourEmail}}</label>
<input id="email" type="email" autocomplete="email" required maxlength="254" spellcheck="false" autocapitalize="none" placeholder="{{placeholder}}">
<label class="check"><input id="remember" type="checkbox" checked>{{remember}}</label>
<button type="submit">{{getCode}}</button>{{passkeySection}}</form>
<form id="codeForm" hidden><label class="field" for="code">{{emailCode}}</label>
<input id="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]*" maxlength="7" required placeholder="000 000">
<button type="submit">{{signin}}</button></form>
<p id="msg" role="status" aria-live="polite"></p><p id="err" role="alert"></p>
<button type="button" class="alt" id="back" hidden>{{other}}</button><a class="alt" id="official" href="/" hidden>{{official}}</a>
<noscript><p id="err" style="display:block">{{noscript}}</p></noscript>
</div><script>${PAGE_JS}</script></body></html>`;
var SESSION_JS = String.raw`
// --- cloudfact's own sign-in: its page in front; the code by its own email, or by Access's behind it ---
const SESSION_COOKIE = 'cloudfact_session';
const LOGIN_PATH = '/.cloudfact/login'; // the one path Access guards: the official way in
const ASK_PATH = '/.cloudfact/code';
const ENTER_PATH = '/.cloudfact/enter';
const LOGOUT_PATH = '/.cloudfact/logout';
const REMEMBER_FOR = 400 * 86400; // the longest a browser keeps a cookie
const SESSION_FOR = 86400; // not remembered: until the browser closes, and a day at most
const RENEW_AFTER = 86400; // a remembered sign-in is pushed forward at most once a day
const REQUEST_RETRY_MS = 1500;
const MAIL_RETRY_MS = 3000;
const RESEND = 'https://api.resend.com/emails';
const MAIL_FROM = 'Cloudfact <onboarding@resend.dev>'; // Resend's own domain: delivers to the account owner only
const PAGE_HTML = ${JSON.stringify(PAGE_HTML)};
const PASSKEY_HTML = ${JSON.stringify(PASSKEY_HTML)};
${MAIL_JS}
const TEXT = {
  en: { yourEmail: 'Your email', placeholder: 'you@example.com', remember: 'Remember me', getCode: 'Get a code', check: 'Check your email',
    passkey: 'Log in with a passkey', cancelled: 'Login cancelled. You can still use an email code.', keyError: 'Could not verify this passkey. Use an email code instead.', or: 'or',
    emailCode: 'Code from the email', signin: 'Sign in', other: 'Use another email', official: 'Sign in through Cloudflare',
    noscript: 'This page needs JavaScript to sign you in.', offline: 'Could not connect. Check the connection and try again.',
    failed: 'Could not finish. Try again.', generic: 'If this email has access, the code arrives in a moment. Check the spam folder too.',
    badEmail: 'Enter a valid email.', busy: 'Too many requests. Try again in a few minutes.', newCode: 'Ask for a new code.',
    sixDigits: 'Type the 6 digits of the code.', expired: 'Code expired. Ask for a new one.', wrong: 'Wrong code.',
    wrongLast: 'Wrong code. Ask for a new one.', refused: 'Request refused.', invalid: 'Invalid request.',
    accessDown: 'Could not ask Cloudflare for a code', notReady: 'Sign-in is not set up for this site yet.' },
  pt: { yourEmail: 'Seu e-mail', placeholder: 'voce@exemplo.com', remember: 'Lembrar meu login', getCode: 'Receber um código', check: 'Confira seu e-mail',
    passkey: 'Entrar com passkey', cancelled: 'Login cancelado. Você pode usar o código por e-mail.', keyError: 'Não foi possível verificar a passkey. Use o código por e-mail.', or: 'ou',
    emailCode: 'Código do e-mail', signin: 'Entrar', other: 'Usar outro e-mail', official: 'Entrar pelo Cloudflare',
    noscript: 'Esta página precisa de JavaScript para entrar.', offline: 'Não foi possível conectar. Confira a conexão e tente de novo.',
    failed: 'Não foi possível concluir. Tente de novo.', generic: 'Se este e-mail tiver acesso, o código chega em instantes. Confira também o spam.',
    badEmail: 'Informe um e-mail válido.', busy: 'Muitos pedidos. Tente de novo em alguns minutos.', newCode: 'Peça um novo código.',
    sixDigits: 'Digite os 6 números do código.', expired: 'Código vencido. Peça um novo.', wrong: 'Código incorreto.',
    wrongLast: 'Código incorreto. Peça um novo.', refused: 'Pedido recusado.', invalid: 'Pedido inválido.',
    accessDown: 'Não deu para pedir o código ao Cloudflare', notReady: 'A entrada deste site ainda não foi configurada.' },
};
function cookieNamed(request, name) {
  for (const part of (request.headers.get('cookie') || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}
function toB64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
async function sha256(text) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text))));
}
let sessionKeyCache = { secret: null, key: null };
async function sessionKey(secret) {
  if (sessionKeyCache.secret !== secret)
    sessionKeyCache = { secret, key: await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']) };
  return sessionKeyCache.key;
}
function allowedEmails(env) {
  return (env.CLOUDFACT_ACCESS_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
}
async function sessionCookie(env, email, remember, previous, transfer=false) {
  const now = Math.floor(Date.now() / 1000);
  const claims = { e: email, a: env.CLOUDFACT_ACCESS_AUD, r: remember ? 1 : 0, iat: now, exp: now + (remember ? REMEMBER_FOR : SESSION_FOR) };
  claims.authAt = previous ? previous.authAt || 0 : now;
  claims.sid = previous ? previous.sid : crypto.randomUUID();
  if(transfer) claims.exp=Math.min(claims.exp,previous.exp);
  const body = toB64url(enc.encode(JSON.stringify(claims)));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await sessionKey(env.CLOUDFACT_SESSION_SECRET), enc.encode(body)));
  return SESSION_COOKIE + '=' + body + '.' + toB64url(sig) + '; Path=/; HttpOnly; Secure; SameSite=Lax' + (remember ? '; Max-Age=' + (claims.exp-now) : '');
}
async function readSession(request, env, forRevocation=false) {
  const raw = cookieNamed(request, SESSION_COOKIE);
  if (!raw || !env.CLOUDFACT_SESSION_SECRET) return null;
  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  let claims;
  try {
    if (!(await crypto.subtle.verify('HMAC', await sessionKey(env.CLOUDFACT_SESSION_SECRET), b64url(parts[1]), enc.encode(parts[0])))) return null;
    claims = JSON.parse(new TextDecoder().decode(b64url(parts[0])));
  } catch {
    return null;
  }
  const now = Math.floor(Date.now() / 1000);
  if (!claims || typeof claims.exp !== 'number' || claims.exp <= now || claims.a !== env.CLOUDFACT_ACCESS_AUD) return null;
  if (typeof claims.e !== 'string' || !allowedEmails(env).includes(claims.e.toLowerCase())) return null;
  const url=new URL(request.url);
  if(ssoPeers(env,url).length) {
    // A valid older cookie can open another site, but can never count as recent verification.
    if(!claims.sid) {
      claims.sid='legacy-'+await sha256(raw);
      claims.authAt=0;
    }
    if(forRevocation)return claims;
    const state=await ssoRegistry(env,url.origin,'sso-valid',{session:claims}).catch(()=>null);
    if(!state?.ok)return null;
  }
  return claims;
}
async function endLinkedSession(request,env,url) {
  if(!ssoPeers(env,url).length)return true;
  const session=await readSession(request,env,true);
  if(!session)return true;
  const result=await ssoRegistry(env,url.origin,'sso-revoke',{session}).catch(()=>null);
  return !!result?.ok;
}
// Reverification replaces the old session everywhere. An old peer cannot sign the user back in after logout.
async function freshSession(request,env,url,email,remember) {
  if(!await endLinkedSession(request,env,url))throw Error('Could not replace session');
  return sessionCookie(env,email,remember);
}
/** Where to go after signing in: a path on this site, never another host and never back into sign-in. */
function safeNext(value) {
  if (value === KEYS_PAGE) return value;
  if (typeof value !== 'string' || value.length > 2048 || value[0] !== '/' || value[1] === '/' || /[\\\u0000-\u001f]/.test(value) || value.startsWith('/.cloudfact/')) return '/';
  return value;
}
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
function langOf(request) {
  return /^pt\b/i.test(request.headers.get('accept-language') || '') ? 'pt' : 'en';
}
const siteOf = (url) => url.host.split('.')[0];
/** The official way in, through Access's own page. */
function officialUrl(next, remember) {
  return LOGIN_PATH + '?' + new URLSearchParams({ remember: remember ? '1' : '', next }).toString();
}
const LOGIN_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; connect-src 'self'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'",
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
};
${PASSKEY_JS}
${SSO_JS}
function loginPage(request, url, env) {
  const lang = langOf(request);
  const peers=url.pathname===KEYS_PAGE+'/confirm'?[]:ssoPeers(env,url);
  const slots = Object.assign({}, TEXT[lang], { lang, site: siteOf(url), peers:peers.join(','),
    checking:lang==='pt'?'Verificando sua sessão…':'Checking your session…' });
  const page = PAGE_HTML.replace('{{passkeySection}}', keyEnabled(env) ? PASSKEY_HTML : '');
  const html = page.replace(/\{\{(\w+)\}\}/g, (_, k) => escapeHtml(slots[k] === undefined ? '' : slots[k]));
  if(!peers.length)return reply(200, html, LOGIN_HEADERS);
  const csp=LOGIN_HEADERS['content-security-policy'].replace("connect-src 'self'","connect-src 'self' "+peers.join(' '));
  return reply(200,html,{...LOGIN_HEADERS,'content-security-policy':csp});
}
const jsonReply = (status, body, headers) => reply(status, JSON.stringify(body), { 'content-type': 'application/json; charset=utf-8', ...headers });
/** The address as the Stash takes it: trimmed, case-folded, and shaped like an address; otherwise null. */
function emailAddress(value) {
  if (typeof value !== 'string') return null;
  const address = value.trim().toLowerCase();
  if (address.length > 254 || !/^[a-z0-9.!#$%&'*+\/=?^_\x60{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/.test(address)) return null;
  return address;
}
function newRequest() {
  return toB64url(crypto.getRandomValues(new Uint8Array(24))); // 32 characters, as secrets.token_urlsafe(24)
}
function newCode() {
  const buf = new Uint32Array(1);
  let n;
  do {
    crypto.getRandomValues(buf);
    n = buf[0];
  } while (n >= 4294000000); // drop the tail so every code is equally likely
  return String(n % 1000000).padStart(6, '0');
}
const codeHash = (request, code) => sha256(request + ':' + code);
const mailReady = (env) => Boolean((env.RESEND_API_KEY || env.CLOUDFACT_MAILER) && env.LOGIN);
async function loginStore(env, body) {
  const stub = env.LOGIN.get(env.LOGIN.idFromName('login'));
  const res = await stub.fetch('https://login/', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
  return res.json();
}
/** Mails the code through Resend; one more try on a server error, a 429 or no network. Never logs the key or the code. */
async function sendCode(env, lang, url, address, code, request) {
  if(env.CLOUDFACT_MAILER){
    try{
      if(await env.CLOUDFACT_MAILER.sendLogin(url.origin,lang,address,code,request))return true;
    }catch{}
    console.log(JSON.stringify({mail:'failed',status:'mail-service'}));
    return false;
  }
  const payload = { from: env.CLOUDFACT_MAIL_FROM || MAIL_FROM, to: [address], ...loginMessage(lang,url.host,code) };
  const headers = { authorization: 'Bearer ' + env.RESEND_API_KEY, 'content-type': 'application/json', 'user-agent': 'Cloudfact-Login/1.0', 'idempotency-key': 'cloudfact-login-' + request };
  let status = 'network';
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, MAIL_RETRY_MS));
    try {
      const res = await fetch(RESEND, { method: 'POST', headers, body: JSON.stringify(payload) });
      status = res.status;
      if (res.ok) {
        console.log(JSON.stringify({ mail: 'sent' }));
        return true;
      }
      if (status < 500 && status !== 429) break;
    } catch {
      status = 'network';
    }
  }
  console.log(JSON.stringify({ mail: 'failed', status }));
  return false;
}
const form = (fields) => ({ method: 'POST', body: new URLSearchParams(fields).toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' }, redirect: 'manual' });
/** Access way: asks Access to mail a code. The nonce that goes with it, or null; one retry, as Access turns away bursts from Workers. */
async function accessAsk(env, url, email, next, remember) {
  const team = 'https://' + env.CLOUDFACT_ACCESS_TEAM;
  const target = team + '/cdn-cgi/access/verify-code/' + url.host + '?' + new URLSearchParams({ kid: env.CLOUDFACT_ACCESS_AUD, redirect_url: officialUrl(next, remember) });
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, REQUEST_RETRY_MS));
    const res = await fetch(target, form({ email, client_id: '', connector_id: '', connector_type: '', redirect_url: '' }));
    const location = res.headers.get('location');
    if (res.status < 300 || res.status > 399 || !location) continue;
    const nonce = new URL(location, team).searchParams.get('nonce');
    if (nonce && /^[A-Za-z0-9_-]{8,256}$/.test(nonce)) return nonce;
  }
  return null;
}
/** Access way: { wrong } for a code it refused; { to } where it sends a code it took; null otherwise. */
async function accessCheck(env, code, nonce) {
  const team = 'https://' + env.CLOUDFACT_ACCESS_TEAM;
  const res = await fetch(team + '/cdn-cgi/access/callback', form({ code, nonce }));
  const location = res.headers.get('location');
  if (res.status < 300 || res.status > 399 || !location) return null;
  const to = new URL(location, team);
  if (to.host === env.CLOUDFACT_ACCESS_TEAM && to.pathname.startsWith('/cdn-cgi/access/login/')) return { wrong: true };
  return { to };
}
/** Per-IP limit on the Access way's routes, when the Worker has the rate-limit binding. */
async function limited(env, request, what) {
  if (!env.SESSION_LIMIT) return false;
  try {
    const { success } = await env.SESSION_LIMIT.limit({ key: what + ':' + (request.headers.get('cf-connecting-ip') || 'unknown') });
    return !success;
  } catch {
    return false;
  }
}
/** POST /.cloudfact/code {email, remember, next} → { ok, request, message } — the same answer for any address. */
async function askCode(request, env, ctx, url, t, lang, payload) {
  const address = emailAddress(payload.email);
  if (!address) return jsonReply(400, { error: t.badEmail });
  const next = safeNext(payload.next);
  const remember = payload.remember !== false;
  if (!mailReady(env)) {
    if (await limited(env, request, 'email')) return jsonReply(429, { error: t.busy });
    let nonce = null;
    try {
      nonce = await accessAsk(env, url, address, next, remember);
    } catch {
      nonce = null;
    }
    if (!nonce) return jsonReply(502, { error: t.accessDown, official: officialUrl(next, remember) });
    const guidance = lang==='pt' ? 'Use o código mais recente nesta aba em até 10 minutos.' : 'Use the newest code in this tab within 10 minutes.';
    return jsonReply(200, { ok: true, request: nonce, message: t.generic + ' ' + guidance });
  }
  const id = newRequest();
  const code = newCode();
  const allowed = allowedEmails(env).includes(address);
  // another address gets an unguessable code, so a wrong guess reads the same for both
  const hash = allowed ? await codeHash(id, code) : hex(crypto.getRandomValues(new Uint8Array(32)));
  const stored = await loginStore(env, { op: 'ask', request: id, hash, addressKey: await sha256(address), address: allowed ? address : null });
  if (stored.error === 'busy') return jsonReply(429, { error: t.busy });
  if (!stored.ok) return jsonReply(500, { error: t.failed });
  if (allowed) {
    const sending = sendCode(env, lang, url, address, code, id);
    if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(sending);
    else await sending;
  }
  return jsonReply(200, { ok: true, request: id, message: t.generic, ttl: CODE_TTL*1000 });
}
/** POST /.cloudfact/enter {request, code, remember, next} → { ok, next } plus the session cookie. */
async function enterCode(request, env, url, t, payload) {
  const code = typeof payload.code === 'string' ? payload.code.replace(/\s/g, '') : '';
  const id = typeof payload.request === 'string' ? payload.request : '';
  const next = safeNext(payload.next);
  const remember = payload.remember !== false;
  if (!mailReady(env)) {
    if (!/^[A-Za-z0-9_-]{8,256}$/.test(id)) return jsonReply(400, { error: t.newCode });
    if (!/^\d{6}$/.test(code)) return jsonReply(400, { error: t.sixDigits });
    if (await limited(env, request, 'code')) return jsonReply(429, { error: t.busy });
    let result = null;
    try {
      result = await accessCheck(env, code, id);
    } catch {
      result = null;
    }
    if (!result) return jsonReply(502, { error: t.accessDown, official: officialUrl(next, remember) });
    if (result.wrong) return jsonReply(400, { error: t.wrong });
    // Access took the code: its token for this app rides in the redirect to /cdn-cgi/access/authorized
    const token = result.to.host === url.host && result.to.pathname === '/cdn-cgi/access/authorized' ? result.to.searchParams.get('token') : null;
    let claims = false;
    try {
      claims = token ? await verifyToken(token, env.CLOUDFACT_ACCESS_TEAM, env.CLOUDFACT_ACCESS_AUD) : false;
    } catch {
      claims = false;
    }
    const who = claims && typeof claims.email === 'string' ? claims.email.toLowerCase() : '';
    if (who && allowedEmails(env).includes(who)) return jsonReply(200, { ok: true, next }, { 'set-cookie': await freshSession(request,env,url,who,remember) });
    return jsonReply(200, { ok: true, next: result.to.toString() }); // not the shape expected: the browser finishes the official way
  }
  if (!/^[A-Za-z0-9_-]{32}$/.test(id)) return jsonReply(400, { error: t.newCode });
  if (!/^\d{6}$/.test(code)) return jsonReply(400, { error: t.sixDigits });
  const result = await loginStore(env, { op: 'enter', request: id, hash: await codeHash(id, code) });
  if (result.error === 'expired') return jsonReply(400, { error: t.expired });
  if (result.error === 'wrong') return jsonReply(400, { error: t.wrong });
  if (result.error === 'wrong-last') return jsonReply(400, { error: t.wrongLast });
  if (!result.ok) return jsonReply(500, { error: t.failed });
  // only an allowed address ever had a code that can be right: the one it was mailed to names the session
  const who = typeof result.address === 'string' ? result.address : '';
  if (!allowedEmails(env).includes(who)) return jsonReply(400, { error: t.expired });
  console.log(JSON.stringify({ login: 'ok' }));
  return jsonReply(200, { ok: true, next }, { 'set-cookie': await freshSession(request,env,url,who,remember) });
}
/**
 * Access mode, before anything else: { response } answers instead of the site; { renew } lets the request
 * through, with a fresh cookie to send back (or null).
 */
async function signIn(request, env, url, ctx) {
  if(url.pathname.startsWith(SSO_PATH))return {response:await ssoRoute(request,env,url)};
  if(url.pathname.startsWith(KEYS_API))return {response:await keyRoute(request,env,url)};
  if (url.pathname === LOGIN_PATH) {
    // Cloudflare Access guards this one path: a request only gets here signed in, with its token
    let claims = false;
    try {
      claims = await verifyAccess(request, env.CLOUDFACT_ACCESS_TEAM, env.CLOUDFACT_ACCESS_AUD);
    } catch {
      claims = false;
    }
    const email = claims && typeof claims.email === 'string' ? claims.email.toLowerCase() : '';
    if (!email || !allowedEmails(env).includes(email))
      return { response: reply(403, 'cloudfact: Cloudflare Access did not vouch for an allowed email on this request.', { 'content-type': 'text/plain' }) };
    if (!env.CLOUDFACT_SESSION_SECRET) return { response: reply(503, 'cloudfact: sign-in is not configured for this site yet', { 'content-type': 'text/plain' }) };
    const remember = url.searchParams.get('remember') === '1';
    return { response: reply(303, null, { location: safeNext(url.searchParams.get('next')), 'set-cookie': await freshSession(request,env,url,email,remember) }) };
  }
  if (url.pathname === LOGOUT_PATH) {
    if(!await endLinkedSession(request,env,url))return {response:reply(503,'Could not sign out. Try again.')};
    return { response: reply(303, null, { location: '/', 'set-cookie': SESSION_COOKIE + '=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0' }) };
  }
  if (url.pathname === ASK_PATH || url.pathname === ENTER_PATH) {
    const lang = langOf(request);
    const t = TEXT[lang];
    if (request.method !== 'POST') return { response: jsonReply(405, { error: t.invalid }, { allow: 'POST' }) };
    const origin = request.headers.get('origin');
    if ((origin && origin !== 'https://' + url.host) || !(request.headers.get('content-type') || '').startsWith('application/json'))
      return { response: jsonReply(403, { error: t.refused }) };
    if (!env.CLOUDFACT_SESSION_SECRET) return { response: jsonReply(503, { error: t.notReady }) };
    let payload;
    try {
      const text = await request.text();
      if (!text || text.length > 4096) throw new Error('size');
      payload = JSON.parse(text);
    } catch {
      return { response: jsonReply(400, { error: t.invalid }) };
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return { response: jsonReply(400, { error: t.invalid }) };
    try {
      if (url.pathname === ASK_PATH) return { response: await askCode(request, env, ctx, url, t, lang, payload) };
      return { response: await enterCode(request, env, url, t, payload) };
    } catch {
      console.log(JSON.stringify({ error: 'unexpected' })); // never the exception: it may carry the Resend key
      return { response: jsonReply(500, { error: t.failed }) };
    }
  }
  const session = await readSession(request, env);
  if (url.pathname === KEYS_PAGE || url.pathname === KEYS_PAGE + '/confirm') {
    if(!keyEnabled(env))return {response:reply(404,null)};
    if(request.method!=='GET')return {response:reply(405,null,{allow:'GET'})};
    if(!session||url.pathname!==KEYS_PAGE)return {response:loginPage(request,url,env)};
    return {response:keyPage(request,url,session)};
  }
  if (session) {
    const stale = session.r === 1 && Math.floor(Date.now() / 1000) - session.iat > RENEW_AFTER;
    return { renew: stale ? await sessionCookie(env, session.e, true, session) : null };
  }
  if (request.method === 'GET' && (request.headers.get('accept') || '').includes('text/html')) return { response: loginPage(request, url, env) };
  return { response: reply(401, 'cloudfact: not signed in. Open https://' + url.host + '/ to sign in.', { 'content-type': 'text/plain' }) };
}
`;

// src/backends/workers/login-store-js.ts
var LOGIN_STORE_JS = String.raw`
// --- email-code sign-in state: one Durable Object per site ---
const CODE_TTL = 600; // seconds
const CODE_TRIES = 5;
const ADDRESS_LIMITS = [[900, 5], [86400, 30]]; // codes asked for one address: 5 per 15 min, 30 per day
const ANYONE_LIMIT = [900, 60];
function sameHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
export class CloudfactLogin {
  constructor(state) {
    this.storage = state.storage;
  }
  async fetch(request) {
    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: 'invalid' }, { status: 400 });
    }
    const now = Date.now() / 1000;
    if (body.op === 'ask') return Response.json(await this.ask(body, now));
    if (body.op === 'enter') return Response.json(await this.enter(body, now));
    return Response.json({ error: 'invalid' }, { status: 400 });
  }
  /** { ok } after storing the code's hash, or { error: 'busy' } past a limit (nothing stored then). */
  async ask({ request, hash, addressKey, address }, now) {
    for (const [key, row] of await this.storage.list({ prefix: 'code:' })) if (row.expires < now) await this.storage.delete(key);
    for (const [key, times] of await this.storage.list({ prefix: 'asks:' }))
      if (!times.some((at) => at >= now - 86400)) await this.storage.delete(key);
    const anyone = ((await this.storage.get('asks:anyone')) || []).filter((at) => at > now - ANYONE_LIMIT[0]);
    const mine = ((await this.storage.get('asks:' + addressKey)) || []).filter((at) => at > now - 86400);
    const seen = (list, window) => list.filter((at) => at > now - window).length;
    if (anyone.length >= ANYONE_LIMIT[1] || ADDRESS_LIMITS.some(([w, n]) => seen(mine, w) >= n)) {
      await this.storage.put('asks:anyone', anyone);
      await this.storage.put('asks:' + addressKey, mine);
      return { error: 'busy' };
    }
    anyone.push(now);
    mine.push(now);
    await this.storage.put('asks:anyone', anyone);
    await this.storage.put('asks:' + addressKey, mine);
    await this.storage.put('code:' + request, { hash, address: address || null, attempts: 0, expires: now + CODE_TTL });
    return { ok: true };
  }
  /** { ok, address } for the right code (then gone), { error: 'expired' | 'wrong' | 'wrong-last' } otherwise. */
  async enter({ request, hash }, now) {
    const key = 'code:' + request;
    const row = await this.storage.get(key);
    if (!row || row.expires <= now || row.attempts >= CODE_TRIES) return { error: 'expired' };
    if (!sameHex(hash, row.hash)) {
      row.attempts += 1;
      await this.storage.put(key, row);
      return { error: row.attempts >= CODE_TRIES ? 'wrong-last' : 'wrong' };
    }
    await this.storage.delete(key);
    return { ok: true, address: row.address };
  }
}
`;

// src/backends/workers/store-js.ts
var STORE_JS = String.raw`
// --- shared store (deploy --store): one Durable Object per site ---
const STORE_MAX_KEY = 200;
const STORE_MAX_VALUE = 32 * 1024;
const STORE_MAX_ITEMS = 2000;
const storeJson = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
export class CloudfactStore {
  constructor(state) {
    this.storage = state.storage;
  }
  async fetch(request) {
    const url = new URL(request.url);
    const k = url.searchParams.get('k');
    if (request.method === 'GET') {
      const prefix = url.searchParams.get('prefix') || '';
      const items = [];
      for (const [key, row] of await this.storage.list({ prefix: 'i:' + prefix })) items.push({ k: key.slice(2), v: row.v, at: row.at });
      return storeJson(200, { items });
    }
    if (typeof k !== 'string' || !k || k.length > STORE_MAX_KEY) return storeJson(400, { error: 'bad_key' });
    if (request.method === 'DELETE') return storeJson(200, { k, deleted: await this.storage.delete('i:' + k) });
    if (request.method === 'PUT') {
      const text = await request.text();
      if (text.length > STORE_MAX_VALUE) return storeJson(413, { error: 'too_large' });
      let body;
      try {
        body = JSON.parse(text);
      } catch {
        return storeJson(400, { error: 'bad_json' });
      }
      if (!body || typeof body !== 'object' || !('v' in body)) return storeJson(400, { error: 'bad_json' });
      if ((await this.storage.get('i:' + k)) === undefined) {
        const count = (await this.storage.list({ prefix: 'i:' })).size;
        if (count >= STORE_MAX_ITEMS) return storeJson(507, { error: 'full' });
      }
      const at = Date.now();
      await this.storage.put('i:' + k, { v: body.v, at });
      return storeJson(200, { k, at });
    }
    return storeJson(405, { error: 'method' });
  }
}
/** The /.cloudfact/store route, for a visitor already through the gate. */
async function storeRoute(request, env, url) {
  if (env.CLOUDFACT_STORE !== '1' || !env.STORE) return storeJson(404, { error: 'no_store' });
  if (request.method !== 'GET') {
    const origin = request.headers.get('origin');
    if (origin && origin !== url.origin) return storeJson(403, { error: 'origin' });
    if (request.method === 'PUT' && !(request.headers.get('content-type') || '').toLowerCase().startsWith('application/json'))
      return storeJson(415, { error: 'json_only' });
  }
  const stub = env.STORE.get(env.STORE.idFromName('store'));
  return stub.fetch('https://store' + url.pathname + url.search, { method: request.method, headers: { 'content-type': 'application/json' }, body: request.method === 'PUT' ? await request.text() : undefined });
}
`;

// src/backends/workers/gate-worker.ts
var WORKER_SOURCE = `// generated by cloudfact \u2014 gate worker
const COOKIE = 'cloudfact_access';
const GATE_HTML = ${JSON.stringify(GATE_HTML)};
${ACCESS_JS}
${SESSION_JS}
${LOGIN_STORE_JS}
${STORE_JS}
${CONTROL_JS}
function timingEqual(a, b) {
  const x = enc.encode(a), y = enc.encode(b);
  if (x.byteLength !== y.byteLength) return false;
  return crypto.subtle.timingSafeEqual(x, y);
}
function cookieValue(request) {
  for (const part of (request.headers.get('cookie') || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return v.join('=');
  }
  return null;
}

export default {
  async fetch(request, env, ctx) {
    if (env.CLOUDFACT_ACCESS === '1') {
      if (!env.CLOUDFACT_ACCESS_AUD || !env.CLOUDFACT_ACCESS_TEAM) return reply(503, 'cloudfact: Cloudflare Access not configured for this site yet', { 'content-type': 'text/plain' });
      const url = new URL(request.url);
      const gate = await signIn(request, env, url, ctx);
      if (gate.response) return gate.response;
      if (url.pathname === '/.cloudfact/store') return storeRoute(request, env, url);
      if (url.pathname.startsWith('/.cloudfact/')) return control(request, env, url);
      const res = await env.ASSETS.fetch(request);
      const out = new Response(res.body, res);
      out.headers.set('cache-control', 'private, no-cache');
      out.headers.set('x-robots-tag', 'noindex, nofollow');
      if (gate.renew) out.headers.append('set-cookie', gate.renew);
      if (keyEnabled(env) && env.CLOUDFACT_CONTROL === '1' && (url.pathname==='/' || url.pathname==='/index.html')
          && out.headers.get('content-type')?.includes('text/html')) {
        return new HTMLRewriter().on('header .tools', {element(element) {
          element.append('<a href="/.cloudfact/passkeys" class="mini" style="text-decoration:none;white-space:nowrap">Passkeys</a>', {html:true});
        }}).transform(out);
      }
      return out;
    }
    const key = env.CLOUDFACT_KEY;
    if (!key) return reply(503, 'cloudfact: key not configured', { 'content-type': 'text/plain' });
    const expired = env.CLOUDFACT_KEY_EXPIRES ? Date.parse(env.CLOUDFACT_KEY_EXPIRES) <= Date.now() : false;
    const url = new URL(request.url);
    if (url.pathname === '/api/session' && request.method === 'POST') {
      const ip = request.headers.get('cf-connecting-ip') || 'unknown';
      if (env.SESSION_LIMIT) {
        try {
          const { success } = await env.SESSION_LIMIT.limit({ key: ip });
          if (!success) return reply(429, '{"error":"rate_limited"}', { 'content-type': 'application/json', 'retry-after': '60' });
        } catch {}
      }
      const auth = request.headers.get('authorization') || '';
      const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
      if (expired) return reply(401, '{"error":"expired"}', { 'content-type': 'application/json' });
      if (!timingEqual(token, key)) return reply(401, '{"error":"invalid"}', { 'content-type': 'application/json' });
      return reply(204, null, { 'set-cookie': COOKIE + '=' + key + '; Path=/; HttpOnly; Secure; SameSite=Lax' });
    }
    const value = cookieValue(request);
    const ok = !expired && value !== null && timingEqual(value, key);
    if (!ok) {
      if (url.pathname === '/.cloudfact/store') return reply(401, '{"error":"no_session"}', { 'content-type': 'application/json' });
      return reply(200, GATE_HTML, { 'content-type': 'text/html; charset=utf-8' });
    }
    if (url.pathname === '/.cloudfact/store') return storeRoute(request, env, url);
    const res = await env.ASSETS.fetch(request);
    const out = new Response(res.body, res);
    out.headers.set('cache-control', 'private, no-cache');
    out.headers.set('x-robots-tag', 'noindex, nofollow');
    return out;
  },
};
`;

// src/backends/workers/account.ts
import fs5 from "fs";
import path4 from "path";

// src/backends/workers/proxy-worker.ts
var PROXY_WORKER_SOURCE = `// generated by cloudfact \u2014 access proxy worker
${ACCESS_JS}
${SESSION_JS}
${LOGIN_STORE_JS}
const ORIGIN_COOKIE = 'cloudfact_access';
const HOP_BY_HOP = ['connection', 'keep-alive', 'transfer-encoding', 'te', 'trailer', 'proxy-authorization', 'proxy-authenticate'];

export default {
  async fetch(request, env, ctx) {
    if (env.CLOUDFACT_ACCESS !== '1' || !env.CLOUDFACT_ACCESS_AUD || !env.CLOUDFACT_ACCESS_TEAM) {
      return reply(503, 'cloudfact: Cloudflare Access is not configured for this app yet', { 'content-type': 'text/plain' });
    }
    const url = new URL(request.url);
    const gate = await signIn(request, env, url, ctx);
    if (gate.response) return gate.response;
    if (!env.CLOUDFACT_ORIGIN) {
      return reply(503, 'cloudfact: the machine serving this app has no tunnel right now; it should reconnect on its own', {
        'content-type': 'text/plain',
      });
    }
    const target = new URL(url.pathname + url.search, env.CLOUDFACT_ORIGIN);
    const headers = new Headers(request.headers);
    for (const h of HOP_BY_HOP) headers.delete(h);
    headers.delete('cf-access-jwt-assertion');
    headers.delete('cookie');
    if (env.CLOUDFACT_ORIGIN_KEY) headers.set('cookie', ORIGIN_COOKIE + '=' + env.CLOUDFACT_ORIGIN_KEY);
    headers.set('x-forwarded-host', url.host);
    headers.set('x-forwarded-proto', 'https');
    const init = { method: request.method, headers, redirect: 'manual' };
    if (request.method !== 'GET' && request.method !== 'HEAD') init.body = request.body;
    let res;
    try {
      res = await fetch(target.toString(), init);
    } catch (e) {
      return reply(502, 'cloudfact: the machine serving this app did not answer (' + e + ')', { 'content-type': 'text/plain' });
    }
    if (res.webSocket) return new Response(null, { status: 101, webSocket: res.webSocket });
    const out = new Response(res.body, res);
    out.headers.set('cache-control', 'private, no-cache');
    out.headers.set('x-robots-tag', 'noindex, nofollow');
    if (gate.renew) out.headers.append('set-cookie', gate.renew);
    return out;
  },
};
`;

// src/services/access.ts
import fs6 from "fs";
import path5 from "path";
function accessVars(app) {
  return [
    "--var",
    "CLOUDFACT_ACCESS:1",
    "--var",
    `CLOUDFACT_ACCESS_AUD:${app.aud}`,
    "--var",
    `CLOUDFACT_ACCESS_TEAM:${app.teamDomain}`,
    "--var",
    `CLOUDFACT_ACCESS_EMAILS:${app.emails.join(",")}`,
    ...app.passkeys ? ["--var", "CLOUDFACT_PASSKEYS:1"] : []
  ];
}

// src/backends/workers/index.ts
function refreshAccessProxyOrigin(name2, origin) {
  const dir2 = deployDir(name2);
  const config = path6.join(dir2, "worker", "wrangler.jsonc");
  const s = readState(name2);
  if (!fs7.existsSync(config) || !s?.access) return;
  const r = runWrangler(["deploy", "--config", config, ...accessVars(s.access), "--var", `CLOUDFACT_ORIGIN:${origin}`], {
    cwd: path6.join(dir2, "worker"),
    logFile: path6.join(dir2, "wrangler.log")
  });
  if (r.status !== 0) throw new Error(`wrangler deploy failed:
${r.text.slice(-800)}`);
}

// src/backends/tunnel/power.ts
var POWER_PATH = "/.cloudfact/power";
var MAX_BODY = 1024;
function send(res, code, body, type) {
  const buf = Buffer.from(body);
  res.writeHead(code, {
    "Content-Type": type,
    "Content-Length": buf.length,
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow"
  });
  res.end(buf);
}
var json = (res, code, body) => send(res, code, JSON.stringify(body), "application/json");
function createPowerSwitch(opts) {
  const log2 = opts.log ?? (() => {
  });
  const control = (req, res, key) => {
    const auth = req.headers.authorization ?? "";
    if (!timingEqual(auth.startsWith("Bearer ") ? auth.slice(7) : "", key)) {
      log2(`power: refused a request without the control key from ${clientIp(req)}`);
      return json(res, 401, { error: "unauthorized" });
    }
    if (req.method === "GET") return json(res, 200, { on: !opts.get().off });
    if (req.method !== "POST") return json(res, 405, { error: "method_not_allowed" });
    let body = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > MAX_BODY) req.destroy();
    });
    req.on("end", () => {
      let on;
      try {
        on = JSON.parse(body).on;
      } catch {
        on = void 0;
      }
      if (typeof on !== "boolean") return json(res, 400, { error: "bad_request" });
      opts.set(!on);
      log2(`power: turned ${on ? "on" : "off"} from ${clientIp(req)}`);
      json(res, 200, { on });
    });
  };
  return {
    handle(req, res) {
      const { off, controlKey } = opts.get();
      if (controlKey && new URL(req.url ?? "/", "http://localhost").pathname === POWER_PATH) {
        control(req, res, controlKey);
        return true;
      }
      if (!off) return false;
      send(res, 503, OFF_HTML, "text/html; charset=utf-8");
      return true;
    },
    isOff: () => opts.get().off
  };
}

// src/backends/tunnel/proxy.ts
import http from "http";
import net from "net";
var HOP_BY_HOP = /* @__PURE__ */ new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade"
]);
function createProxy(opts) {
  const host = opts.targetHost ?? "127.0.0.1";
  const port = opts.targetPort;
  const gate2 = opts.gate ?? staticGate(opts.key);
  const handler = (req, res) => {
    if (gate2.handle(req, res)) return;
    const headers = {};
    for (const [k, v] of Object.entries(req.headers))
      if (!HOP_BY_HOP.has(k) && !k.startsWith("x-forwarded-") && k !== "x-real-ip") headers[k] = v;
    const ip = clientIp(req);
    headers["x-forwarded-proto"] = "https";
    headers["x-forwarded-host"] = req.headers.host;
    headers["x-forwarded-for"] = ip;
    headers["x-real-ip"] = ip;
    const upstream = http.request({ host, port, method: req.method, path: req.url, headers }, (up) => {
      res.writeHead(up.statusCode ?? 502, up.headers);
      up.pipe(res);
    });
    upstream.on("error", () => {
      if (!res.headersSent) res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
      res.end(`cloudfact: upstream ${host}:${port} is not reachable`);
    });
    req.pipe(upstream);
  };
  const upgrade = (req, socket, head) => {
    if (!gate2.authorized(req)) {
      socket.end("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
      return;
    }
    const target = net.connect(port, host, () => {
      const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
      for (let i = 0; i < req.rawHeaders.length; i += 2) lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
      target.write(lines.join("\r\n") + "\r\n\r\n");
      if (head.length) target.write(head);
      socket.pipe(target).pipe(socket);
    });
    const drop = () => {
      socket.destroy();
      target.destroy();
    };
    target.on("error", drop);
    socket.on("error", drop);
  };
  return { handler, upgrade };
}

// src/backends/tunnel/static-server.ts
import fs8 from "fs";
import path7 from "path";
var MIME = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf",
  ".wasm": "application/wasm",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".vtt": "text/vtt; charset=utf-8",
  ".zip": "application/zip"
};
var BASE_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-cache"
};
function send2(res, code, body, headers = {}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
  res.writeHead(code, { ...BASE_HEADERS, "Content-Length": buf.length, ...headers });
  res.end(buf);
}
var escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function listing(urlPath, absDir) {
  const entries = fs8.readdirSync(absDir, { withFileTypes: true }).filter((e) => !e.name.startsWith(".")).sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));
  const rows = entries.map((e) => {
    const suffix = e.isDirectory() ? "/" : "";
    return `<li><a href="${escapeHtml(encodeURIComponent(e.name))}${suffix}">${escapeHtml(e.name + suffix)}</a></li>`;
  }).join("");
  const up = urlPath !== "/" ? '<li><a href="../">../</a></li>' : "";
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${escapeHtml(urlPath)}</title>
<style>body{font:15px system-ui;margin:2rem;color:#222}li{margin:.25rem 0}</style>
<body><h1>${escapeHtml(urlPath)}</h1><ul>${up}${rows}</ul></body></html>`;
}
function safeResolve(root, urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes("\0")) return null;
  const parts = decoded.split("/").filter(Boolean);
  if (parts.some((p) => p === ".." || p.startsWith("."))) return null;
  const abs = path7.resolve(root, ...parts);
  if (abs !== root && !abs.startsWith(root + path7.sep)) return null;
  return abs;
}
function createStaticHandler(opts) {
  const root = opts.root ? path7.resolve(opts.root) : null;
  const file = opts.file ? path7.resolve(opts.file) : null;
  const gate2 = opts.gate ?? staticGate(opts.key, opts.cookieName);
  return (req, res) => {
    const method = req.method ?? "GET";
    const url = new URL(req.url ?? "/", "http://localhost");
    if (gate2.handle(req, res)) return;
    if (method !== "GET" && method !== "HEAD") return send2(res, 405, "method not allowed");
    let abs;
    if (opts.mode === "file") {
      const allowed = /* @__PURE__ */ new Set(["/", "/index.html", `/${path7.basename(file ?? "")}`]);
      if (!allowed.has(url.pathname)) return send2(res, 404, "not found");
      abs = file;
    } else {
      abs = root ? safeResolve(root, url.pathname) : null;
    }
    if (!abs) return send2(res, 404, "not found");
    let stat;
    try {
      stat = fs8.statSync(abs);
    } catch {
      return send2(res, 404, "not found");
    }
    if (stat.isDirectory()) {
      if (!url.pathname.endsWith("/")) return send2(res, 301, "", { Location: `${url.pathname}/${url.search}` });
      const index = path7.join(abs, "index.html");
      if (fs8.existsSync(index)) {
        abs = index;
        stat = fs8.statSync(index);
      } else {
        return send2(res, 200, listing(url.pathname, abs), { "Content-Type": "text/html; charset=utf-8" });
      }
    }
    const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304, { ...BASE_HEADERS, ETag: etag });
      return res.end();
    }
    res.writeHead(200, {
      ...BASE_HEADERS,
      "Content-Type": MIME[path7.extname(abs).toLowerCase()] ?? "application/octet-stream",
      "Content-Length": stat.size,
      ETag: etag,
      "Last-Modified": stat.mtime.toUTCString()
    });
    if (method === "HEAD") return res.end();
    fs8.createReadStream(abs).on("error", () => res.destroy()).pipe(res);
  };
}

// src/backends/tunnel/host.ts
var TUNNEL_URL = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/;
var name = process.argv[2];
if (!name) {
  log.ts("usage: host.js <name>");
  process.exit(2);
}
var loaded = readState(name);
if (!loaded) {
  log.ts("no state.json for", name);
  process.exit(2);
}
var initial = loaded;
var dir = deployDir(name);
var stopping = false;
var tunnel = null;
var ssh = null;
var restarts = 0;
var sshRestarts = 0;
var live = { at: 0, key: null, expiresAt: null, off: false, controlKey: null };
var sockets = /* @__PURE__ */ new Set();
function current(force = false) {
  if (!force && Date.now() - live.at <= 1e3) return live;
  const s = readState(name);
  const wasOff = live.off;
  live = {
    at: Date.now(),
    key: s?.key ?? null,
    expiresAt: s?.keyExpiresAt ?? null,
    off: Boolean(s?.off),
    controlKey: s?.controlKey ?? null
  };
  if (live.off && !wasOff) for (const socket of sockets) socket.destroy();
  return live;
}
var gate = createGate({ getKey: () => current(), log: (m) => log.ts(m) });
var power = createPowerSwitch({
  get: () => current(),
  set: (off) => {
    patchState(name, { off });
    current(true);
  },
  log: (m) => log.ts(m)
});
var guarded = (handler) => (req, res) => {
  if (!power.handle(req, res)) handler(req, res);
};
async function main() {
  let server;
  if (initial.mode === "proxy") {
    let targetPort = initial.targetPort;
    if (initial.ssh) {
      targetPort = await freePort();
      patchState(name, { forwardPort: targetPort });
      startSshForward(targetPort);
    }
    const proxy = createProxy({ targetPort, gate });
    server = http2.createServer(guarded(proxy.handler));
    server.on("upgrade", (req, socket, head) => {
      if (power.isOff()) {
        socket.end("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n");
        return;
      }
      sockets.add(socket);
      socket.once("close", () => sockets.delete(socket));
      proxy.upgrade(req, socket, head);
    });
  } else {
    server = http2.createServer(guarded(createStaticHandler({ mode: initial.mode, root: initial.root, file: initial.file, gate })));
  }
  server.keepAliveTimeout = 65e3;
  server.listen(0, "127.0.0.1", () => {
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    patchState(name, { hostPid: process.pid, port, status: "starting", local: `http://127.0.0.1:${port}` });
    log.ts("local server on port", port);
    startTunnel(port);
  });
  process.on("SIGTERM", () => shutdown(server));
  process.on("SIGINT", () => shutdown(server));
}
function freePort() {
  return new Promise((resolve, reject) => {
    const probe = http2.createServer();
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address ? address.port : 0;
      probe.close(() => resolve(port));
    });
    probe.on("error", reject);
  });
}
function startSshForward(localPort) {
  if (stopping || !initial.ssh) return;
  const { destination, port, identity, strictHostKey } = initial.ssh;
  const args = [
    "-N",
    "-o",
    "ExitOnForwardFailure=yes",
    "-o",
    "ServerAliveInterval=30",
    "-o",
    "ServerAliveCountMax=3",
    "-o",
    "BatchMode=yes",
    "-o",
    `StrictHostKeyChecking=${strictHostKey ? "yes" : "accept-new"}`,
    "-L",
    `127.0.0.1:${localPort}:127.0.0.1:${initial.targetPort}`
  ];
  if (port) args.push("-p", String(port));
  if (identity) args.push("-i", identity);
  args.push(destination);
  const logFd = fs9.openSync(path8.join(dir, "ssh.log"), "a");
  ssh = spawn("ssh", args, { stdio: ["ignore", logFd, logFd], windowsHide: true });
  fs9.closeSync(logFd);
  patchState(name, { sshPid: ssh.pid ?? null });
  log.ts(`ssh forward 127.0.0.1:${localPort} \u2192 ${destination}:${initial.targetPort}`);
  ssh.on("exit", (code, signal) => {
    ssh = null;
    if (stopping) return;
    sshRestarts += 1;
    const delay = Math.min(3e4, 2e3 * sshRestarts);
    log.ts(`ssh exited (code=${code} sig=${signal}); reconnecting in ${delay / 1e3}s`);
    patchState(name, { sshPid: null, error: `ssh forward down (exit ${code}); reconnecting` });
    setTimeout(() => startSshForward(localPort), delay);
  });
}
function startTunnel(port) {
  if (stopping) return;
  const bin = findCloudflared(readConfig());
  if (!bin) {
    patchState(name, { status: "error", error: "cloudflared not found" });
    return;
  }
  const logFd = fs9.openSync(path8.join(dir, "tunnel.log"), "a");
  tunnel = spawn(bin, ["tunnel", "--url", `http://127.0.0.1:${port}`, "--no-autoupdate", "--protocol", "http2"], {
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true
  });
  const proxiedDeploy = Boolean(readState(name)?.access);
  patchState(name, {
    tunnelPid: tunnel.pid ?? null,
    ...proxiedDeploy ? { tunnelUrl: null } : { url: null, privateUrl: null },
    status: "starting"
  });
  let found = false;
  const scan = (chunk) => {
    fs9.writeSync(logFd, chunk);
    if (found) return;
    const match = chunk.toString().match(TUNNEL_URL);
    if (!match) return;
    found = true;
    const url = match[0];
    const st = readState(name);
    const proxied = Boolean(st?.access);
    patchState(name, {
      tunnelUrl: url,
      url: proxied ? st?.url ?? null : url,
      privateUrl: proxied ? null : st?.key ? `${url}/#key=${st.key}` : null,
      status: "running",
      error: null,
      urlAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    log.ts("tunnel ready:", url);
    if (proxied) {
      try {
        refreshAccessProxyOrigin(name, url);
        log.ts("access proxy origin updated to", url);
      } catch (e) {
        log.ts("could not update the access proxy origin:", String(e));
        patchState(name, { error: `access proxy origin not updated: ${String(e)}` });
      }
    }
  };
  tunnel.stdout?.on("data", scan);
  tunnel.stderr?.on("data", scan);
  tunnel.on("exit", (code, signal) => {
    fs9.closeSync(logFd);
    tunnel = null;
    if (stopping) return;
    restarts += 1;
    const delay = Math.min(3e4, 2e3 * restarts);
    log.ts(`cloudflared exited (code=${code} sig=${signal}); restarting in ${delay / 1e3}s`);
    patchState(name, {
      status: "reconnecting",
      ...proxiedDeploy ? { tunnelUrl: null } : { url: null, privateUrl: null },
      tunnelPid: null,
      restarts
    });
    setTimeout(() => startTunnel(port), delay);
  });
}
function shutdown(server) {
  if (stopping) return;
  stopping = true;
  log.ts("shutting down");
  patchState(name, {
    status: "stopped",
    url: null,
    privateUrl: null,
    hostPid: null,
    tunnelPid: null,
    sshPid: null,
    stoppedAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  tunnel?.kill("SIGTERM");
  ssh?.kill("SIGTERM");
  server.close();
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on("uncaughtException", (err) => {
  log.ts("error", err);
  patchState(name, { status: "error", error: String(err) });
});
void main();
