import { describe, it, expect, beforeEach } from 'vitest';
import { checkRateLimit, getClientIdentifier, getRateLimitConfig, RATE_LIMIT_CONFIGS } from '../rate-limit';

describe('Rate Limiting', () => {
  beforeEach(() => {
    // Clear rate limit store between tests
    // Using internal reset by waiting for window to expire
  });

  describe('getRateLimitConfig', () => {
    it('should return auth config for login path', () => {
      const config = getRateLimitConfig('/api/auth/login');
      expect(config.maxRequests).toBe(5);
      expect(config.windowMs).toBe(60000);
    });

    it('should return auth config for register path', () => {
      const config = getRateLimitConfig('/api/auth/register');
      expect(config.maxRequests).toBe(5);
    });

    it('should return query config for lakehouse paths', () => {
      const config = getRateLimitConfig('/api/lakehouse/bronze/table1');
      expect(config.maxRequests).toBe(60);
    });

    it('should return default config for unknown paths', () => {
      const config = getRateLimitConfig('/api/unknown');
      expect(config.maxRequests).toBe(100);
    });
  });

  describe('getClientIdentifier', () => {
    it('should prefer user ID over IP', () => {
      const id = getClientIdentifier(123, '192.168.1.1', '10.0.0.1');
      expect(id).toBe('user:123');
    });

    it('should use forwarded-for IP when no user ID', () => {
      const id = getClientIdentifier(undefined, '192.168.1.1, 10.0.0.1', '10.0.0.1');
      expect(id).toBe('ip:192.168.1.1');
    });

    it('should use real IP when no forwarded-for', () => {
      const id = getClientIdentifier(undefined, null, '10.0.0.1');
      expect(id).toBe('ip:10.0.0.1');
    });

    it('should return anonymous when no identifier available', () => {
      const id = getClientIdentifier(undefined, null, null);
      expect(id).toBe('anonymous');
    });
  });

  describe('checkRateLimit', () => {
    it('should allow first request', () => {
      const result = checkRateLimit('test-user', '/api/test', { windowMs: 60000, maxRequests: 5 });
      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(4);
    });

    it('should decrement remaining on each request', () => {
      checkRateLimit('test-user-2', '/api/test', { windowMs: 60000, maxRequests: 3 });
      const result2 = checkRateLimit('test-user-2', '/api/test', { windowMs: 60000, maxRequests: 3 });
      expect(result2.remaining).toBe(1);
    });

    it('should block when limit exceeded', () => {
      const config = { windowMs: 60000, maxRequests: 2 };
      checkRateLimit('test-user-3', '/api/test', config);
      checkRateLimit('test-user-3', '/api/test', config);
      const result = checkRateLimit('test-user-3', '/api/test', config);
      
      expect(result.allowed).toBe(false);
      expect(result.remaining).toBe(0);
      expect(result.retryAfter).toBeDefined();
    });

    it('should reset after window expires', async () => {
      const config = { windowMs: 100, maxRequests: 2 };
      checkRateLimit('test-user-4', '/api/test', config);
      checkRateLimit('test-user-4', '/api/test', config);
      
      // Wait for window to expire
      await new Promise(resolve => setTimeout(resolve, 150));
      
      const result = checkRateLimit('test-user-4', '/api/test', config);
      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(1);
    });
  });
});
