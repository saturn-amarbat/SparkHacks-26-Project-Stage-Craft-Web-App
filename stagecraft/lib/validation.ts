const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

export function safeRedirect(value: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || /[\\\x00-\x20]/.test(value)) return '/marketplace';
  return value;
}

export function rentalOverlapFilters(start: string, end: string) {
  const valid = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
  if (!valid(start) || !valid(end) || start > end) throw new Error('Invalid rental date range');
  // Both predicates must hold: existing.start <= requested.end AND existing.end >= requested.start.
  return { startOnOrBefore: end, endOnOrAfter: start };
}

export function resolveCartProductIds(requested: unknown, known: Iterable<string>): string[] {
  const knownIds = new Set(known);
  if (!Array.isArray(requested)) return [];
  return [...new Set(requested.filter((id): id is string => typeof id === 'string' && knownIds.has(id)))];
}
