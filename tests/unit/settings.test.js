import { describe, expect, it } from 'vitest';
import { resolveItemTolerance, validateToleranceInput } from '@/lib/settings';
import { isValidCnic, isValidEmail, isValidMobile, normalizeCnic, normalizeMobile } from '@/lib/validators';
import { parseListQuery } from '@/lib/query';

describe('tolerance validation and inheritance', () => {
  it('accepts bounded tolerance values and clears optional overrides', () => {
    expect(validateToleranceInput('PERCENT', '5')).toEqual({
      toleranceType: 'PERCENT',
      toleranceValue: 5
    });
    expect(validateToleranceInput('PERCENT', 101)).toHaveProperty('error');
    expect(validateToleranceInput('FIXED_PKR', 50001)).toHaveProperty('error');
    expect(validateToleranceInput('UNKNOWN', 2)).toHaveProperty('error');
    expect(validateToleranceInput(null, null, true)).toEqual({
      toleranceType: null,
      toleranceValue: null
    });
  });

  it('resolves item, category, then global tolerance in priority order', () => {
    const global = { defaultToleranceType: 'PERCENT', defaultToleranceValue: 5 };
    const category = { toleranceType: 'FIXED_PKR', toleranceValue: 25 };
    expect(resolveItemTolerance({ toleranceType: 'PERCENT', toleranceValue: 2 }, category, global))
      .toEqual({ type: 'PERCENT', value: 2, source: 'ITEM' });
    expect(resolveItemTolerance({}, category, global))
      .toEqual({ type: 'FIXED_PKR', value: 25, source: 'CATEGORY' });
    expect(resolveItemTolerance({}, {}, global))
      .toEqual({ type: 'PERCENT', value: 5, source: 'GLOBAL' });
  });
});

describe('input validation and list query parsing', () => {
  it('normalizes and validates Pakistani contact identifiers', () => {
    expect(normalizeMobile('+92 300-1234567')).toBe('03001234567');
    expect(isValidMobile(normalizeMobile('923001234567'))).toBe(true);
    expect(normalizeCnic('35202-1234567-1')).toBe('3520212345671');
    expect(isValidCnic(normalizeCnic('35202-1234567-1'))).toBe(true);
    expect(isValidEmail('person@example.com')).toBe(true);
    expect(isValidEmail('not-an-email')).toBe(false);
  });

  it('falls back to supported sort and pagination values for invalid query input', () => {
    const query = new URLSearchParams('sort=unsupported&order=invalid&page=-2&limit=1000');
    expect(parseListQuery(query, {
      sortable: ['createdAt'],
      defaultSort: 'createdAt',
      defaultOrder: 'desc',
      maxLimit: 50
    })).toEqual({
      sort: 'createdAt',
      order: 'desc',
      page: 1,
      limit: 50,
      skip: 0
    });
  });
});
