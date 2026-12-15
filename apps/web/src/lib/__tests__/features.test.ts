import { afterEach, describe, expect, it, vi } from 'vitest';
import { features } from '@/lib/features';

describe('features flags', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('defaults both residence and invoices to false when env vars are unset', () => {
    vi.stubEnv('NEXT_PUBLIC_FEATURE_RESIDENCE', '');
    vi.stubEnv('NEXT_PUBLIC_FEATURE_INVOICES', '');

    expect(features.residence).toBe(false);
    expect(features.invoices).toBe(false);
  });

  it('stays false for any value other than exact "enabled"', () => {
    for (const val of ['true', '1', 'ENABLED', 'on', 'false', 'disabled']) {
      vi.stubEnv('NEXT_PUBLIC_FEATURE_RESIDENCE', val);
      vi.stubEnv('NEXT_PUBLIC_FEATURE_INVOICES', val);

      expect(features.residence).toBe(false);
      expect(features.invoices).toBe(false);
    }
  });

  it('turns on residence and invoices independently when set to "enabled"', () => {
    vi.stubEnv('NEXT_PUBLIC_FEATURE_RESIDENCE', 'enabled');
    vi.stubEnv('NEXT_PUBLIC_FEATURE_INVOICES', 'disabled');
    expect(features.residence).toBe(true);
    expect(features.invoices).toBe(false);

    vi.stubEnv('NEXT_PUBLIC_FEATURE_RESIDENCE', 'disabled');
    vi.stubEnv('NEXT_PUBLIC_FEATURE_INVOICES', 'enabled');
    expect(features.residence).toBe(false);
    expect(features.invoices).toBe(true);

    vi.stubEnv('NEXT_PUBLIC_FEATURE_RESIDENCE', 'enabled');
    vi.stubEnv('NEXT_PUBLIC_FEATURE_INVOICES', 'enabled');
    expect(features.residence).toBe(true);
    expect(features.invoices).toBe(true);
  });
});
