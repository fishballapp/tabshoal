import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Licence } from './entitlement';
import { loadLicensing, recordInstall, saveLicence } from './store';
import { createLicenceWorker } from './worker';

const DAY_MS = 24 * 60 * 60 * 1000;
const BASE_TIME = Temporal.Instant.from('2026-10-01T00:00:00Z').epochMilliseconds;

const SERVER = {
  api: 'https://polar.test',
  organizationId: 'org-1',
  benefitIds: ['benefit-a'],
} as const;

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

let storageData: Map<string, unknown>;

beforeEach(() => {
  storageData = new Map();
  vi.useFakeTimers();
  vi.setSystemTime(BASE_TIME);
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: async (keys: string | readonly string[]) => {
          const requested = Array.isArray(keys) ? keys : [keys];
          return Object.fromEntries(
            requested.filter(key => storageData.has(key)).map(key => [key, storageData.get(key)]),
          );
        },
        set: async (entries: Record<string, unknown>) => {
          for (const [key, value] of Object.entries(entries)) storageData.set(key, value);
        },
      },
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('store', () => {
  it('records installedAt once without resetting the trial clock on later runs', async () => {
    await recordInstall(BASE_TIME);
    await recordInstall(BASE_TIME + 5 * DAY_MS);

    expect(await loadLicensing(BASE_TIME + 10 * DAY_MS)).toEqual({
      installedAt: BASE_TIME,
      licence: undefined,
    });
  });

  it('falls back safely when stored install timestamp or licence is corrupt', async () => {
    storageData.set('installedAt', 'not-an-integer');
    storageData.set('licence', { key: 'K', status: 'unknown-status' });

    expect(await loadLicensing(BASE_TIME)).toEqual({
      installedAt: BASE_TIME,
      licence: undefined,
    });
  });
});

describe('createLicenceWorker', () => {
  it('trims the entered key and stores a granted licence', async () => {
    const fetchMock = vi.fn<typeof globalThis.fetch>(async () =>
      jsonResponse(200, { status: 'granted', expires_at: null }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const worker = createLicenceWorker(SERVER);
    expect(await worker.activate('  KEY-123  ')).toBe('granted');
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      key: 'KEY-123',
      organization_id: 'org-1',
      benefit_id: 'benefit-a',
    });
    expect((await loadLicensing(BASE_TIME)).licence).toEqual({
      key: 'KEY-123',
      status: 'granted',
      grantedAt: BASE_TIME,
      nextCheckAt: BASE_TIME + DAY_MS,
    });
  });

  it('keeps an existing granted licence intact when activating a non-granted key', async () => {
    const existing: Licence = {
      key: 'PAID-KEY',
      status: 'granted',
      grantedAt: BASE_TIME,
      nextCheckAt: BASE_TIME + DAY_MS,
    };
    await saveLicence(existing);
    const worker = createLicenceWorker(SERVER);

    for (const [status, expected] of [
      [404, 'rejected'],
      [429, 'rate-limited'],
      [503, 'unreachable'],
    ] as const) {
      vi.stubGlobal(
        'fetch',
        vi.fn<typeof globalThis.fetch>(async () => jsonResponse(status, {})),
      );
      expect(await worker.activate('BAD-KEY')).toBe(expected);
      expect((await loadLicensing(BASE_TIME)).licence).toEqual(existing);
    }
  });

  it('skips re-checking before nextCheckAt and persists the updated status once due', async () => {
    const existing: Licence = {
      key: 'PAID-KEY',
      status: 'granted',
      grantedAt: BASE_TIME,
      nextCheckAt: BASE_TIME + DAY_MS,
    };
    await saveLicence(existing);
    const fetchMock = vi.fn<typeof globalThis.fetch>(async () => jsonResponse(404, {}));
    vi.stubGlobal('fetch', fetchMock);
    const worker = createLicenceWorker(SERVER);

    vi.setSystemTime(BASE_TIME + DAY_MS - 1);
    await worker.check();
    expect(fetchMock).not.toHaveBeenCalled();

    vi.setSystemTime(BASE_TIME + DAY_MS);
    await worker.check();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await loadLicensing(BASE_TIME + DAY_MS)).licence).toEqual({
      ...existing,
      status: 'ended',
      nextCheckAt: BASE_TIME + 2 * DAY_MS,
    });
  });

  it('serializes overlapping check and activate calls so a stale check cannot overwrite a fresh key', async () => {
    await saveLicence({
      key: 'OLD-KEY',
      status: 'granted',
      grantedAt: BASE_TIME - DAY_MS,
      nextCheckAt: BASE_TIME,
    });
    const checkStarted = Promise.withResolvers<void>();
    const releaseCheck = Promise.withResolvers<Response>();
    const fetchMock = vi.fn<typeof globalThis.fetch>(async (_, init) => {
      const { key } = JSON.parse(String(init?.body)) as { key: string };
      if (key === 'OLD-KEY') {
        checkStarted.resolve();
        return releaseCheck.promise;
      }
      return jsonResponse(200, { status: 'granted', expires_at: null });
    });
    vi.stubGlobal('fetch', fetchMock);
    const worker = createLicenceWorker(SERVER);

    const pendingCheck = worker.check();
    const pendingActivate = worker.activate('NEW-KEY');
    await checkStarted.promise;
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    releaseCheck.resolve(jsonResponse(404, {}));
    await pendingCheck;
    expect(await pendingActivate).toBe('granted');
    expect((await loadLicensing(BASE_TIME)).licence?.key).toBe('NEW-KEY');
    expect((await loadLicensing(BASE_TIME)).licence?.status).toBe('granted');
  });
});
