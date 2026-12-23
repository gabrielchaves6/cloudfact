# Cloudfact passkeys

This optional Worker holds public WebAuthn credentials in a private SQLite Durable Object. Deploy it once per Cloudflare account. Its HTTP entry point always returns 404. Only trusted Workers with an explicit binding should have access to the namespace. Use a distinct registry and relying party for unrelated trust domains.

## Operator setup

1. Keep the deployment directory outside any repository. Create `~/.cloudfact/passkeys.json` with permissions restricted to the operator. Replace the sample sites and accounts below. Each ID is a permanent internal account identifier. Use a separate ID for each person and never assign the same email to two accounts.
2. In this package run `npm ci` and deploy `wrangler.jsonc` with the authenticated Wrangler CLI. Keep public routes and previews disabled. Preserve the Worker name, namespace and migration history on updates.
3. Configure the Worker bindings through the Cloudflare secrets UI or API. Set `RP_ID` to the relying party hostname, `ORIGINS` to the exact comma-separated HTTPS origins and `ACCOUNTS` to the JSON array of account records. Keep these synchronized with the private operator file. Origin entries must be subdomains of the RP ID. Bind only sites that enforce Cloudfact sign-in and are trusted to vouch for verified emails.
4. Deploy each site with `--access` and its explicit email allowlist. The CLI only adds a cross-Worker binding for an origin listed in the operator file. A site's own email policy still applies to the address that registered a credential. Keep an email login method for recovery. Cloudflare Access provider credentials are separate from Cloudfact passkeys.

```json
{
  "rpID": "team.example.com",
  "origins": ["https://app.team.example.com", "https://catalog.team.example.com"],
  "accounts": [
    { "id": "owner", "emails": ["owner@example.com", "alias@example.com"] },
    { "id": "colleague", "emails": ["colleague@example.com"] }
  ]
}
```

Adding an account to this directory grants no application permissions. A shared application must also enforce its own data isolation. For a private single-user app, authorize only the owner's addresses. Removing a credential prevents new logins. For immediate cutoff, remove the address from each app's allowlist and revoke existing sessions.

## Shared sign-in and email

These features are optional and configured independently. Include only mutually trusted, registered HTTPS origins. Use the same browser profile and sites under the same registrable domain for shared sign-in. Add the following fields to the private operator file.

```json
{
  "sso": ["https://catalog.team.workers.dev", "https://app.team.workers.dev"],
  "mail": {
    "origin": "https://catalog.team.workers.dev",
    "clients": ["https://app.team.workers.dev"],
    "from": "Cloudfact <login@example.com>"
  }
}
```

Use the same origins in the registry's `ORIGINS` and the operator's `origins`. Deploy the updated registry first. Configure the catalog's `RESEND_API_KEY` Worker secret through `cloudfact mail-key` and use a sender on a verified domain. Deploy the catalog before publishing clients. Cloudflare routes login mail through the private `CloudfactMailer` service binding. Only registered mail clients can request the fixed template. Both the client and mail host must authorize the recipient. The mail host must be a private static Worker, such as the catalog. Each client keeps its own code validation and rate limits.

The sign-in page checks only the listed peers. A valid session creates a grant usable once for up to 45 seconds. The destination checks the user's email and creates its own signed cookie. The original authentication time, expiration and remember preference carry over. Signing out revokes the linked session across sites. Other browsers and unrelated sessions are independent. A fresh identity check is still required for passkey changes after 15 minutes. If a peer is offline, the regular login form remains available.

## Sign in from the catalog

For a catalog with a separate address, register both its source and its address under `origins` and `sso`. Keep its audience distinct from the source audience. To let all registered sign-in apps reuse the catalog session, save the following JSON value in `~/.cloudfact/catalog-clients.json` on the publishing machine.

```json
"registered"
```

Each publication reads the exact HTTPS origins under the registry's `rpID` from `passkeys.json`. Register new apps in both that file and the registry Worker's `ORIGINS`. Apps in the mutual `sso` group keep their existing relationship. Every other registered app can receive a session from the catalog. Public sites and private key links are unaffected.

To restrict this feature to specific apps, use an array of registered origins instead. An empty array disables it.

```json
["https://backups.team.workers.dev"]
```

Publish the catalog and each affected app after a policy or membership change. The catalog offers sessions only to registered destinations. A client cannot use this setting to sign visitors into the catalog or into another client. Each app still checks its own email allowlist.

## Verification

Use Node 22.19 or later and Chrome. Run `npm ci` at the repository root and in this directory, then `npm test` here. The browser test uses synthetic identities, local mail delivery, a virtual authenticator and the Workers runtime in Miniflare. All browser traffic is intercepted locally. No live user or device is enrolled.
