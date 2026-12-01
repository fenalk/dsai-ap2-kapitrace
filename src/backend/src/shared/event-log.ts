// SPEC-FDE 011, E3: structured log lines built only from an allowlist of fields and values.
// Indicators, emails, user ids, tokens, keys, URLs and error messages can never pass the validators below.
import { SAFE_ERROR_NAME } from './error-log';

const PROVIDER = /^[a-z]{2,16}$/;
const SOURCE_STATUS = ['ok', 'not_found', 'not_configured', 'not_applicable', 'rate_limited', 'timeout', 'unavailable', 'invalid_response'];
const PROVIDER_STATE = ['ok', 'degraded', 'unknown'];

type Validator = (value: unknown) => unknown;
const oneOf = (allowed: readonly string[]): Validator => value => typeof value === 'string' && allowed.includes(value) ? value : undefined;
const count: Validator = value => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
const errorName: Validator = value => typeof value === 'string' && SAFE_ERROR_NAME.test(value) ? value : undefined;
const providerMap = (states: readonly string[]): Validator => value => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const entries = Object.entries(value).filter(([name, state]) => PROVIDER.test(name) && typeof state === 'string' && states.includes(state));
  return entries.length ? Object.fromEntries(entries) : undefined;
};

const EVENTS = {
  lookup: {
    type: oneOf(['ip', 'domain', 'hash']),
    result: oneOf(['api', 'cache', 'stale', 'insufficient_data', 'unavailable', 'error']),
    providers: providerMap(SOURCE_STATUS),
    durationMs: count,
  },
  health: {
    status: oneOf(['ok', 'degraded', 'unavailable']),
    database: oneOf(['ok', 'unavailable']),
    providers: providerMap(PROVIDER_STATE),
  },
  cache_cleanup: {
    result: oneOf(['ok', 'error']),
    ip: count, domain: count, hash: count,
    retentionSeconds: count, durationMs: count,
    error: errorName,
  },
  provider_health: {
    result: oneOf(['error']),
    error: errorName,
  },
  // SPEC-FDE 014: history write/read failures, category only.
  history: {
    result: oneOf(['error']),
    error: errorName,
  },
  // SPEC-FDE 012: only the failure category, never the user, filters or indicators.
  watchlist_report: {
    result: oneOf(['error']),
    stage: oneOf(['user', 'watchlist', 'cache']),
    error: errorName,
  },
} satisfies Record<string, Record<string, Validator>>;

export type EventName = keyof typeof EVENTS;

/** Pure: one JSON line with `event` plus only the allowlisted, validated fields. Anything else is dropped. */
export function format_event(event: EventName, fields: Record<string, unknown>): string {
  const schema: Record<string, Validator> = EVENTS[event];
  const line: Record<string, unknown> = { event };
  for (const [name, validate] of Object.entries(schema)) {
    const value = validate(fields[name]);
    if (value !== undefined) line[name] = value;
  }
  return JSON.stringify(line);
}

/** Provider name as logged and exposed by /health (SourceResult names are upper case). */
export const providerLabel = (name: string): string => name.toLowerCase();

/** Sanitized error name for log fields; never the message or stack. */
export function errorLabel(error: unknown): string {
  const name = typeof error === 'object' && error !== null ? (error as { name?: unknown }).name : undefined;
  return typeof name === 'string' && SAFE_ERROR_NAME.test(name) ? name : 'Error';
}

/** The level is explicit: failures go to stderr, everything else to stdout. */
export function logEvent(event: EventName, fields: Record<string, unknown>, level: 'info' | 'error' = 'info'): void {
  const line = format_event(event, fields);
  if (level === 'error') console.error(line);
  else console.log(line);
}
