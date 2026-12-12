export function getSafeRedirectPath(
  rawNext: string | null | undefined,
  fallback = '/frontdesk',
): string {
  if (!rawNext) return fallback;
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith('/')) return fallback;
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return fallback;
  if (trimmed === '/login' || trimmed.startsWith('/login?')) return fallback;
  return trimmed;
}
