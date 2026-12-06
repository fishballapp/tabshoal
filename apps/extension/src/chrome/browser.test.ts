import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GroupId, NO_GROUP, TabId, WindowId } from '../grouping/plan';
import { titleFor } from '../grouping/site';
import { applyOperation, isOurEcho, takeSnapshot } from './browser';
import { loadSession, saveSession } from './session';

type StoredTab = {
  id: number;
  pinned: boolean;
  groupId: number;
};

type FakeWindow = {
  id?: number;
  tabs?: Partial<chrome.tabs.Tab>[];
};

let sessionStorage: Map<string, unknown>;
let tabsById: Map<number, StoredTab>;
let groupTabsMock: ReturnType<typeof vi.fn<(options: chrome.tabs.GroupOptions) => Promise<number>>>;
let ungroupTabsMock: ReturnType<
  typeof vi.fn<(tabIds: number | [number, ...number[]]) => Promise<void>>
>;
let updateGroupMock: ReturnType<
  typeof vi.fn<(groupId: number, properties: chrome.tabGroups.UpdateProperties) => Promise<void>>
>;
let moveGroupMock: ReturnType<
  typeof vi.fn<(groupId: number, properties: chrome.tabGroups.MoveProperties) => Promise<void>>
>;
let getAllWindowsMock: ReturnType<typeof vi.fn<() => Promise<FakeWindow[]>>>;
let queryGroupsMock: ReturnType<typeof vi.fn<() => Promise<chrome.tabGroups.TabGroup[]>>>;

