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

## Verification

Use Node 22.19 or later and Chrome. Run `npm ci` at the repository root and in this directory, then `npm test` here. The browser test uses synthetic identities, local mail delivery, a virtual authenticator and the Workers runtime in Miniflare. All browser traffic is intercepted locally. No live user or device is enrolled.
