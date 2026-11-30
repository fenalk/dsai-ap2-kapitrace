// SPEC-FDE 011, D4 (option A): the request log never carries the queried indicator, ids or query strings.
const LOOKUP = /^\/api\/lookup\/([^/]+)\/[^/]+\/?$/;
const WATCHLIST_ITEM = /^\/api\/watchlist\/[^/]+\/?$/;
const PLAIN = /^\/[A-Za-z0-9/_-]{0,64}$/;

/** Pure: route as logged. Lookups and watchlist ids become placeholders; any other unusual path is collapsed. */
export function mask_request_path(originalUrl: string): string {
  const path = originalUrl.split(/[?#]/, 1)[0];
  const lookup = LOOKUP.exec(path);
  if (lookup) return `/api/lookup/${['ip', 'domain', 'hash'].includes(lookup[1].toLowerCase()) ? lookup[1].toLowerCase() : ':type'}/:indicator`;
  if (WATCHLIST_ITEM.test(path)) return '/api/watchlist/:id';
  return PLAIN.test(path) ? path : '/:other';
}

export const REQUEST_LOG_FORMAT = ':method :masked-path :status :response-time ms';
