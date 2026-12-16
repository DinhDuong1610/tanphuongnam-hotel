import { CatalogResponse } from '@tpn/contracts';
import { describe, expect, it } from 'vitest';
import enMessages from '@/i18n/messages/en.json';
import viMessages from '@/i18n/messages/vi.json';
import { mockCatalog } from '@/mocks/data/catalog';

function flattenKeys(obj: Record<string, unknown>, prefix = ''): Map<string, string> {
  const result = new Map<string, string>();
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      result.set(fullKey, value);
    } else if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      for (const [childKey, childVal] of flattenKeys(value as Record<string, unknown>, fullKey)) {
        result.set(childKey, childVal);
      }
    }
  }
  return result;
}

describe('i18n messages & mock catalog parity', () => {
  it('has identical, non-empty translation keys across vi and en', () => {
    const viKeys = flattenKeys(viMessages);
    const enKeys = flattenKeys(enMessages);

    expect(Array.from(viKeys.keys()).sort()).toEqual(Array.from(enKeys.keys()).sort());

    for (const [key, value] of viKeys.entries()) {
      expect(value.trim(), `Empty vi value for ${key}`).not.toBe('');
    }
    for (const [key, value] of enKeys.entries()) {
      expect(value.trim(), `Empty en value for ${key}`).not.toBe('');
    }
  });

  it('validates mockCatalog against CatalogResponse contract schema', () => {
    const parsed = CatalogResponse.safeParse(mockCatalog);
    expect(parsed.success).toBe(true);
    expect(mockCatalog.roomClasses).toHaveLength(9);
    expect(mockCatalog.rooms).toHaveLength(44);
    expect(mockCatalog.rooms.filter((r) => r.hidden).map((r) => r.number)).toEqual([
      '801',
      '802',
      '9000',
      '9001',
    ]);
    expect(mockCatalog.rooms.filter((r) => !r.hidden)).toHaveLength(40);
  });
});
