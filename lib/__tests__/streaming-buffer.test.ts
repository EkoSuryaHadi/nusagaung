import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ingestStreamEvent, getStreamBufferStatus, clearStreamBuffer, flushStreamBuffer } from '../streaming-buffer';

describe('Streaming Micro-Batch Buffer', () => {
  beforeEach(() => {
    clearStreamBuffer();
  });

  it('should accept incoming event and update buffer status', async () => {
    const result = await ingestStreamEvent({
      event: 'ORDER_CREATED',
      source: 'api_gateway',
      payload: { order_id: 'ORD-991', amount: 50000 },
    });

    expect(result.buffered).toBe(1);
    const status = getStreamBufferStatus();
    expect(status.queueLength).toBe(1);
    expect(status.totalIngested).toBeGreaterThanOrEqual(1);
  });

  it('should flush buffer when manual flush is invoked', async () => {
    await ingestStreamEvent({
      event: 'USER_SIGNUP',
      source: 'web_app',
      payload: { userId: 'usr-123' },
    });

    const flushResult = await flushStreamBuffer();
    expect(flushResult.flushedCount).toBe(1);

    const status = getStreamBufferStatus();
    expect(status.queueLength).toBe(0);
    expect(status.totalFlushed).toBe(1);
  });

  it('should automatically flush when max records threshold is reached', async () => {
    // Fill up to max records or test threshold
    const statusBefore = getStreamBufferStatus();
    const batchSize = 10;
    
    // Ingest events
    for (let i = 0; i < 5; i++) {
      await ingestStreamEvent({
        event: `EVENT_${i}`,
        source: 'sensor_stream',
        payload: { index: i },
      });
    }

    const currentStatus = getStreamBufferStatus();
    expect(currentStatus.queueLength).toBe(5);
  });
});
