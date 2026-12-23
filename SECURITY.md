# Security

## Model

- The local static server binds to `127.0.0.1` only and is reachable from the internet solely through the Cloudflare tunnel. It serves files inside the published folder, refuses dotfiles, path traversal and non-GET methods, and never lists `$HOME` or `/`.
- Every deploy is private by default (`--public` opts out): the gate protects every route behind an HttpOnly, Secure cookie obtained from a 256-bit key carried in the URL fragment (`#key=…`), which browsers do not send to servers or logs. Keys are compared in constant time, can expire (`--expires`) and can be rotated at runtime (`cloudfact rotate`), which invalidates the old link and every session at once. `POST /api/session` is rate-limited per visitor IP (`CF-Connecting-IP`) and failures are logged.
- The reverse proxy (`expose`) discards client-supplied `X-Forwarded-*`/`X-Real-IP` and sets them from Cloudflare's `CF-Connecting-IP`, so the app sees the real visitor IP. WebSocket upgrades go through the same gate.
- SSH forwards bind to loopback on both ends and run with `BatchMode`; `--strict-host-key` requires the host key to be in `known_hosts` already instead of trusting it on first connection.
- Anyone with a full private link can open the site until the link is rotated or expires. Use `--access <emails>` on the Workers backend for identity-based access. The Worker checks the email allowlist when issuing a session and on every request. Email codes are verified through Access or, when configured, the Worker's own email service.
- A private Durable Object checks WebAuthn responses with [SimpleWebAuthn](https://simplewebauthn.dev/docs/packages/server). It requires user verification, an approved origin and a single-use challenge tied to the requested operation. Registration and removal also require a recent authenticated session for a configured account. Renewing a remembered cookie preserves its original authentication time. A credential represents the verified email used for registration. The Worker checks that email against each site's own allowlist before issuing a session.
- Removing a passkey prevents new sign-ins with that credential. Existing cloudfact cookies and [Access sessions](https://developers.cloudflare.com/cloudflare-one/access-controls/access-settings/session-management/) have separate lifetimes. On shared devices, leave **Remember me** unchecked, sign out at `/.cloudfact/logout`, and end the Access session at `/cdn-cgi/access/logout`. The latter signs you out of Access across the team. If a device is lost, revoke Access sessions and remove the affected email from each deploy's allowlist. If it is the only allowed email, take the deploy offline while securing the account.
- Quick-tunnel URLs are random and unlisted, but public: anything published without `--private` is reachable by anyone with the link.
- Credentials (API token or wrangler OAuth) stay in `~/.cloudfact/config.json` (0600) or wrangler's own store. Sign-in is deliberately a CLI flow so tokens never pass through an agent's context.
- On `workers`, private deploys run a generated gate Worker in front of the assets (`run_worker_first`), fail closed when the key secret is missing, and rate-limit the session endpoint with Cloudflare's rate-limit binding.
- `workers` uploads a filtered copy (no dotfiles, symlinks or `node_modules`) so a `.env` next to your `index.html` is never published.

## Reporting

Please report vulnerabilities privately through [GitHub security advisories](https://github.com/gabrielchaves6/cloudfact/security/advisories/new) rather than public issues.
