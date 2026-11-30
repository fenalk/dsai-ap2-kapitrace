// SPEC-FDE 011, D4 (option A): the request log never carries the queried indicator, ids or query strings.
const LOOKUP = /^\/api\/lookup\/([^/]+)\/[^/]+\/?$/;
const WATCHLIST_ITEM = /^\/api\/watchlist\/[^/]+\/?$/;
// Allowlist of static routes; anything else (404 probes, future routes with ids) is collapsed.
const KNOWN = new Set(['/health', '/api/auth/register', '/api/auth/login', '/api/auth/refresh', '/api/watchlist', '/api/internal/cache-cleanup', '/api/internal/watchlist/refresh']);

/** Pure: route as logged. Lookups and watchlist ids become placeholders; unknown paths are collapsed. */
export function mask_request_path(originalUrl: string): string {
  const path = originalUrl.split(/[?#]/, 1)[0];
  const lookup = LOOKUP.exec(path);
  if (lookup) return `/api/lookup/${['ip', 'domain', 'hash'].includes(lookup[1].toLowerCase()) ? lookup[1].toLowerCase() : ':type'}/:indicator`;
  if (WATCHLIST_ITEM.test(path)) return '/api/watchlist/:id';
  const plain = path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
  return KNOWN.has(plain) ? plain : '/:other';
}

export const REQUEST_LOG_FORMAT = ':method :masked-path :status :response-time ms';
