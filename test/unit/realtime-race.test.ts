import { describe, expect, it, vi } from 'vitest';
import Coronet from '../../src/index';

describe('realtime subscribe race workaround', () => {
  it('resubmits when the base service reports unsent subscriptions', async () => {
    const pb = new Coronet('http://127.0.0.1:1');
    const rt = pb.realtime as any;
    // Simulate the race: the base subscribe only awaited a pending connect,
    // the connection is now up but the new topic was never sent.
    // not connected when the base subscribe looks (a connect is pending),
    // connected by the time it returns
    let reads = 0;
    Object.defineProperty(rt, 'isConnected', { get: () => reads++ > 0, configurable: true });
    rt.hasUnsentSubscriptions = vi.fn(() => true);
    rt.submitSubscriptions = vi.fn(async () => {});
    rt.connect = vi.fn(async () => {});
    rt.subscriptions = { PB_CONNECT: [() => {}] };
    await pb.realtime.subscribe('posts/*', () => {});
    expect(rt.submitSubscriptions).toHaveBeenCalledTimes(1);
  });

  it('does not resubmit when everything was sent', async () => {
    const pb = new Coronet('http://127.0.0.1:1');
    const rt = pb.realtime as any;
    Object.defineProperty(rt, 'isConnected', { get: () => true, configurable: true });
    const submit = vi.fn(async () => {});
    rt.submitSubscriptions = submit;
    rt.hasUnsentSubscriptions = vi.fn(() => false);
    rt.subscriptions = { 'posts/*': [() => {}] };
    // existing topic: base adds the listener without submitting
    rt.eventSource = { addEventListener: vi.fn() };
    await pb.realtime.subscribe('posts/*', () => {});
    expect(submit).not.toHaveBeenCalled();
  });
});
