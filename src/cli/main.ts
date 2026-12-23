import { parseArgs } from 'node:util';
import * as cf from '../cloudfact.js';

const HELP = `cloudfact ${cf.VERSION} — publish static pages from this machine to Cloudflare

usage:
  cloudfact deploy [path] [--name n] [--public] [--expires 24h] [--access a@x.com,b@y.com] [--project p] [--store|--no-store] [--backend auto|tunnel|workers] [--restart] [--json]
  cloudfact expose <port> [--name n] [--public] [--access a@x.com,b@y.com] [--expires 24h] [--project p] [--ssh user@host] [--ssh-port 22] [--identity key] [--strict-host-key] [--restart] [--json]
  cloudfact rotate <name> [--expires 24h]
  cloudfact list [--json]
  cloudfact catalog [--project p] [--publish] [--manage] [--access a@x.com] [--json]
                                                 (every cloudfact in the Cloudflare account, grouped by project;
                                                  --publish turns the catalog itself into a page)
  cloudfact project <name> <project|->            (file a deploy under a project; "-" clears it)
  cloudfact creds <name> [--user u] [--password p] [--note n] [--clear]
                                                 (the app's own login, shown on the catalog page, which is
                                                  behind sign-in; stored on this machine only)
  cloudfact status <name> [--json]
  cloudfact off <name> | on <name>               (turn a cloudfact off: its link stops answering, nothing is
                                                  deleted; on brings the same link back. Also on the catalog page)
  cloudfact off | on                             (no name: put cloudfact away on this machine. Every deploy goes
                                                  off and nothing keeps running; on brings back what off turned
                                                  off: Workers on the same link, tunnels on a new one)
  cloudfact stop <name> | --all
  cloudfact rm <name>
  cloudfact logs <name> [-n 40]
  cloudfact doctor
  cloudfact setup                                (download cloudflared into ~/.cloudfact/bin if missing)
  cloudfact setup --codex                        (register the MCP server and the /cloudfact skill in Codex)
  cloudfact login --device                       (approve in a browser on any device; no token pasting)
  cloudfact login [--token T] [--account-id ID]  (Cloudflare API token)
  cloudfact logout
  <resend key> | cloudfact mail-key [name ...]   (sign-in by email: the deploys behind Access mail their own codes
                                                  through Resend; the key comes on stdin and is not stored here)
  cloudfact mcp                                  (MCP server over stdio)

path = a folder (served whole, index.html at the root) or a single .html file. Private (key-gated link) by default; --public to open.
--store = a shared JSON store behind the same gate at /.cloudfact/store (GET ?prefix=, PUT/DELETE ?k=), so a page can keep what its visitors do. Stays on across redeploys; --no-store turns it off.
expose = publish an app already listening on a port, here or on a machine reachable over SSH (HTTP + WebSocket). Private by default.
rotate = new private key for a live deploy (old link and sessions stop working).
backend auto = workers (fixed *.workers.dev URL) when signed in to Cloudflare, otherwise quick tunnel (trycloudflare.com, no account).`;

