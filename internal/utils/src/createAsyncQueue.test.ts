import { describe, expect, it } from 'vitest';
import { createAsyncQueue } from './createAsyncQueue';

describe('createAsyncQueue', () => {
  it('runs tasks strictly in enqueue order, one at a time', async () => {
    const enqueue = createAsyncQueue();
    const events: string[] = [];
    const firstStarted = Promise.withResolvers<void>();
    const releaseFirst = Promise.withResolvers<void>();

    const first = enqueue(async () => {
      events.push('a:start');
      firstStarted.resolve();
      await releaseFirst.promise;
      events.push('a:end');
      return 'a';
    });
    const second = enqueue(() => {
      events.push('b:start', 'b:end');
      return 'b';
    });
    const third = enqueue(() => {
      events.push('c:start', 'c:end');
      return 'c';
    });

    await firstStarted.promise;
    await Promise.resolve();
    expect(events).toEqual(['a:start']);

    releaseFirst.resolve();
    await expect(Promise.all([first, second, third])).resolves.toEqual(['a', 'b', 'c']);
    expect(events).toEqual(['a:start', 'a:end', 'b:start', 'b:end', 'c:start', 'c:end']);
  });

  it('propagates a rejection to its caller without wedging the queue', async () => {
    const enqueue = createAsyncQueue();
    const failing = enqueue(() => Promise.reject(new Error('boom')));
    const following = enqueue(() => 'ok');
    await expect(failing).rejects.toThrow('boom');
    await expect(following).resolves.toBe('ok');
  });

  it('captures a synchronous throw as a rejection', async () => {
    const enqueue = createAsyncQueue();
    const throwing = enqueue(() => {
      throw new Error('sync boom');
    });
    await expect(throwing).rejects.toThrow('sync boom');
    await expect(enqueue(() => 'still fine')).resolves.toBe('still fine');
  });
});
