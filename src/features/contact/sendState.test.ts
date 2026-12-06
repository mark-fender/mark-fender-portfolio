import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { atLeast, isBusy, sendReducer, type SendEvent, type SendStatus } from './sendState';

const run = (from: SendStatus, ...events: SendEvent['type'][]) =>
  events.reduce((status, type) => sendReducer(status, { type }), from);

describe('sendReducer', () => {
  it('goes idle → sending → sent', () => {
    expect(run('idle', 'submit')).toBe('sending');
    expect(run('idle', 'submit', 'success')).toBe('sent');
  });

  it('goes back to idle on a failure, ready to send again', () => {
    expect(run('idle', 'submit', 'failure')).toBe('idle');
    expect(run('idle', 'submit', 'failure', 'submit')).toBe('sending');
  });

  it('ignores a second submit while sending or after sent', () => {
    expect(run('sending', 'submit')).toBe('sending');
    expect(run('sent', 'submit')).toBe('sent');
  });

  it('returns to idle when the visitor edits after sent', () => {
    expect(run('sent', 'edit')).toBe('idle');
    expect(run('sending', 'edit')).toBe('sending');
    expect(run('idle', 'edit')).toBe('idle');
  });

  it('only settles a request that is in flight', () => {
    expect(run('idle', 'success')).toBe('idle');
    expect(run('sent', 'failure')).toBe('sent');
  });

  it('is busy only while sending and after sent', () => {
    expect((['idle', 'sending', 'sent'] as const).map(isBusy)).toEqual([false, true, true]);
  });
});

describe('atLeast', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const settledAfter = async (promise: Promise<unknown>) => {
    let settled = false;
    const done = promise.then(
      () => (settled = true),
      () => (settled = true),
    );
    await vi.advanceTimersByTimeAsync(599);
    const early = settled;
    await vi.advanceTimersByTimeAsync(1);
    await done;
    return { early, settled };
  };

  it('holds a fast success for the minimum time', async () => {
    const promise = atLeast(Promise.resolve('ok'), 600);
    expect(await settledAfter(promise)).toEqual({ early: false, settled: true });
    await expect(promise).resolves.toBe('ok');
  });

  it('holds a fast failure for the minimum time, then rejects', async () => {
    const promise = atLeast(Promise.reject(new Error('offline')), 600);
    promise.catch(() => {});
    expect(await settledAfter(promise)).toEqual({ early: false, settled: true });
    await expect(promise).rejects.toThrow('offline');
  });

  it('does not add time to a slow request', async () => {
    const slow = new Promise((resolve) => setTimeout(() => resolve('late'), 1000));
    const promise = atLeast(slow, 600);
    await vi.advanceTimersByTimeAsync(1000);
    await expect(promise).resolves.toBe('late');
  });
});
