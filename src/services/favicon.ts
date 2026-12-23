import fs from 'node:fs';
import path from 'node:path';
import { HOME, readConfig } from '../config.js';
import { credentials } from './wrangler.js';

const prefix = 'data:image/png;base64,';
const filename = 'cloudfact-favicon.mjs';
const safeName = /^[a-z0-9][a-z0-9-]{0,63}$/;
// Only the rasterized 64px drawing may cross from the browser into the HTML.
export function validIcon(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 30000 || !value.startsWith(prefix)) return false;
  const payload = value.slice(prefix.length);
  if (!/^[a-zA-Z0-9+/]+={0,2}$/.test(payload)) return false;
  const png = Buffer.from(payload, 'base64');
  return (
    png.length >= 45 &&
    png.toString('base64') === payload &&
    png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
    png.readUInt32BE(8) === 13 &&
    png.toString('ascii', 12, 16) === 'IHDR' &&
    png.readUInt32BE(16) === 64 &&
    png.readUInt32BE(20) === 64 &&
    png.toString('ascii', png.length - 8, png.length - 4) === 'IEND'
  );
}
function directory(home: string) {
  return path.join(home, 'catalog-icons', 'selected');
}
export function selectedIcon(name: string, home = HOME) {
  if (!safeName.test(name)) return;
  const file = path.join(directory(home), name + '.png');
  if (!fs.existsSync(file)) return;
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.size > 22500) return;
  const uri = prefix + fs.readFileSync(file).toString('base64');
  if (validIcon(uri)) return uri;
}
export function selectedIcons(home = HOME) {
  const result: Record<string, string> = Object.create(null);
  if (fs.existsSync(directory(home)))
    for (const f of fs.readdirSync(directory(home))) {
      if (!f.endsWith('.png')) continue;
      const name = f.slice(0, -4),
        icon = selectedIcon(name, home);
      if (icon) result[name] = icon;
    }
  return result;
}
export function faviconModule(entry: string, icon: string) {
  if (!/^(worker|index)\.m?js$/.test(entry) || !validIcon(icon)) throw Error('Unsupported icon');
  // The login screen has no private cache directive. It must keep the CloudFacts identity.
  return [
    'import app from "./' + entry + '";',
    'export * from "./' + entry + '";',
    'export default {...app,async fetch(request,env,ctx){',
    'const res=await app.fetch(request,env,ctx);',
    'if(request.method!=="GET"||res.status!==200||!res.headers.get("content-type")?.toLowerCase().startsWith("text/html")||!res.headers.get("cache-control")?.includes("private")||new URL(request.url).pathname.startsWith("/.cloudfact/"))return res;',
    'const out=new Response(res.body,res);',
    'for(const k of ["etag","last-modified","content-length","content-digest"])out.headers.delete(k);',
    'out.headers.set("cache-control","private, no-store");',
    'return new HTMLRewriter().on("link[rel~=icon]",{element(link){link.remove()}})',
    '.on("head",{element(head){head.append(' +
      JSON.stringify('<link rel="icon" type="image/png" sizes="64x64" href="' + icon + '">') +
      ',{html:true})}}).transform(out);',
    '}};',
  ].join('\n');
}
type Binding = { type: string; name: string };
type Settings = { tags: string[]; bindings: Binding[]; compatibility_date: string; compatibility_flags?: string[] };
type Version = { id: string; resources?: { bindings?: Binding[] } };
type Target = { version_id: string; percentage: number };
const names = (bindings: Binding[]) =>
  bindings
    .map((b) => b.name + '=' + b.type)
    .sort()
    .join('|');
