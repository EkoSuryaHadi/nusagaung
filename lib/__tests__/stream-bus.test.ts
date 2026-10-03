import { describe, it, expect, vi } from 'vitest';
import { broadcastStreamEvent, registerStreamSubscriber, getStreamTelemetry } from '../stream-bus';

describe('Stream Event Broadcaster', () => {
  it('should deliver message to subscribers on specific channel', () => {
    const subscriber = vi.fn();
    const unsubscribe = registerStreamSubscriber('alerts', subscriber);

    broadcastStreamEvent('alerts', { severity: 'WARN', message: 'High memory usage' });

    expect(subscriber).toHaveBeenCalledWith({ severity: 'WARN', message: 'High memory usage' });
    unsubscribe();
  });

  it('should compute real-time telemetry metrics', () => {
    const telemetry = getStreamTelemetry();
    expect(telemetry).toHaveProperty('eventsPerSecond');
    expect(telemetry).toHaveProperty('activeSubscribers');
    expect(telemetry).toHaveProperty('uptimeSeconds');
  });

  it('should not notify subscriber after unsubscribing', () => {
    const subscriber = vi.fn();
    const unsubscribe = registerStreamSubscriber('telemetry', subscriber);
    unsubscribe();

    broadcastStreamEvent('telemetry', { ping: true });
    expect(subscriber).not.toHaveBeenCalled();
  });
});
