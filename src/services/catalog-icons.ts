import fs from 'node:fs';
import path from 'node:path';
import { HOME } from '../config.js';
import type { DeployState } from '../types.js';

// Never make a visitor log in to 70 sites or send a private URL to an icon lookup service.
const iconBytes = 64 * 1024;
const formats = ['svg', 'png', 'ico', 'webp', 'jpg', 'jpeg', 'gif'];
function image(bytes: Buffer): string | undefined {
  if (!bytes.length || bytes.length > iconBytes) return;
  const head = bytes.subarray(0, 512).toString('utf8').trim();
  let type = '';
  if (/^(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(head)) type = 'svg+xml';
  else if (bytes[0] === 137 && head.slice(1, 4) === 'PNG') type = 'png';
  else if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) type = 'jpeg';
  else if (bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1 && bytes[3] === 0) type = 'x-icon';
  else if (/^GIF8[79]a/.test(head)) type = 'gif';
  else if (/^RIFF....WEBP/s.test(head)) type = 'webp';
  return type ? 'data:image/' + type + ';base64,' + bytes.toString('base64') : undefined;
}

function localImage(root: string, relative: string) {
  try {
    const base = fs.realpathSync(root);
    const location = fs.realpathSync(path.resolve(base, relative));
    if (!location.startsWith(base + path.sep) || !formats.includes(path.extname(location).slice(1).toLowerCase())) return;
    const stat = fs.statSync(location);
    if (stat.isFile() && stat.size <= iconBytes) return image(fs.readFileSync(location));
  } catch {
    /* No icon or inaccessible file. */
  }
}

export function deployedIcon(root: string) {
  let head = '';
  try {
    const entry = path.join(root, 'index.html');
    if (fs.lstatSync(entry).isFile()) {
      const fd = fs.openSync(entry, 'r');
      try {
        const bytes = Buffer.alloc(96 * 1024);
        head = bytes.toString('utf8', 0, fs.readSync(fd, bytes, 0, bytes.length, 0)).split(/<\/head>|<body\b/i)[0];
      } finally {
        fs.closeSync(fd);
      }
    }
  } catch {
    /* Try the conventional filenames as well. */
  }
  const links = Array.from(head.matchAll(/<link\b[^>]*>/gi), ([tag]) => {
    const attr = (name: string) =>
      new RegExp('\\s' + name + '\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27|([^\\s>]+))', 'i').exec(tag)?.slice(1).find(Boolean) || '';
    return { rel: attr('rel').toLowerCase().split(/\s+/), href: attr('href').replace(/&amp;/g, '&') };
  });
  for (const rel of ['icon', 'apple-touch-icon'])
    for (const link of links) {
      if (!link.rel.includes(rel)) continue;
      try {
        const m = /^data:image\/(?:svg\+xml|png|x-icon|vnd.microsoft.icon|jpeg|gif|webp)(?:;charset=[\w-]+)?(;base64)?,(.*)$/is.exec(
          link.href,
        );
        if (m) {
          const icon = image(m[1] ? Buffer.from(m[2], 'base64') : Buffer.from(decodeURIComponent(m[2])));
          if (icon) return icon;
        } else if (!/^(?:[a-z][\w+.-]*:|\/\/)/i.test(link.href)) {
          const p = decodeURIComponent(link.href.split(/[?#]/)[0]).replace(/^\//, '');
          if (p.includes('\\') || p.split('/').includes('..')) continue;
          const icon = localImage(root, p);
          if (icon) return icon;
        }
      } catch {
        /* Invalid URLs are not icons. */
      }
    }
  for (const name of ['favicon.svg', 'favicon.png', 'favicon.ico', 'apple-touch-icon.png', 'icon-192.png']) {
    const icon = localImage(root, name);
    if (icon) return icon;
  }
}

export function catalogIcons(rows: DeployState[], home = HOME) {
  const icons: Record<string, string> = Object.create(null);
  const overrides = path.join(home, 'catalog-icons');
  const custom = (dir: string, key: string) => {
    if (!/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(key)) return;
    for (const ext of formats) {
      const src = localImage(dir, key + '.' + ext);
      if (src) return src;
    }
  };
  const projects = new Set<string>();
  for (const row of rows) {
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(row.name)) continue;
    const src =
      custom(overrides, row.name) ?? (row.mode !== 'proxy' ? deployedIcon(path.join(home, 'deploys', row.name, 'site')) : undefined);
    if (src) icons[row.name] = src;
    if (row.project) projects.add(row.project);
  }
  const projectDir = path.join(overrides, 'projects');
  if (fs.existsSync(projectDir)) for (const f of fs.readdirSync(projectDir)) projects.add(path.parse(f).name);
  for (const p of projects) {
    const src = custom(projectDir, p);
    if (src) icons['project:' + p] = src;
  }
  return icons;
}