export async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      name: { type: 'string' },
      private: { type: 'boolean', default: false },
      backend: { type: 'string', default: 'auto' },
      restart: { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
      all: { type: 'boolean', default: false },
      n: { type: 'string', default: '40' },
      help: { type: 'boolean', short: 'h', default: false },
      token: { type: 'string' },
      'account-id': { type: 'string' },
      device: { type: 'boolean', default: false },
      ssh: { type: 'string' },
      'ssh-port': { type: 'string' },
      identity: { type: 'string' },
      public: { type: 'boolean', default: false },
      expires: { type: 'string' },
      'strict-host-key': { type: 'boolean', default: false },
      access: { type: 'string' },
      project: { type: 'string' },
      publish: { type: 'boolean' },
      user: { type: 'string' },
      password: { type: 'string' },
      note: { type: 'string' },
      clear: { type: 'boolean' },
      codex: { type: 'boolean' },
      manage: { type: 'boolean' },
      store: { type: 'boolean' },
      'no-store': { type: 'boolean' },
    },
  });
  const [cmd, ...rest] = positionals;
  const print = (value: unknown) => console.log(typeof value === 'string' && !values.json ? value : JSON.stringify(value, null, 2));
  const need = (v: string | undefined, what: string): string => {
    if (!v) throw new Error(`missing ${what}\n\n${HELP}`);
    return v;
  };

  if (!cmd || values.help) {
    console.log(HELP);
    return 0;
  }
  switch (cmd) {
    case '_catalog-manager': {
      const { runCatalogManager } = await import('../services/catalog-manager.js');
      await runCatalogManager();
      return 0;
    }
    case 'deploy': {
      const r = await cf.deploy({
        path: rest[0],
        name: values.name,
        public: values.public,
        private: values.private,
        expires: values.expires,
        access: values.access ? values.access.split(',') : undefined,
        project: values.project,
        store: values['no-store'] ? false : values.store,
        backend: values.backend as cf.BackendChoice,
        restart: values.restart,
      });
      if (values.json) print(r);
      else {
        console.log(`${r.reused ? 'already live' : 'published'}: ${r.name} (${r.backend})`);
        console.log(`URL: ${r.privateUrl ?? r.url}`);
        if (r.access) console.log(`access: sign-in required (${r.access.emails.join(', ')}) via ${r.access.teamDomain}`);
        if (r.local) console.log(`local: ${r.local}`);
        const hint = cf.catalogHint();
        if (hint) console.log(hint);
      }
      return 0;
    }
    case 'expose': {
      const port = Number(need(rest[0], 'the port'));
      const r = await cf.expose({
        port,
        name: values.name,
        public: values.public,
        expires: values.expires,
        access: values.access ? values.access.split(',') : undefined,
        project: values.project,
        restart: values.restart,
        ssh: values.ssh
          ? {
              destination: values.ssh,
              port: values['ssh-port'] ? Number(values['ssh-port']) : undefined,
              identity: values.identity,
              strictHostKey: values['strict-host-key'],
            }
          : null,
      });
      if (values.json) print(r);
      else {
        console.log(
          `${r.reused ? 'already live' : 'published'}: ${r.name} → ${r.ssh ? `${r.ssh.destination}:` : 'localhost:'}${r.targetPort}`,
        );
        console.log(`URL: ${r.privateUrl ?? r.url}`);
        if (r.access) console.log(`access: sign-in required (${r.access.emails.join(', ')}) via ${r.access.teamDomain}`);
        const hint = cf.catalogHint();
        if (hint) console.log(hint);
      }
      return 0;
    }
    case 'catalog': {
      if (values.publish) {
        const r = await cf.publishCatalog({
          manage: values.manage,
          name: values.name,
          project: values.project,
          access: values.access ? values.access.split(',') : undefined,
          public: values.public,
        });
        if (values.json) print(r);
        else {
          console.log(`catalog published: ${r.privateUrl ?? r.url}`);
          if (r.access) console.log(`access: sign-in required (${r.access.emails.join(', ')}) via ${r.access.teamDomain}`);
        }
        return 0;
      }
      const c = await cf.catalog({ project: values.project });
      if (values.json) print(c);
      else {
        const total = c.projects.reduce((n, p) => n + p.deploys.length, 0);
        if (!total) console.log('no cloudfact deploys in this Cloudflare account yet');
        console.log(`account: ${c.accountName ?? c.accountId}${c.subdomain ? ` (${c.subdomain}.workers.dev)` : ''}`);
        for (const group of c.projects) {
          console.log(`\n${group.project ?? '(no project)'}`);
          for (const d of group.deploys) {
            const where = d.untracked ? ' [no local record]' : d.inAccount ? (d.local ? '' : ' [not on this machine]') : ' [local tunnel]';
            const who = d.access ? ` sign-in: ${d.access.emails.join(', ') || 'Cloudflare Access'}` : '';
            console.log(`  ${d.name.padEnd(24)} ${(d.url ?? '-').padEnd(46)}${where}${who}`);
          }
        }
      }
      return 0;
    }
    case 'project': {
      const name = need(rest[0], 'the deploy name');
      const project = need(rest[1], 'the project name (or "-" to clear)');
      const entry = await cf.setProject(name, project === '-' ? null : project);
      if (values.json) print(entry);
      else console.log(`${entry.name} → ${entry.project ?? '(no project)'}`);
      return 0;
    }
    case 'creds': {
      const name = need(rest[0], 'the deploy name');
      const r = cf.setCredentials(name, values.clear ? null : { user: values.user, password: values.password, note: values.note });
      if (values.json) print(r);
      else console.log(r.creds ? `${name}: login saved (shown only on the catalog page, behind sign-in)` : `${name}: login cleared`);
      return 0;
    }
    case 'list':
    case 'ls': {
      const all = cf.listDeploys().map(cf.summarize);
      if (values.json) print(all);
      else if (!all.length) console.log('no deploys');
      else
        for (const s of all)
          console.log(
            `${s.name.padEnd(24)} ${s.backend.padEnd(8)} ${(s.off ? 'off' : s.status).padEnd(12)} ${s.privateUrl ?? s.url ?? '-'}`,
          );
      return 0;
    }
    case 'status':
      print(await cf.status(need(rest[0], 'the deploy name')));
      return 0;
    case 'rotate': {
      const r = await cf.rotate(need(rest[0], 'the deploy name'), { expires: values.expires });
      if (values.json) print(r);
      else console.log(`rotated: ${r.name}\nURL: ${r.privateUrl}${r.keyExpiresAt ? `\nexpires: ${r.keyExpiresAt}` : ''}`);
      return 0;
    }
    case 'off':
    case 'on': {
      const name = rest[0];
      if (!name) {
        const r = await cf.powerMachine(cmd === 'on');
        if (values.json) print(r);
        else {
          if (!r.switched.length && !r.failed.length)
            console.log(r.on ? 'nothing to bring back: `cloudfact off` had not turned anything off' : 'nothing is on here');
          for (const s of r.switched)
            console.log(`${r.on ? 'on' : 'off'}: ${s.name}${s.url ? ` ${s.url}` : ''}${s.note ? ` (${s.note})` : ''}`);
          for (const f of r.failed) console.log(`not switched: ${f.name}: ${f.error}`);
          if (!r.on && r.switched.length) console.log('`cloudfact on` brings them back.');
        }
        return r.failed.length ? 1 : 0;
      }
      const r = await cf.power(name, cmd === 'on');
      if (values.json) print(r);
      else
        console.log(
          r.on
            ? `on: ${r.name}${r.note ? ` (${r.note})` : ''}`
            : `off: ${r.name}: its link answers nothing until \`cloudfact on ${r.name}\`${r.note ? ` (${r.note})` : ''}`,
        );
      return 0;
    }
    case 'stop':
      print(values.all ? await cf.stopAll() : await cf.stop(need(rest[0], 'the deploy name (or --all)')));
      return 0;
    case 'rm':
    case 'remove':
      print(await cf.remove(need(rest[0], 'the deploy name')));
      return 0;
    case 'logs':
      for (const [file, text] of Object.entries(cf.readLogs(need(rest[0], 'the deploy name'), Number(values.n))))
        console.log(`== ${file}\n${text}\n`);
      return 0;
    case 'doctor':
      print(await cf.doctor());
      return 0;
    case 'setup': {
      if (values.codex) {
        const r = cf.setupCodex();
        if (values.json) print(r);
        else {
          console.log(`codex: MCP server registered (${r.registeredWith === 'codex-cli' ? 'codex mcp add' : r.configPath})`);
          console.log(`codex: skill installed at ${r.skillPath} (${r.files} files)`);
          console.log('restart Codex to pick both up.');
        }
        return 0;
      }
      print({ cloudflared: await cf.installCloudflared(console.error) });
      return 0;
    }
    case 'login': {
      if (values.device) {
        const r = await cf.loginWithDevice();
        print(
          values.json
            ? r
            : 'signed in via wrangler (OAuth). Default backend is now "workers" (fixed URL); --backend tunnel is still available.',
        );
        return 0;
      }
      const r = await cf.loginWithToken({ token: values.token ?? process.env.CLOUDFLARE_API_TOKEN, accountId: values['account-id'] });
      print(values.json ? r : `signed in. account: ${r.accountName ?? '?'} (${r.accountId ?? 'no id'}). Default backend is now "workers".`);
      return 0;
    }
    case 'logout':
      print(cf.logout());
      return 0;
    case 'mail-key': {
      if (process.stdin.isTTY) throw new Error('pipe the Resend API key in: <command that prints it> | cloudfact mail-key [name ...]');
      let key = '';
      for await (const chunk of process.stdin) key += String(chunk);
      const r = cf.setMailKey(key.trim(), rest);
      if (values.json) print(r);
      else {
        if (r.set.length) console.log(`email sign-in on: ${r.set.join(', ')}`);
        for (const f of r.failed) console.log(`not set: ${f.name}: ${f.error}`);
      }
      return r.failed.length ? 1 : 0;
    }
    case 'mcp':
      await import('../server.js');
      return 0;
    default:
      console.error(`unknown command: ${cmd}\n\n${HELP}`);
      return 2;
  }
}
