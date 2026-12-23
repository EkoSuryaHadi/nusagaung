import { describe, it, expect } from 'vitest';
import { getDuckDBStats, queryDuckDB } from '../duckdb';

describe('DuckDB Scaled Engine (10GB+ Out-of-Core Spill)', () => {
  it('should report persistent configuration and memory limits', async () => {
    const stats = await getDuckDBStats();
    expect(stats).toBeDefined();
    expect(stats.maxMemory).toBeDefined();
    expect(stats.tempDir).toBeDefined();
    expect(stats.dbPath).toBeDefined();
  });

  it('should execute basic queries with disk temporary configuration enabled', async () => {
    const rows = await queryDuckDB('SELECT 100 AS scale_value;');
    expect(rows).toEqual([{ scale_value: 100 }]);
  });
});
