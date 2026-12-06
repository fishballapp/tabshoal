import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { retryWhileDragging } from './dragging';

const DRAGGING_ERROR_MESSAGE = 'Tabs cannot be edited right now (user may be dragging a tab).';
const draggingError = () => new Error(DRAGGING_ERROR_MESSAGE);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('retryWhileDragging', () => {
  it('waits each delay while the user drags, then succeeds without running unused delays', async () => {
    const call = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(draggingError())
      .mockRejectedValueOnce(draggingError())
      .mockResolvedValue('done');

    const pendingResult = retryWhileDragging(call, [100, 200, 400]);
    expect(call).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(99);
    expect(call).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(call).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(199);
    expect(call).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(call).toHaveBeenCalledTimes(3);

    await expect(pendingResult).resolves.toBe('done');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rethrows the dragging error after exhausting every delay', async () => {
    const call = vi.fn<() => Promise<string>>().mockRejectedValue(draggingError());

    const rejection = expect(retryWhileDragging(call, [100, 200])).rejects.toThrow(
      DRAGGING_ERROR_MESSAGE,
    );
    expect(call).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(100);
    expect(call).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(200);
    expect(call).toHaveBeenCalledTimes(3);

    await rejection;
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rethrows non-dragging errors immediately without scheduling a retry', async () => {
    const call = vi.fn<() => Promise<string>>().mockRejectedValue(new Error('No tab with id: 4.'));

    await expect(retryWhileDragging(call, [100, 200])).rejects.toThrow('No tab with id: 4.');
    expect(call).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