beforeEach(() => {
  sessionStorage = new Map();
  tabsById = new Map();
  groupTabsMock = vi.fn(async () => 42);
  ungroupTabsMock = vi.fn(async () => undefined);
  updateGroupMock = vi.fn(async () => undefined);
  moveGroupMock = vi.fn(async () => undefined);
  getAllWindowsMock = vi.fn(async () => []);
  queryGroupsMock = vi.fn(async () => []);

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
    tabs: {
      get: async (tabId: number) => {
        const storedTab = tabsById.get(tabId);
        if (storedTab === undefined) throw new Error(`No tab with id: ${tabId}.`);
        return storedTab;
      },
      group: groupTabsMock,
      ungroup: ungroupTabsMock,
    },
    tabGroups: {
      update: updateGroupMock,
      move: moveGroupMock,
      query: queryGroupsMock,
    },
    windows: {
      getAll: getAllWindowsMock,
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('takeSnapshot', () => {
  it('sorts tabs by index, prefers pendingUrl, decodes splitViewId, and scopes groups by window', async () => {
    getAllWindowsMock.mockResolvedValue([
      {
        id: 1,
        tabs: [
          {
            id: 20,
            index: 2,
            url: 'https://old.example/',
            pendingUrl: 'https://next.example/',
            groupId: 7,
            pinned: false,
            active: true,
            splitViewId: 99,
          },
          {
            id: 10,
            index: 0,
            url: 'https://pinned.example/',
            groupId: -1,
            pinned: true,
            active: false,
            splitViewId: -1,
          },
          {
            index: 1,
            url: 'https://missing-id.example/',
            groupId: -1,
            pinned: false,
            active: false,
          },
        ],
      },
      { tabs: [] },
    ]);
    queryGroupsMock.mockResolvedValue([
      {
        id: 7,
        windowId: 1,
        title: titleFor('next.example', 'name'),
        collapsed: true,
        color: 'blue',
        shared: false,
      },
      { id: 8, windowId: 2, title: 'other window', collapsed: false, color: 'grey', shared: false },
    ]);

    expect(await takeSnapshot()).toEqual([
      {
        id: WindowId(1),
        tabs: [
          {
            id: TabId(10),
            url: 'https://pinned.example/',
            groupId: NO_GROUP,
            isPinned: true,
            isActive: false,
            isInSplitView: false,
          },
          {
            id: TabId(20),
            url: 'https://next.example/',
            groupId: GroupId(7),
            isPinned: false,
            isActive: true,
            isInSplitView: true,
          },
        ],
        groups: [
          {
            id: GroupId(7),
            title: titleFor('next.example', 'name'),
            isCollapsed: true,
          },
        ],
      },
    ]);
  });
});

describe('isOurEcho and applyOperation', () => {
  it('matches expected group echoes only while create, move, and ungroup are in flight', async () => {
    tabsById.set(1, { id: 1, pinned: false, groupId: -1 });
    tabsById.set(2, { id: 2, pinned: false, groupId: -1 });

    const observedEchoes: Record<string, boolean> = {};
    groupTabsMock.mockImplementationOnce(async () => {
      observedEchoes.createNewGroup = isOurEcho(TabId(1), GroupId(42));
      observedEchoes.createNoGroup = isOurEcho(TabId(1), NO_GROUP);
      observedEchoes.createOtherTab = isOurEcho(TabId(99), GroupId(42));
      return 42;
    });
    await applyOperation({
      type: 'create',
      windowId: WindowId(1),
      tabIds: [TabId(1), TabId(2)],
      title: titleFor('a.com', 'name'),
      color: 'blue',
      isCollapsed: false,
    });
    expect(observedEchoes).toEqual({
      createNewGroup: true,
      createNoGroup: false,
      createOtherTab: false,
    });
    expect(isOurEcho(TabId(1), GroupId(42))).toBe(false);

    groupTabsMock.mockImplementationOnce(async () => {
      expect(isOurEcho(TabId(1), GroupId(7))).toBe(true);
      expect(isOurEcho(TabId(1), GroupId(8))).toBe(false);
      return 7;
    });
    await applyOperation({ type: 'move', groupId: GroupId(7), tabIds: [TabId(1)] });
    expect(isOurEcho(TabId(1), GroupId(7))).toBe(false);

    ungroupTabsMock.mockImplementationOnce(async () => {
      expect(isOurEcho(TabId(1), NO_GROUP)).toBe(true);
      expect(isOurEcho(TabId(1), GroupId(7))).toBe(false);
    });
    await applyOperation({ type: 'ungroup', tabIds: [TabId(1)] });
    expect(isOurEcho(TabId(1), NO_GROUP)).toBe(false);
  });

  it('clears pending echo marks when Chrome rejects a group edit', async () => {
    tabsById.set(1, { id: 1, pinned: false, groupId: -1 });
    groupTabsMock.mockRejectedValueOnce(new Error('Tab moved to another window.'));

    await expect(
      applyOperation({ type: 'move', groupId: GroupId(7), tabIds: [TabId(1)] }),
    ).rejects.toThrow('Tab moved to another window.');
    expect(isOurEcho(TabId(1), GroupId(7))).toBe(false);
  });

  it('filters out tabs pinned or closed after snapshot, and skips tabs.group when none remain', async () => {
    tabsById.set(1, { id: 1, pinned: true, groupId: -1 });
    tabsById.set(2, { id: 2, pinned: false, groupId: -1 });
    // Tab 3 is absent (closed between snapshot and apply).

    await applyOperation({
      type: 'create',
      windowId: WindowId(1),
      tabIds: [TabId(1), TabId(2), TabId(3)],
      title: titleFor('a.com', 'name'),
      color: 'blue',
      isCollapsed: false,
    });
    expect(groupTabsMock).toHaveBeenCalledWith({
      tabIds: [2],
      createProperties: { windowId: 1 },
    });

    groupTabsMock.mockClear();
    await applyOperation({ type: 'move', groupId: GroupId(7), tabIds: [TabId(1), TabId(3)] });
    expect(groupTabsMock).not.toHaveBeenCalled();
  });

  it('marks a created group provisional before titling and clears the mark once titling succeeds', async () => {
    tabsById.set(1, { id: 1, pinned: false, groupId: -1 });
    tabsById.set(2, { id: 2, pinned: false, groupId: -1 });
    groupTabsMock.mockResolvedValueOnce(55);

    const provisionalDuringUpdate: GroupId[] = [];
    updateGroupMock.mockImplementationOnce(async () => {
      const { provisionalGroupIds } = await loadSession();
      provisionalDuringUpdate.push(...provisionalGroupIds);
    });

    await applyOperation({
      type: 'create',
      windowId: WindowId(1),
      tabIds: [TabId(1), TabId(2)],
      title: titleFor('a.com', 'name'),
      color: 'blue',
      isCollapsed: true,
    });

    expect(provisionalDuringUpdate).toEqual([GroupId(55)]);
    expect((await loadSession()).provisionalGroupIds).toEqual(new Set());
  });

  it('retains the provisional mark when titling a created group fails', async () => {
    tabsById.set(1, { id: 1, pinned: false, groupId: -1 });
    tabsById.set(2, { id: 2, pinned: false, groupId: -1 });
    groupTabsMock.mockResolvedValueOnce(56);
    updateGroupMock.mockRejectedValueOnce(new Error('No group with id: 56.'));

    await expect(
      applyOperation({
        type: 'create',
        windowId: WindowId(1),
        tabIds: [TabId(1), TabId(2)],
        title: titleFor('a.com', 'name'),
        color: 'blue',
        isCollapsed: false,
      }),
    ).rejects.toThrow('No group with id: 56.');

    expect((await loadSession()).provisionalGroupIds).toEqual(new Set([GroupId(56)]));
  });

  it('retries titling while a tab is dragged and clears the provisional mark on recovery', async () => {
    vi.useFakeTimers();
    tabsById.set(1, { id: 1, pinned: false, groupId: -1 });
    groupTabsMock.mockResolvedValueOnce(57);
    updateGroupMock
      .mockRejectedValueOnce(
        new Error('Tabs cannot be edited right now (user may be dragging a tab).'),
      )
      .mockResolvedValueOnce(undefined);

    const pendingCreate = applyOperation({
      type: 'create',
      windowId: WindowId(1),
      tabIds: [TabId(1)],
      title: titleFor('a.com', 'name'),
      color: 'blue',
      isCollapsed: false,
    });

    await vi.advanceTimersByTimeAsync(99);
    expect(updateGroupMock).toHaveBeenCalledTimes(1);
    expect((await loadSession()).provisionalGroupIds).toEqual(new Set([GroupId(57)]));

    await vi.advanceTimersByTimeAsync(1);
    await pendingCreate;
    expect(updateGroupMock).toHaveBeenCalledTimes(2);
    expect((await loadSession()).provisionalGroupIds).toEqual(new Set());
  });

  it('clears a provisional mark on update only when setting a title', async () => {
    await saveSession({ provisionalGroupIds: new Set([GroupId(60)]) });

    await applyOperation({ type: 'update', groupId: GroupId(60), isCollapsed: true });
    expect((await loadSession()).provisionalGroupIds).toEqual(new Set([GroupId(60)]));

    await applyOperation({
      type: 'update',
      groupId: GroupId(60),
      title: titleFor('a.com', 'name'),
    });
    expect((await loadSession()).provisionalGroupIds).toEqual(new Set());
  });
});
