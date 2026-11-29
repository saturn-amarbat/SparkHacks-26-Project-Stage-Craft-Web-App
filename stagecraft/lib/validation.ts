const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE_REGEX.test(value)) {
    return false;
  }
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  if (Number.isNaN(timestamp)) {
    return false;
  }
  return new Date(timestamp).toISOString().slice(0, 10) === value;
}

export function safeRedirect(value: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || /[\\\x00-\x20]/.test(value)) return '/marketplace';
  return value;
}

export function rentalOverlapFilters(start: string, end: string) {
  if (!isValidIsoDate(start) || !isValidIsoDate(end) || start > end) {
    throw new Error('Invalid rental date range');
  }
  // Both predicates must hold: existing.start <= requested.end AND existing.end >= requested.start.
  return { startOnOrBefore: end, endOnOrAfter: start };
}

export function resolveCartProductIds(requested: unknown, known: Iterable<string>): string[] {
  const knownIds = new Set(known);
  if (!Array.isArray(requested)) return [];
  return [...new Set(requested.filter((id): id is string => typeof id === 'string' && knownIds.has(id)))];
}
