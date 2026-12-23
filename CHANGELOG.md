# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Private sites can share sign-in across explicitly trusted origins while enforcing separate email allowlists. Signing out revokes the linked session.
- Users can register and remove passkeys after a recent login and use them across configured sites.
- A catalog can send branded login emails for selected apps through a private Resend binding. Codes expire after 10 minutes.

- `cloudfact off` and `cloudfact on` without a name: put cloudfact away on this machine and get it back out. Off turns every live deploy here off and leaves nothing running (Workers lose their address; tunnels end their processes) and remembers what it turned off; on brings back exactly that, Workers on the same link and tunnels from the same folder or port on a new one. What was already off stays off; what cannot be switched is reported, and the next `on` tries it again.

### Fixed

- Windows: a tunnel could fail to start with `EPERM: operation not permitted, rename … state.json`, because Windows refuses to replace a file while the CLI is reading it. The state write now waits a moment and tries again.

## [0.12.0] - 2026-10-26

### Added

- Sign-in codes by email, without Cloudflare Access: `<key> | cloudfact mail-key [name ...]` gives the deploys behind Access a Resend API key (each Worker's `RESEND_API_KEY` secret, kept through redeploys, never stored on this machine). The page then mails its own code, from `CloudFact <onboarding@resend.dev>` in the CloudFacts look, and checks it in a SQLite-backed Durable Object per site, with the same rules as the private Stash's sign-in: 1-hour codes, 5 tries, single use; 5 asks per 15 minutes and 30 a day per address, 60 per 15 minutes in all; the same answer for any address. Until a key is set, Access mails and checks the code behind the same page, as in 0.11.

### Changed

- The sign-in page works like the Stash's: email ("Get a code", with "Remember me"), then "Check your email" and the code; the request is kept in the browser for an hour, so a reload on the way to the inbox does not lose it. Its routes take JSON from the page itself (`POST /.cloudfact/code`, `POST /.cloudfact/enter`). Signing out goes back to the sign-in page.

### Fixed

- Sign-in pages: Access turns away bursts of code requests from Workers for about a minute; a refused request now gets one more try 1.5 s later before the page offers the official way in.

## [0.11.0] - 2026-10-22

### Changed

- Sign-in behind Cloudflare Access is now entirely on cloudfact's own pages: email (with **Remember me**), then code, in the CloudFacts look. Access still mails and checks the code; the Worker drives its one-time PIN forms behind the pages and turns the resulting Access JWT into its own cookie. Those forms are not a documented API, so anything unexpected falls back to Cloudflare's page at `/.cloudfact/login`. The forms take posts only from the site itself and are rate-limited per IP (the Access proxy Worker now has the limiter too).

## [0.10.0] - 2026-10-22

### Added

- **Remember me** behind Cloudflare Access. Access now guards only `/.cloudfact/login`; the Worker keeps people signed in with its own HttpOnly cookie, HMAC-signed with a per-deploy key (`CLOUDFACT_SESSION_SECRET`, kept across redeploys). The sign-in page has a **Remember me** box, ticked by default and in Portuguese for a Portuguese browser: remembered, the cookie lasts 400 days and is pushed forward once a day while in use; not remembered, it ends with the browser and after a day at most. Before, the Access session expired every 24 hours and asked for a new email code each day. The cookie names the email and stops working when it leaves the `--access` list; `/.cloudfact/logout` signs out. Existing Access apps are narrowed to the sign-in path on the next deploy.
- `expose --access a@x.com` (from the `feat/expose-access` branch, in use since 2026-09-15): an app on this machine behind a fixed `*.workers.dev` URL, through a proxy Worker that signs the visitor in and only then forwards to the quick tunnel with the tunnel's own key cookie. Survives cloudflared reconnects: the Worker is repointed at the new tunnel hostname. Also on the `expose` MCP tool. Access JWT verification is shared by both Workers (`access-js.ts`), and so is the sign-in (`session-js.ts`).

## [0.9.0] - 2026-09-25

### Added

- Turn a cloudfact off, and back on: `cloudfact off <name>` / `cloudfact on <name>`, MCP tool `power`, and a ✕ on every card of a catalog page behind sign-in (with a confirmation, an `Off` state and a **Turn on** button). Off means the link answers nothing and nothing else: files, address, key and sign-in stay, so on brings the same link back. Workers lose their `workers.dev` address (and preview URLs) while off and carry a `cloudfact:off` tag; tunnels keep their hostname and answer a "this page is off" page, WebSockets closed included. A redeploy turns a deploy back on. The catalog's Worker switches only what the page lists, only behind Access and only for requests from the page itself; it holds the API token as a secret for that, and a catalog republished without the switch loses the token again.

## [0.8.1 – 0.8.8] - 2026-09-15

### Added

- `cloudfact setup --codex`: registers the MCP server and installs the `/cloudfact` skill in Codex from Node, so it also works on Windows, where the shell installer cannot run. The skill is copied rather than symlinked, and the frontmatter keys Codex refuses are stripped — the old symlink pointed at a path that does not exist, so the skill never loaded there.

### Fixed

- A page discovered on this machine that answers 401 or 403 is no longer listed as public: it is shown as `App login`, because the app behind it wants its own credentials, which cloudfact cannot supply. Its stored login, if any, is one click away on the card, and each value copies on click.

### Added

- A tab icon on both generated pages: the mark on a dark tile, shipped beside the catalog and inlined in the private gate.
- The CloudFacts identity on the pages cloudfact generates: CloudFacts Sans (400/500, SIL Open Font License, shipped in `brand/`), the mark and the off-white-on-dark palette. The catalog page is published with the font beside it and the private gate embeds the mark, so neither depends on the network. Pages you publish are untouched.

## [0.8.0] - 2026-09-15

### Added

- Account catalog: `cloudfact catalog` lists every cloudfact in the Cloudflare account, grouped by project, taking the account as the source of truth (deploys made from another machine are included). Each entry reports visibility (public, private key link, Cloudflare Access sign-in) and kind (static files or an app with its own server). Workers are tagged `cloudfact`, `cloudfact:project:<p>`, `cloudfact:vis:<v>` and `cloudfact:kind:<k>`, so one API call rebuilds the catalog.
- `deploy --project <p>` / `expose --project <p>` file a deploy under a project; `cloudfact project <name> <project>` moves one without redeploying.
- `cloudfact catalog --publish` publishes the catalog itself as a page: one card per deploy with a thumbnail of the real page, visibility and kind badges, search, list view and a filter per project. The page requires Cloudflare Access sign-in by default, for the email that owns the account. Thumbnails are captured at publish time from the published folder, the app's port or the URL (with the private key), so deploys behind a sign-in get a preview too; they render with scripts off in a sandboxed frame.
- The catalog also finds quick tunnels running on this machine by asking `cloudflared` for its public hostname, so a page still serving from here shows up even when this machine has no record of it (an older cloudfact, another folder, or another tool), flagged `no local record`.
- Once a catalog page exists, every deploy refreshes it in the background, so the index never goes stale. After a few deploys with no catalog page, the CLI mentions the command once.
- On a catalog page behind sign-in, every card links to its deploy with the private key already in the link, so one sign-in opens everything. `cloudfact creds <name>` records the app's own login (user, password, note) to be revealed on that page with a click. A catalog published with `--public` carries neither.
- MCP tools `catalog`, `project` and `credentials`.

## [0.7.4] - 2026-09-15

### Fixed

- `deploy --access`: after signing in, the site answered 403. The gate Worker relied on a runtime field that does not exist; it now verifies the Cloudflare Access JWT itself (`Cf-Access-Jwt-Assertion` header or `CF_Authorization` cookie, RS256 against `https://<team>/cdn-cgi/access/certs`, audience pinned to the app, issuer and expiry checked, keys cached and refreshed once on rotation). The Access application is created before the Worker is deployed so its audience can be injected as a var; if the workers.dev subdomain differs from the prediction, the app is re-created for the real hostname and the Worker redeployed.

### Fixed

- Windows: `cloudflared` and `ssh` run in a hidden console (`windowsHide`), so the tunnel host no longer opens a Windows Terminal window on every start or reconnect.

### Changed

- README documents the Zero Trust Free limit for `--access`: 50 seats per Cloudflare account, shared by all deploys.

## [0.7.1] - 2026-09-15

### Changed

- Cloudflare Access (`deploy --access`) verified end-to-end on a real Cloudflare account: team, one-time PIN provider and application created through the API with no Zero Trust checkout, and the `*.workers.dev` URL redirects to the team sign-in page. Docs updated accordingly.

## [0.7.3] - 2026-09-15

### Fixed

- `tunnel` backend on Windows: cloudflared and ssh no longer open a console window.

## [0.7.0] - 2026-09-15

### Added

- `deploy --access <emails>` (workers backend): Cloudflare Access sign-in in front of the site with a one-time email code, no domain required. cloudfact creates the Zero Trust team and the one-time PIN provider on first use, one Access application per deploy (updated on redeploy, deleted on `remove`), and the generated Worker fails closed when a request did not come through Access. Requires `cloudfact login --token` with Access permissions.

## [0.6.0] - 2026-09-15

### Security

- Every deploy is private by default (`--public` to opt out), on both backends.
- Private mode on the `workers` backend: a generated gate Worker runs in front of the assets, the key is a Worker secret, sessions are rate-limited with Cloudflare's rate-limit binding, and `rotate` works without a redeploy.

## [0.5.0] - 2026-09-15

### Security

- `expose` is private by default (`--public` to opt out).
- Private key expiry (`--expires 30m|24h|7d`) and runtime rotation (`cloudfact rotate <name>` / MCP tool `rotate`) without restarting the deploy.
- `POST /api/session` rate-limited per visitor IP (10/min) with failures logged; expired links get a distinct message.
- Reverse proxy sets `X-Forwarded-For`/`X-Real-IP` from `CF-Connecting-IP` and drops client-supplied forwarding headers.
- `expose --ssh --strict-host-key` requires the host key to be known already.

## [0.4.0] - 2026-09-15

### Added

- `cloudfact expose <port>` / MCP tool `expose`: publish an app that already listens on a port, with HTTP and WebSocket proxied and the optional `--private` gate.
- `expose --ssh user@host`: the app runs on another machine; cloudfact opens a supervised SSH port-forward and publishes through the local tunnel. Nothing to install remotely.

### Changed

- Private-mode gate extracted into `gate.ts`, shared by the static server and the proxy.

## [0.3.2] - 2026-09-15

### Changed

- Continuous deployment: every push to `main` is released. The workflow bumps the patch version itself when the push did not; `npm run bump` for minor/major; `[skip release]` to only run CI.

## [0.3.1] - 2026-09-15

### Changed

- Default branch renamed to `main`. Releases are now continuous: a version bump pushed to `main` creates the tag, the GitHub release and the npm publish automatically (`npm run bump`).

## [0.3.0] - 2026-09-15

First public release.

### Changed

- Rewritten in TypeScript following the structure of the reference MCP servers: `src/mcp/tools`, `backends/`, `services/`, typed `defineTool()` with annotations, tsup bundle, vitest, eslint + prettier, GitHub Actions CI, `server.json` for the MCP registry.
- `pages` backend replaced by `workers` (Cloudflare Workers static assets); `pages` remains accepted as an alias.

### Added

- `cloudfact login --device`: browser OAuth via `wrangler login --device`, usable from agent-only sessions.
- Claude Code plugin (`.claude-plugin/`) with the `/cloudfact` skill and the MCP server; `install.sh` runnable via curl.
- Automatic `cloudflared` download into `~/.cloudfact/bin`.

## [0.1.0] - 2026-09-14

### Added

- First version: quick-tunnel backend, private mode, MCP server, CLI and skill.
