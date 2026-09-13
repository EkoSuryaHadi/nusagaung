import { describe, it, expect, vi, beforeEach } from 'vitest';
import { generateCacheKey, DEFAULT_TTL, CACHE_PREFIXES } from '../cache';

// Mock Redis client
vi.mock('redis', () => ({
  createClient: vi.fn(() => ({
    isOpen: true,
    on: vi.fn(() => ({ connect: vi.fn() })),
    get: vi.fn(),
    setEx: vi.fn(),
    del: vi.fn(),
    keys: vi.fn(),
    connect: vi.fn(),
  })),
}));

describe('Cache Layer', () => {
  describe('generateCacheKey', () => {
    it('should generate key with prefix and parts', () => {
      const key = generateCacheKey('lakehouse:query', 'bronze', 'users');
      expect(key).toBe('lakehouse:query:bronze:users');
    });

    it('should handle multiple parts', () => {
      const key = generateCacheKey('dashboard:data', '1', 'widget', '2');
      expect(key).toBe('dashboard:data:1:widget:2');
    });
  });

  describe('Cache Constants', () => {
    it('should have correct TTL defaults', () => {
      expect(DEFAULT_TTL.LAKEHOUSE_QUERY).toBe(300);
      expect(DEFAULT_TTL.DASHBOARD_DATA).toBe(60);
      expect(DEFAULT_TTL.SCHEMA).toBe(3600);
      expect(DEFAULT_TTL.USER_SESSION).toBe(604800);
    });

    it('should have correct cache prefixes', () => {
      expect(CACHE_PREFIXES.LAKEHOUSE_QUERY).toBe('lakehouse:query');
      expect(CACHE_PREFIXES.DASHBOARD_DATA).toBe('dashboard:data');
    });
  });
});
