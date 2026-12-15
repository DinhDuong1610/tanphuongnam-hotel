/**
 * Frontend feature flags (DECISIONS #46).
 *
 * Both flags default to OFF (`false`). Set the corresponding `NEXT_PUBLIC_FEATURE_*`
 * env var to `"enabled"` to turn a feature back on.
 *
 * Static `process.env.NEXT_PUBLIC_*` property accesses are preserved intentionally so
 * Next.js/Turbopack can inline them into client bundles while getters keep Vitest
 * `vi.stubEnv(...)` reactive without module reloads.
 */
export interface FeatureFlags {
  readonly residence: boolean;
  readonly invoices: boolean;
}

export const features: FeatureFlags = {
  get residence(): boolean {
    return process.env.NEXT_PUBLIC_FEATURE_RESIDENCE === 'enabled';
  },
  get invoices(): boolean {
    return process.env.NEXT_PUBLIC_FEATURE_INVOICES === 'enabled';
  },
};
