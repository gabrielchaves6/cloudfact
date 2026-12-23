/* global Response, URL, crypto */
// Only Workers explicitly bound to the namespace can reach the registry. There is no public API.
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';

const timeout = 120_000;
const maxKeys = 10;
const denied = () => Response.json({ ok: false }, { status: 403 });
export default { fetch: () => new Response(null, { status: 404 }) };

export class CloudfactPasskeys {
  constructor(ctx, env) {
    this.sql = ctx.storage.sql;
    this.rpID = env.RP_ID;
    this.origins = new Set((env.ORIGINS || '').split(','));
    this.accounts = new Map();
    for (const account of JSON.parse(env.ACCOUNTS || '[]')) {
      for (const email of account.emails) {
        if (!account.id || this.accounts.has(email)) throw new Error('Invalid account mapping');
        this.accounts.set(email, account.id);
      }
    }
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS challenges(ticket TEXT PRIMARY KEY, challenge TEXT, origin TEXT, action TEXT, owner TEXT, session TEXT, expires INTEGER)',
    );
    this.sql.exec('CREATE TABLE IF NOT EXISTS users(owner TEXT PRIMARY KEY, handle TEXT UNIQUE)');
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS credentials(id TEXT PRIMARY KEY, ref TEXT UNIQUE, owner TEXT, email TEXT, key BLOB, counter INTEGER, label TEXT, created INTEGER, used INTEGER)',
    );
  }
  query(sql, ...args) {
    return this.sql.exec(sql, ...args).toArray();
  }
  async fetch(request) {
    if (request.method !== 'POST') return denied();
    try {
      const { origin, action, ticket, owner: email, session, credential, ref, label } = await request.json();
      const url = new URL(origin);
      if (!this.origins.has(origin) || url.protocol !== 'https:' || url.origin !== origin || !url.hostname.endsWith('.' + this.rpID))
        return denied();
      const login = action === 'login' || action === 'authenticate';
      const owner = login ? null : this.accounts.get(email);
      if (login ? email !== null || session !== null : !owner || !session) return denied();
      const now = Date.now();
      if (action === 'list') {
        return Response.json({
          keys: this.query('SELECT ref,label,created,used FROM credentials WHERE owner=? ORDER BY created DESC', owner),
        });
      }
      if (action === 'remove') {
        if (typeof ref !== 'string') return denied();
        return Response.json({ ok: this.query('DELETE FROM credentials WHERE ref=? AND owner=? RETURNING ref', ref, owner).length === 1 });
      }
      if (!ticket || typeof ticket !== 'string') return denied();
      if (action === 'login' || action === 'register') {
        this.sql.exec('DELETE FROM challenges WHERE expires<=?', now);
        if (this.query('SELECT count(*) AS n FROM challenges')[0].n >= 512) return denied();
        let options;
        if (login) {
          // Discoverable credentials. Never publish a list of account emails or credential IDs.
          options = await generateAuthenticationOptions({ rpID: this.rpID, userVerification: 'required', timeout });
        } else {
          const existing = this.query('SELECT id FROM credentials WHERE owner=?', owner);
          if (existing.length >= maxKeys) return Response.json({ full: true });
          const value = isoBase64URL.fromBuffer(crypto.getRandomValues(new Uint8Array(32)));
          this.sql.exec('INSERT OR IGNORE INTO users(owner,handle) VALUES(?,?)', owner, value);
          const [{ handle }] = this.query('SELECT handle FROM users WHERE owner=?', owner);
          options = await generateRegistrationOptions({
            rpID: this.rpID,
            rpName: 'Cloudfact',
            userName: email,
            userID: isoBase64URL.toBuffer(handle),
            attestationType: 'none',
            excludeCredentials: existing,
            timeout,
            authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
          });
        }
        this.sql.exec(
          'INSERT INTO challenges VALUES(?,?,?,?,?,?,?)',
          ticket,
          options.challenge,
          origin,
          action,
          owner,
          session,
          now + timeout,
        );
        return Response.json({ options });
      }
      // DELETE RETURNING consumes even a failed attempt before any asynchronous verification.
      const [challenge] = this.query('DELETE FROM challenges WHERE ticket=? RETURNING *', ticket);
      if (
        !challenge ||
        challenge.expires <= now ||
        challenge.origin !== origin ||
        challenge.owner !== owner ||
        challenge.session !== session ||
        challenge.action !== (login ? 'login' : 'register')
      )
        return denied();
      const verify = {
        response: credential,
        expectedOrigin: origin,
        expectedRPID: this.rpID,
        expectedChallenge: challenge.challenge,
        requireUserVerification: true,
      };
      if (action === 'save') {
        if (typeof label !== 'string' || !label.trim() || label.length > 64 || /\p{Cc}/u.test(label)) return denied();
        const result = await verifyRegistrationResponse(verify);
        if (!result.verified || !result.registrationInfo.userVerified) return denied();
        const { id, publicKey, counter } = result.registrationInfo.credential;
        if (this.query('SELECT count(*) AS n FROM credentials WHERE owner=?', owner)[0].n >= maxKeys) return denied();
        this.sql.exec(
          'INSERT INTO credentials VALUES(?,?,?,?,?,?,?,?,NULL)',
          id,
          crypto.randomUUID(),
          owner,
          email,
          publicKey.slice().buffer,
          counter,
          label.trim(),
          now,
        );
        return Response.json({ ok: true });
      }
      if (action !== 'authenticate' || !credential?.id) return denied();
      const [row] = this.query('SELECT c.*,u.handle FROM credentials c JOIN users u USING(owner) WHERE c.id=?', credential.id);
      if (!row || this.accounts.get(row.email) !== row.owner || credential.response?.userHandle !== row.handle) return denied();
      const result = await verifyAuthenticationResponse({
        ...verify,
        credential: { id: row.id, publicKey: new Uint8Array(row.key), counter: row.counter },
      });
      if (!result.verified || !result.authenticationInfo.userVerified) return denied();
      // A concurrent removal or a newer signature counter wins over an in-flight login.
      const changed = this.query(
        'UPDATE credentials SET counter=?,used=? WHERE ref=? AND counter=? RETURNING owner',
        result.authenticationInfo.newCounter,
        now,
        row.ref,
        row.counter,
      );
      return changed.length === 1 ? Response.json({ email: row.email }) : denied();
    } catch {
      return denied();
    }
  }
}
