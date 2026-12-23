import { afterEach, describe, expect, it, vi } from 'vitest';
import * as state from '../src/services/state.js';
import { linkStatus, renewLink, renewalDuration } from '../src/services/catalog-status.js';
import type { DeployState } from '../src/types.js';

const expiresAt = '2021-01-08T00:00:00.000Z';
const expired: DeployState = {
  name: 'sample',
  url: 'https://sample.test.workers.dev',
  key: 'expired',
  keyExpiresAt: expiresAt,
  mode: 'dir',
  root: null,
  file: null,
  backend: 'workers',
  status: 'deployed',
  startedAt: '2021-01-01T00:00:00.000Z',
  deployedAt: '2021-01-01T00:00:08.000Z',
};
const client = { accountId: 'example', token: 'fixture' };
afterEach(() => vi.restoreAllMocks());

describe('catalog link status', () => {
  it('only returns renewable URLs for live, time-limited private Worker links', async () => {
    expect(await linkStatus(expired)).toEqual({ state: 'on', expiresAt });
    for (const overrides of [{ keyExpiresAt: null }, { control: true }, { internal: true }, { url: 'https://sample.foreign.example' }]) {
      expect(await linkStatus({ ...expired, ...overrides })).toEqual({ state: 'on' });
    }
  });
  it('distinguishes deliberate stops, dead hosts and unverified external processes from an enabled Worker', async () => {
    const tunnel: DeployState = { ...expired, backend: 'tunnel', mode: 'proxy', port: 3031, targetPort: 3005, status: 'running' };
    const probe = vi.fn(async (port: number) => port === 3031);
    for (const [status, observed] of [
      ['stopped', 'stopped'],
      ['dead', 'unavailable'],
      ['deployed', 'unknown'],
    ] as const)
      expect(await linkStatus({ ...tunnel, status }, probe)).toEqual({ state: observed });
    expect(probe).not.toHaveBeenCalled();
    expect(await linkStatus(tunnel, probe)).toEqual({ state: 'unavailable' });
    expect(await linkStatus(tunnel, async () => true)).toEqual({ state: 'on' });
  });
  it('rotates an expired link in one settings change and retains the original lifetime on subsequent renewals', async () => {
    let current = { ...expired };
    vi.spyOn(state, 'readState').mockImplementation(() => current);
    vi.spyOn(state, 'patchState').mockImplementation((_, patch) => (current = { ...current, ...patch }));
    const saved = [
      { name: 'CLOUDFACT_KEY', type: 'secret_text' },
      { name: 'CLOUDFACT_KEY_EXPIRES', type: 'plain_text', text: expiresAt },
      { name: 'ASSETS', type: 'assets' },
      { name: 'SESSION_LIMIT', type: 'ratelimit' },
    ];
    const api = vi.fn(async (url: Parameters<typeof fetch>[0], opts?: RequestInit) => {
      if (opts?.method === 'PATCH') {
        const patch = JSON.parse(String((opts.body as FormData).get('settings')));
        expect(patch.bindings.slice(2)).toEqual([
          { name: 'ASSETS', type: 'inherit' },
          { name: 'SESSION_LIMIT', type: 'inherit' },
        ]);
        expect(patch.bindings[0].type).toBe('secret_text');
        expect(patch.bindings[0].text).not.toBe(expired.key);
        expect(Date.parse(patch.bindings[1].text)).toBeGreaterThan(Date.now());
        return Response.json({ success: true, result: patch });
      }
      return Response.json({
        success: true,
        result: String(url).endsWith('/subdomain') ? { enabled: true } : { tags: ['cloudfact', 'cloudfact:vis:private'], bindings: saved },
      });
    });
    const result = await renewLink('sample', expiresAt, client, api);
    expect(result.href).toBe(current.privateUrl);
    expect(renewalDuration(current)).toBe(7 * 86400000);
    await expect(renewLink('sample', expiresAt, client, api)).rejects.toThrow();
    expect(api.mock.calls.filter(([, req]) => req?.method === 'PATCH')).toHaveLength(1);
  });
  it('refuses to rotate a live, stale, disabled, public or differently protected target', async () => {
    const read = vi.spyOn(state, 'readState').mockReturnValue(expired);
    const write = vi.spyOn(state, 'patchState').mockReturnValue(expired);
    for (const settings of [
      { tags: ['cloudfact', 'cloudfact:vis:private', 'cloudfact:off'] },
      { tags: ['cloudfact', 'cloudfact:vis:access'] },
      { tags: ['cloudfact', 'cloudfact:vis:private'] },
    ]) {
      const send = vi.fn(async () =>
        Response.json({
          success: true,
          result: {
            enabled: true,
            bindings: [
              { type: 'secret_text', name: 'CLOUDFACT_KEY' },
              { type: 'plain_text', name: 'CLOUDFACT_KEY_EXPIRES', text: 'changed' },
            ],
            ...settings,
          },
        }),
      );
      await expect(renewLink('sample', expiresAt, client, send)).rejects.toThrow();
      expect(send).toHaveBeenCalledTimes(2);
    }
    const send = vi.fn();
    for (const row of [
      { ...expired, status: 'stopped' as const },
      { ...expired, keyExpiresAt: new Date(Date.now() + 1000000).toISOString() },
      { ...expired, control: true },
    ]) {
      read.mockReturnValue(row);
      await expect(renewLink('sample', row.keyExpiresAt!, client, send)).rejects.toThrow();
    }
    expect(send).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });
});
