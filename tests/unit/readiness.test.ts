import { expect, it, vi } from 'vitest';
import { createReadiness } from '../../src/config/readiness.js';

it('checks subscription live and refreshes failed SMTP verification after 30 seconds', async () => {
  vi.useFakeTimers();
  try {
    let subscribed = false;
    const verify = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(true);
    const ready = createReadiness({ smtp: { verify } }, () => subscribed);
    expect(await ready()).toBe(false);
    expect(verify).not.toHaveBeenCalled();
    subscribed = true;
    expect(await Promise.all([ready(), ready()])).toEqual([false, false]);
    expect(verify).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(30000);
    expect(await ready()).toBe(true);
    subscribed = false;
    expect(await ready()).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});
