import * as Schema from 'effect/Schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  normaliseSiteEntry,
  type Settings,
  SettingsSchema,
  saveSettings,
} from './settings';

describe('settings', () => {
  it('defaults to a group per subdomain, two tabs, nothing excluded, short names, groups left as they are, closing returns to the opener', () => {
    expect(DEFAULT_SETTINGS).toEqual({
      groupBy: 'subdomain',
      minimumTabs: 2,
      neverGroup: [],
      titleStyle: 'name',
      shouldCollapseInactive: false,
      shouldKeepGroupsAtStart: false,
      shouldReturnToOpener: true,
    });
  });

  it('fills fields missing from older stored settings, including groupBy and shouldReturnToOpener', () => {
    expect(
      Schema.decodeSync(SettingsSchema)({ minimumTabs: 4, neverGroup: ['localhost'] }),
    ).toEqual({
      groupBy: 'subdomain',
      minimumTabs: 4,
      neverGroup: ['localhost'],
      titleStyle: 'name',
      shouldCollapseInactive: false,
      shouldKeepGroupsAtStart: false,
      shouldReturnToOpener: true,
    });
  });

  it.each([2, 10])('accepts minimumTabs at boundary %i', minimumTabs => {
    expect(Schema.decodeSync(SettingsSchema)({ minimumTabs }).minimumTabs).toBe(minimumTabs);
  });

  it.each([1, 11, 2.5])('rejects invalid minimumTabs %s', minimumTabs => {
    expect(() => Schema.decodeSync(SettingsSchema)({ minimumTabs })).toThrow(
      /at \["minimumTabs"\]/u,
    );
  });
});

describe('loadSettings and saveSettings', () => {
  let syncStorage: Map<string, unknown>;

  beforeEach(() => {
    syncStorage = new Map();
    vi.stubGlobal('chrome', {
      storage: {
        sync: {
          get: async (key: string) =>
            syncStorage.has(key) ? { [key]: structuredClone(syncStorage.get(key)) } : {},
          set: async (entries: Record<string, unknown>) => {
            for (const [key, value] of Object.entries(entries)) {
              syncStorage.set(key, JSON.parse(JSON.stringify(value)));
            }
          },
        },
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('round-trips saved settings through chrome.storage.sync', async () => {
    const customSettings: Settings = {
      groupBy: 'domain',
      minimumTabs: 5,
      neverGroup: ['localhost', 'mail.google.com'],
      titleStyle: 'domain',
      shouldCollapseInactive: true,
      shouldKeepGroupsAtStart: true,
      shouldReturnToOpener: false,
    };

    await saveSettings(customSettings);
    expect(await loadSettings()).toEqual(customSettings);
  });

  it.each([
    ['absent', undefined],
    ['out-of-range', { minimumTabs: 99 }],
    ['wrong type', 'corrupt'],
  ])('falls back to defaults when stored settings are %s', async (_label, storedValue) => {
    if (storedValue !== undefined) syncStorage.set('settings', storedValue);
    expect(await loadSettings()).toEqual(DEFAULT_SETTINGS);
  });
});

describe('normaliseSiteEntry', () => {
  it.each([
    ['localhost', 'localhost'],
    ['  Example.COM ', 'example.com'],
    ['https://mail.google.com/u/0', 'mail.google.com'],
    ['www.reddit.com', 'reddit.com'],
    ['localhost:3000', 'localhost'],
  ])('reads %j as %j', (entry, hostname) => {
    expect(normaliseSiteEntry(entry)).toBe(hostname);
  });

  it.each(['   ', 'not a host', 'file:///a.txt'])('returns undefined for %j', entry => {
    expect(normaliseSiteEntry(entry)).toBeUndefined();
  });
});
