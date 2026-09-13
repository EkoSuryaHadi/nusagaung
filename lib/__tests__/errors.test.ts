import { describe, it, expect } from 'vitest';
import { ApiError, generateTraceId } from '../errors';

describe('Error Handling', () => {
  describe('ApiError', () => {
    it('should create unauthorized error', () => {
      const error = ApiError.unauthorized();
      expect(error.code).toBe('UNAUTHORIZED');
      expect(error.statusCode).toBe(401);
    });

    it('should create not found error with identifier', () => {
      const error = ApiError.notFound('Pipeline', '123');
      expect(error.code).toBe('NOT_FOUND');
      expect(error.message).toContain('Pipeline');
      expect(error.message).toContain('123');
    });

    it('should create validation error with details', () => {
      const error = ApiError.validationError('Invalid input', [
        { field: 'email', reason: 'Invalid format' }
      ]);
      expect(error.code).toBe('VALIDATION_ERROR');
      expect(error.details).toHaveLength(1);
    });

    it('should serialize to JSON', () => {
      const error = ApiError.badRequest('Test error');
      const json = error.toJSON();
      expect(json.error).toBe('BAD_REQUEST');
      expect(json.message).toBe('Test error');
      expect(json.timestamp).toBeDefined();
    });
  });

  describe('generateTraceId', () => {
    it('should generate unique trace IDs', () => {
      const id1 = generateTraceId();
      const id2 = generateTraceId();
      expect(id1).not.toBe(id2);
    });

    it('should have correct format', () => {
      const id = generateTraceId();
      expect(id).toMatch(/^\w+-\w+$/);
    });
  });
});
