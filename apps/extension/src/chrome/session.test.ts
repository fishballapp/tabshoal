import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GroupId, TabId, WindowId } from '../grouping/plan';
import { isUntrackedAfterMove, loadSession, saveSession } from './session';

const move = (overrides: Partial<Parameters<typeof isUntrackedAfterMove>[0]>) =>
  isUntrackedAfterMove({
    wasInOurGroup: false,
    isInOurGroup: false,
    isPinned: false,
    wasUntracked: false,
    ...overrides,
  });

describe('isUntrackedAfterMove', () => {
  it('untracks a tab dragged out of one of our groups, or ungrouped from its menu', () => {
    expect(move({ wasInOurGroup: true })).toBe(true);
  });

  it('keeps tracking a tab moved directly from one of our groups into another', () => {
    expect(move({ wasInOurGroup: true, isInOurGroup: true })).toBe(false);
  });

  it('keeps tracking a tab Chrome ungrouped because it was pinned', () => {
    expect(move({ wasInOurGroup: true, isPinned: true })).toBe(false);
  });

  it('tracks a tab again once it is dragged into one of our groups', () => {
    expect(move({ isInOurGroup: true, wasUntracked: true })).toBe(false);
  });

  it('leaves a tab moved between the user’s own groups as it was', () => {
    expect(move({ wasUntracked: true })).toBe(true);
    expect(move({})).toBe(false);
  });
});

describe('loadSession and saveSession', () => {
  let sessionStorage: Map<string, unknown>;

  beforeEach(() => {
    sessionStorage = new Map();
    vi.stubGlobal('chrome', {
      storage: {
        session: {
          get: async (keys: readonly string[]) =>
            Object.fromEntries(
              keys
                .filter(key => sessionStorage.has(key))
                .map(key => [key, structuredClone(sessionStorage.get(key))]),
            ),
          set: async (entries: Record<string, unknown>) => {
            for (const [key, value] of Object.entries(entries)) {
              sessionStorage.set(key, JSON.parse(JSON.stringify(value)));
            }
          },
        },
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('round-trips sets and maps through chrome.storage.session without clobbering omitted keys', async () => {
    const leftAtEpochMs = Temporal.Instant.from('2026-06-15T12:00:00Z').epochMilliseconds;
    await saveSession({
      untrackedTabIds: new Set([TabId(1), TabId(2)]),
      pausedWindowIds: new Set([WindowId(9)]),
      provisionalGroupIds: new Set([GroupId(7)]),
      openerByTabId: new Map([[TabId(2), TabId(1)]]),
      lastActiveTabByWindowId: new Map([[WindowId(9), TabId(2)]]),
      leftAtByTabId: new Map([[TabId(1), leftAtEpochMs]]),
    });
    await saveSession({ ourTabIds: new Set([TabId(5)]) });

    expect(await loadSession()).toEqual({
      untrackedTabIds: new Set([TabId(1), TabId(2)]),
      pausedWindowIds: new Set([WindowId(9)]),
      ourTabIds: new Set([TabId(5)]),
      provisionalGroupIds: new Set([GroupId(7)]),
      openerByTabId: new Map([[TabId(2), TabId(1)]]),
      lastActiveTabByWindowId: new Map([[WindowId(9), TabId(2)]]),
      leftAtByTabId: new Map([[TabId(1), leftAtEpochMs]]),
    });
  });

  it('resets only malformed fields when rehydrating session storage', async () => {
    sessionStorage.set('untrackedTabIds', 'corrupt');
    sessionStorage.set('openerByTabId', [[1]]);
    sessionStorage.set('leftAtByTabId', [[1, 12.5]]);
    sessionStorage.set('pausedWindowIds', [3]);

    expect(await loadSession()).toEqual({
      untrackedTabIds: new Set(),
      pausedWindowIds: new Set([WindowId(3)]),
      ourTabIds: new Set(),
      provisionalGroupIds: new Set(),
      openerByTabId: new Map(),
      lastActiveTabByWindowId: new Map(),
      leftAtByTabId: new Map(),
    });
  });
});
