import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HOME, readConfig } from '../config.js';
import type { DeployState, SshTarget } from '../types.js';
import { alive, listDeploys, readState } from './state.js';
import { selectedIcons } from './favicon.js';
import { catalogIcons } from './catalog-icons.js';

type Machine = { id: string; label: string; kind: 'vm' | 'ssh'; connected: boolean; apps: string[] };
const preference = (home: string) => path.join(home, 'default-machine.json');

function host(s: DeployState) {
  const name = s.ssh?.destination.split('@').pop() ?? '';
  return /^[a-z0-9][a-z0-9._:-]{0,200}$/i.test(name) ? name : 'ssh-' + s.name;
}
function machineId(s: DeployState) {
  return s.ssh ? 'ssh:' + host(s).toLowerCase() + ':' + (s.ssh.port || 22) : 'vm';
}
function connected(s: DeployState) {
  if (s.status !== 'running' || !s.forwardPort || !s.sshPid || s.sshPid < 1 || !alive(s.sshPid)) return false;
  if (process.platform === 'linux') {
    try {
      return fs.readFileSync('/proc/' + s.sshPid + '/comm', 'utf8').trim() === 'ssh';
    } catch {
      return false;
    }
  }
  return true;
}
function preferred(home: string) {
  if (!fs.existsSync(preference(home))) return null;
  const { id } = JSON.parse(fs.readFileSync(preference(home), 'utf8'));
  if (id === null || id === 'vm' || (typeof id === 'string' && id.startsWith('ssh:'))) return id as string | null;
  throw Error('Invalid Cloudfact machine preference');
}
export function machineList(rows: DeployState[], home = HOME) {
  const vm: Machine = { id: 'vm', label: os.hostname(), kind: 'vm', connected: true, apps: [] };
  const all = new Map([['vm', vm]]);
  for (const row of rows) {
    if (row.backend !== 'tunnel' || row.internal) continue;
    const id = machineId(row);
    const remote: Machine = { id, label: host(row), kind: 'ssh', connected: false, apps: [] };
    const m = all.get(id) || remote;
    m.connected ||= connected(row);
    m.apps.push(row.name);
    all.set(id, m);
  }
  return { machines: [...all.values()], preferred: preferred(home), checkedAt: Date.now() };
}

export function selectMachine(id: unknown, rows: DeployState[], home = HOME) {
  if (id !== null && !machineList(rows, home).machines.some((m) => m.connected && m.id === id)) return false;
  const file = preference(home);
  const temp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(temp, JSON.stringify({ id }) + '\n', { mode: 0o600 });
  fs.renameSync(temp, file);
  return true;
}

// The browser can select an existing target. It cannot supply an SSH destination, key, or command.
export function machineInventory(update?: { id: unknown }) {
  const self = readConfig().catalogDeploy;
  const rows = listDeploys().filter((s) => !s.internal && s.name !== self);
  if (update && !selectMachine(update.id, rows)) return null;
  return { ...machineList(rows), icons: catalogIcons(rows), selected: selectedIcons() };
}

export function preferredSsh(rows: () => DeployState[] = listDeploys, home = HOME): SshTarget | null {
  const id = preferred(home);
  if (!id || id === 'vm') return null;
  const active = rows().filter((s) => s.backend === 'tunnel' && !s.internal && s.ssh && machineId(s) === id && connected(s));
  if (!active.length) throw Error('The default SSH machine is disconnected. Check Machines or use an explicit target.');
  if (new Set(active.map((s) => JSON.stringify(s.ssh))).size > 1) throw Error('Multiple SSH accounts match. Use an explicit SSH target.');
  return active[0].ssh!;
}

export function appOrigin(name?: string) {
  const previous = name ? readState(name) : null;
  if (previous?.mode === 'proxy') return previous.ssh ?? null;
  return preferredSsh();
}
