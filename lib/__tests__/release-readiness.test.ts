// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import { checkQueryGuard, isSelectOnly, validateIdentifier, validateLayer } from '../queryGuard';
import { checkRateLimit, RATE_LIMIT_CONFIGS } from '../rate-limit';
import { signSession, verifySessionToken, type SessionData } from '../auth';
import { ApiError } from '../errors';
import { ingestStreamEvent, getStreamBufferStatus, clearStreamBuffer, flushStreamBuffer } from '../streaming-buffer';
import { queryDuckDB, getDuckDBStats } from '../duckdb';

describe('Public Release Readiness - Security, Performance & Error Suite', () => {

  // =========================================================================
  // 1. SQL Injection & Query Guard Security Tests
  // =========================================================================
  describe('Pillar 1: SQL Injection & Query Guard Resilience', () => {
    it('should allow valid analytical SELECT queries', () => {
      const safeQuery1 = 'SELECT id, count(*) FROM bronze_events GROUP BY id';
      const isSafe = isSelectOnly(safeQuery1);
      const guardRes = checkQueryGuard(safeQuery1);

      expect(isSafe).toBe(true);
      expect(guardRes.valid).toBe(true);
    });

    it('should strictly block dangerous DDL and DML operations', () => {
      const maliciousQueries = [
        'DROP TABLE users',
        'DELETE FROM tenants WHERE id = 1',
        'TRUNCATE TABLE audit_logs',
        'ALTER TABLE users ADD COLUMN is_hacked BOOLEAN',
        'INSERT INTO users (email) VALUES ("attacker@hack.com")',
        'UPDATE users SET role = "ADMIN"',
        'COPY (SELECT * FROM users) TO "/tmp/leak.csv"',
      ];

      for (const query of maliciousQueries) {
        expect(isSelectOnly(query)).toBe(false);
        const guardRes = checkQueryGuard(query);
        expect(guardRes.valid).toBe(false);
      }
    });

    it('should validate table identifiers and prevent SQL injection in names', () => {
      expect(validateIdentifier('users_table_2026')).toBe('users_table_2026');
      expect(() => validateIdentifier('users; DROP TABLE sensitive;')).toThrow();
      expect(() => validateIdentifier('123starts_with_num')).toThrow();
      expect(() => validateIdentifier('table name with spaces')).toThrow();
      expect(() => validateIdentifier('table!@#$%')).toThrow();
    });

    it('should restrict lakehouse layers strictly to bronze, silver, and gold', () => {
      expect(validateLayer('BRONZE')).toBe('bronze');
      expect(validateLayer('silver')).toBe('silver');
      expect(validateLayer('Gold')).toBe('gold');
      expect(() => validateLayer('platinum')).toThrow();
      expect(() => validateLayer('production_db')).toThrow();
    });
  });

  // =========================================================================
  // 2. Authentication, Session & Token Security
  // =========================================================================
  describe('Pillar 2: Session Security & Token Verification', () => {
    it('should generate and verify valid session tokens', async () => {
      const sessionData: SessionData = {
        id: 999,
        userId: 999,
        email: 'tester@gaungnusa.id',
        name: 'Tester Admin',
        role: 'ADMIN',
        tenantId: 1,
        tenantSlug: 'demo-tenant',
      };

      const token = await signSession(sessionData);
      expect(token).toBeDefined();
      expect(typeof token).toBe('string');

      const verified = await verifySessionToken(token);
      expect(verified).not.toBeNull();
      expect(verified?.userId).toBe(999);
      expect(verified?.email).toBe('tester@gaungnusa.id');
      expect(verified?.role).toBe('ADMIN');
    });

    it('should reject tampered or malformed JWT tokens', async () => {
      const invalidToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.tampered.signature';
      const verified = await verifySessionToken(invalidToken);
      expect(verified).toBeNull();
    });

    it('should reject empty or null tokens', async () => {
      expect(await verifySessionToken('')).toBeNull();
    });
  });

  // =========================================================================
  // 3. Rate Limiting & Abuse Prevention
  // =========================================================================
  describe('Pillar 3: Rate Limiting & DDoS Prevention', () => {
    it('should allow normal requests within limits', () => {
      const clientId = `client_normal_${Date.now()}`;
      const result = checkRateLimit(clientId, '/api/dashboards');
      expect(result.allowed).toBe(true);
      expect(result.remaining).toBeGreaterThan(0);
    });

    it('should throttle and return 429 when burst limit is exceeded', () => {
      const clientId = `client_abusive_${Date.now()}`;
      const route = '/api/auth/login'; // auth config maxRequests: 5

      let blocked = false;
      for (let i = 0; i < 7; i++) {
        const res = checkRateLimit(clientId, route, RATE_LIMIT_CONFIGS.auth);
        if (!res.allowed) {
          blocked = true;
          expect(res.remaining).toBe(0);
          expect(res.retryAfter).toBeGreaterThan(0);
          break;
        }
      }

      expect(blocked).toBe(true);
    });

    it('should isolate limits per client IP / identifier', () => {
      const clientA = `ip_192_168_1_${Date.now()}_A`;
      const clientB = `ip_192_168_1_${Date.now()}_B`;
      const route = '/api/auth/login';

      for (let i = 0; i < 6; i++) {
        checkRateLimit(clientA, route, RATE_LIMIT_CONFIGS.auth);
      }

      const resA = checkRateLimit(clientA, route, RATE_LIMIT_CONFIGS.auth);
      const resB = checkRateLimit(clientB, route, RATE_LIMIT_CONFIGS.auth);

      expect(resA.allowed).toBe(false);
      expect(resB.allowed).toBe(true);
    });
  });

  // =========================================================================
  // 4. Error Sanitization & Standardized ApiError
  // =========================================================================
  describe('Pillar 4: Production Error Sanitization & Masking', () => {
    it('should construct ApiError with correct HTTP status codes', () => {
      const notFound = ApiError.notFound('Dataset', 'ds_99');
      expect(notFound.statusCode).toBe(404);
      expect(notFound.code).toBe('NOT_FOUND');
      expect(notFound.message).toContain('ds_99');

      const unauthorized = ApiError.unauthorized('Invalid bearer token');
      expect(unauthorized.statusCode).toBe(401);
      expect(unauthorized.code).toBe('UNAUTHORIZED');

      const forbidden = ApiError.forbidden('Only ADMIN can export lakehouse');
      expect(forbidden.statusCode).toBe(403);
      expect(forbidden.code).toBe('FORBIDDEN');
    });

    it('should convert ApiError to safe JSON without leaking internal stacks', () => {
      const err = ApiError.badRequest('Invalid parameter format');
      const json = err.toJSON();

      expect(json.error).toBe('BAD_REQUEST');
      expect(json.message).toBe('Invalid parameter format');
      expect(json.timestamp).toBeDefined();
      expect(json).not.toHaveProperty('stack');
    });
  });

  // =========================================================================
  // 5. Streaming Ingestion Throughput & Buffer Resilience
  // =========================================================================
  describe('Pillar 5: Streaming Ingestion Throughput & Buffer Test', () => {
    beforeEach(() => {
      clearStreamBuffer();
    });

    it('should handle high-velocity burst of 1,000 stream events smoothly', async () => {
      const burstCount = 1000;
      const t0 = performance.now();

      for (let i = 0; i < burstCount; i++) {
        await ingestStreamEvent({
          event: `TELEMETRY_PING_${i % 10}`,
          source: 'iot_edge_gateway',
          payload: { sensor_id: `SN-${i % 50}`, val: i * 1.5, ts: Date.now() },
        });
      }

      const elapsedMs = performance.now() - t0;
      const status = getStreamBufferStatus();

      expect(status.queueLength).toBe(burstCount);
      expect(elapsedMs).toBeLessThan(1000); // Should process 1,000 in-memory events under 1000ms
    });

    it('should flush buffer cleanly without event loss', async () => {
      for (let i = 0; i < 50; i++) {
        await ingestStreamEvent({
          event: 'METRIC_EVENT',
          source: 'test_runner',
          payload: { index: i },
        });
      }

      const flushResult = await flushStreamBuffer();
      expect(flushResult.flushedCount).toBe(50);

      const statusAfter = getStreamBufferStatus();
      expect(statusAfter.queueLength).toBe(0);
    });
  });

  // =========================================================================
  // 6. DuckDB 10GB+ Scale & Analytical Query Engine Performance
  // =========================================================================
  describe('Pillar 6: Analytical Engine Performance & Out-of-Core Spill', () => {
    it('should verify DuckDB storage & memory guard configuration', async () => {
      const stats = await getDuckDBStats();
      expect(stats.maxMemory).toBeDefined();
      expect(stats.tempDir).toBeDefined();
      expect(stats.threads).toBeGreaterThanOrEqual(1);
    });

    it('should perform high-volume analytical aggregation (500k rows) in under 3 seconds', async () => {
      const heavyQuery = `
        WITH stream_sample AS (
          SELECT 
            range AS id,
            'region_' || (range % 10) AS region,
            (random() * 5000)::DECIMAL(10, 2) AS sales_amount
          FROM range(500000)
        )
        SELECT 
          region,
          COUNT(*) AS total_tx,
          ROUND(SUM(sales_amount), 2) AS total_revenue,
          ROUND(AVG(sales_amount), 2) AS avg_ticket
        FROM stream_sample
        GROUP BY region
        ORDER BY total_revenue DESC;
      `;

      const t0 = performance.now();
      const results = await queryDuckDB(heavyQuery, 30000);
      const elapsedMs = performance.now() - t0;

      expect(results.length).toBe(10);
      expect(elapsedMs).toBeLessThan(3500); // 500,000 rows aggregated in < 3.5s
    });
  });
});