type Call = (route: string, body?: FormData | string) => Promise<Response>;
async function json<T>(call: Call, route: string, body?: FormData | string): Promise<T> {
  const response = await call(route, body);
  if (!response.ok) throw Error('Cloudflare request failed');
  const data = (await response.json()) as { success: boolean; result: T };
  if (!data.success || !data.result) throw Error('Cloudflare rejected the request');
  return data.result;
}
async function active(call: Call) {
  const { deployments } = await json<{ deployments: { versions: Target[] }[] }>(call, '/deployments');
  const list = deployments[0]?.versions;
  if (list?.length !== 1 || list[0].percentage !== 100 || !list[0].version_id) throw Error('Deployment in progress');
  return list[0].version_id;
}
async function latest(call: Call) {
  const { items } = await json<{ items: Version[] }>(call, '/versions');
  return items[0]?.id;
}
// Keep the already deployed modules and their bindings. No app code, secrets or HTML assets touch disk.
export async function publishIcon(call: Call, icon: string | null) {
  if (icon !== null && !validIcon(icon)) throw Error('Unsupported icon');
  const [before, current, settings] = await Promise.all([active(call), latest(call), json<Settings>(call, '/settings')]);
  if (
    !current ||
    before !== current ||
    !settings.tags?.includes('cloudfact') ||
    settings.tags.includes('cloudfact:catalog') ||
    settings.bindings.some((b) => b.name === 'CLOUDFACT_CONTROL' || b.name === 'CLOUDFACT_API_TOKEN') ||
    !settings.bindings.some((b) => b.name === 'CLOUDFACT_KEY' || b.name === 'CLOUDFACT_SESSION_SECRET')
  )
    throw Error('Unsupported deployment');
  const res = await call('/content/v2');
  if (!res.ok) throw Error('Missing module');
  const entry = res.headers.get('cf-entrypoint');
  const form = await res.formData();
  const files = [...form.keys()].filter((f) => f !== filename);
  if (files.length !== 1 || !/^(worker|index)\.m?js$/.test(files[0]) || form.getAll(filename).length > 1) throw Error('Unexpected modules');
  const original = files[0],
    module = form.get(original);
  if (typeof module === 'string' || !module || module.type !== 'application/javascript+module') throw Error('Unsupported module');
  if (form.has(filename)) {
    const wrapper = form.get(filename);
    if (
      entry !== filename ||
      !wrapper ||
      typeof wrapper === 'string' ||
      !(await wrapper.text()).startsWith('import app from "./' + original + '";')
    )
      throw Error('Unexpected entry point');
    form.delete(filename);
  } else {
    if (entry !== original) throw Error('Unexpected entry point');
    if (!icon) return;
  }
  const types = [...new Set(settings.bindings.map((b) => b.type))];
  const metadata = {
    main_module: icon ? filename : original,
    compatibility_date: settings.compatibility_date,
    compatibility_flags: settings.compatibility_flags || [],
    keep_bindings: types,
    ...(types.includes('assets') ? { keep_assets: true } : {}),
    annotations: { 'workers/message': icon ? 'Set Cloudfact favicon' : 'Restore project favicon' },
  };
  form.set('metadata', JSON.stringify(metadata));
  if (icon) form.set(filename, new Blob([faviconModule(original, icon)], { type: 'application/javascript+module' }), filename);
  if ((await latest(call)) !== before) throw Error('Deployment changed');
  const next = await json<Version>(call, '/versions', form);
  if (!next.id) throw Error('No version');
  const checked = await json<Version>(call, '/versions/' + encodeURIComponent(next.id));
  if (!checked.resources?.bindings || names(checked.resources.bindings) !== names(settings.bindings)) throw Error('Bindings changed');
  const [stillLive, newest] = await Promise.all([active(call), latest(call)]);
  if (stillLive !== before || newest !== next.id) throw Error('Deployment changed');
  await json(call, '/deployments', JSON.stringify({ strategy: 'percentage', versions: [{ version_id: next.id, percentage: 100 }] }));
  if ((await active(call)) !== next.id) throw Error('New version not active');
}
function client(name: string): Call {
  const auth = credentials();
  if (!safeName.test(name) || name === readConfig().catalogDeploy || !auth?.token || !auth.accountId) throw Error('No managed Worker');
  const endpoint = 'https://api.cloudflare.com/client/v4/accounts/' + auth.accountId + '/workers/scripts/' + name;
  return (route, body) =>
    fetch(endpoint + route, {
      method: body ? 'POST' : 'GET',
      redirect: 'error',
      headers: { authorization: 'Bearer ' + auth.token, ...(typeof body === 'string' ? { 'content-type': 'application/json' } : {}) },
      signal: AbortSignal.timeout(12000),
      body,
    });
}
export async function saveFavicon(name: string, icon: string | null, worker: boolean, home = HOME) {
  if (!safeName.test(name) || (icon !== null && !validIcon(icon))) throw Error('Invalid selection');
  const dir = directory(home),
    dest = path.join(dir, name + '.png'),
    temp = dest + '.' + process.pid + '.tmp';
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (icon) fs.writeFileSync(temp, Buffer.from(icon.slice(prefix.length), 'base64'), { mode: 0o600, flag: 'wx' });
  try {
    if (worker) await publishIcon(client(name), icon);
    if (icon) fs.renameSync(temp, dest);
    else fs.rmSync(dest, { force: true });
  } finally {
    if (icon) fs.rmSync(temp, { force: true });
  }
}
export async function restoreFavicon(name: string) {
  const icon = selectedIcon(name);
  if (icon) await publishIcon(client(name), icon);
}
