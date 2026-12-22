import { describe, expect, it } from 'vitest';
import { getSanitizedRequestPath } from '../../src/utils/request.util.js';

describe('getSanitizedRequestPath', () => {
  it('strips query parameters from originalUrl', () => {
    const result = getSanitizedRequestPath({
      originalUrl: '/api/v1/items?token=secret-jwt&apiKey=123',
      baseUrl: '/api/v1',
      path: '/items',
    });

    expect(result).toBe('/api/v1/items');
  });

  it('strips hash fragments if present', () => {
    const result = getSanitizedRequestPath({
      originalUrl: '/path#section?token=abc',
      baseUrl: '',
      path: '/path',
    });

    expect(result).toBe('/path');
  });

  it('falls back to baseUrl + path when originalUrl is empty', () => {
    const result = getSanitizedRequestPath({
      originalUrl: '',
      baseUrl: '/api/v1',
      path: '/items',
    });

    expect(result).toBe('/api/v1/items');
  });

  it('returns root slash when all path fields are empty', () => {
    const result = getSanitizedRequestPath({
      originalUrl: '',
      baseUrl: '',
      path: '',
    });

    expect(result).toBe('/');
  });
});
