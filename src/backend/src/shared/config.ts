// Node's native environment loader is run by server.ts before app imports.
export function setting(name: string, fallback: number, min = 1, max = 604800000): number {
  const raw = process.env[name];
  const value = raw === undefined || raw === '' ? fallback : Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`Invalid configuration: ${name}`);
  }
  return value;
}
export function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) throw new Error('JWT_SECRET must contain at least 32 characters');
  return secret;
}
/** Environment variable holding each provider credential. */
export const PROVIDER_KEYS = { ABUSEIPDB: 'ABUSEIPDB_API_KEY', VIRUSTOTAL: 'VIRUSTOTAL_API_KEY', SHODAN: 'SHODAN_API_KEY', GREYNOISE: 'GREYNOISE_API_KEY', OTX: 'OTX_API_KEY', URLSCAN: 'URLSCAN_API_KEY', IPINFO: 'IPINFO_TOKEN' } as const;
/** Provider names with a non-empty credential; never returns values, lengths or prefixes. */
export function configuredProviders(): string[] {
  return Object.entries(PROVIDER_KEYS).filter(([, key]) => Boolean(process.env[key]?.trim())).map(([name]) => name);
}
/** Proxy hops trusted for req.ip (SPEC-FDE 009, E3). Empty = forwarded headers are ignored. */
export function trustProxy(): number | false {
  const raw = process.env.TRUST_PROXY?.trim();
  if (!raw) return false;
  if (!/^[1-3]$/.test(raw)) throw new Error('Invalid configuration: TRUST_PROXY');
  return Number(raw);
}
/** Exact browser origins allowed by CORS (SPEC-FDE 009, E4). Empty = any origin (local development and tests). */
export function corsOrigins(): string[] | undefined {
  const raw = process.env.CORS_ORIGINS?.trim();
  if (!raw) return undefined;
  return raw.split(',').map(item => {
    const value = item.trim();
    let url: URL | undefined;
    try { url = new URL(value); } catch { /* reported below without the value */ }
    // origin drops path, query, fragment, credentials and trailing slash: any of them makes the item invalid.
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.origin !== value) throw new Error('Invalid configuration: CORS_ORIGINS');
    return value;
  });
}
/** Monitoring and cache retention settings (SPEC-FDE 011). */
export const cacheTtlSeconds = (): number => setting('LOOKUP_CACHE_TTL_SECONDS', 86400, 1, 604800);
export const partialCacheTtlSeconds = (): number => setting('LOOKUP_PARTIAL_CACHE_TTL_SECONDS', 300, 1, 604800);
export const staleMaxAgeSeconds = (): number => setting('LOOKUP_STALE_MAX_AGE_SECONDS', 172800, 1, 604800);
/** Never shorter than any window in which a cache row can still be served (valid or stale). */
export function cacheRetentionSeconds(): number {
  const retention = setting('LOOKUP_CACHE_RETENTION_SECONDS', 259200, 1, 1209600);
  if (retention < Math.max(cacheTtlSeconds(), partialCacheTtlSeconds(), staleMaxAgeSeconds())) throw new Error('Invalid configuration: LOOKUP_CACHE_RETENTION_SECONDS');
  return retention;
}
export const providerDegradedAfterFailures = (): number => setting('PROVIDER_DEGRADED_AFTER_FAILURES', 3, 1, 100);
export const healthDbTimeoutMs = (): number => setting('HEALTH_DB_TIMEOUT_MS', 2000, 100, 10000);
/** Secret Vercel Cron sends as Bearer. Empty = internal cleanup route disabled (404). */
export function cronSecret(): string | undefined {
  const value = process.env.CRON_SECRET;
  if (!value) return undefined;
  if (value.length < 32) throw new Error('Invalid configuration: CRON_SECRET');
  return value;
}
/** Secret of the scheduled watchlist refresh (SPEC-FDE 010, E5). Empty = job disabled (route answers 404). */
export function watchlistRefreshSecret(): string | undefined {
  const secret = process.env.WATCHLIST_REFRESH_SECRET;
  if (!secret) return undefined;
  if (secret.length < 32) throw new Error('Invalid configuration: WATCHLIST_REFRESH_SECRET');
  return secret;
}
/** Limits of the watchlist refresh job (SPEC-FDE 010, E6). */
export function watchlistRefreshLimits() {
  return {
    intervalMs: setting('WATCHLIST_REFRESH_INTERVAL_SECONDS', 86400, 3600, 604800) * 1000,
    batchSize: setting('WATCHLIST_REFRESH_BATCH_SIZE', 2, 1, 50),
    dailyLimit: setting('WATCHLIST_REFRESH_DAILY_LIMIT', 100, 1, 5000),
    deadlineMs: setting('WATCHLIST_REFRESH_DEADLINE_MS', 27000, 1000, 290000),
  };
}
export function validateConfig(): void {
  jwtSecret();
  trustProxy();
  corsOrigins();
  databaseUrl();
  if (process.env.DIRECT_URL) databaseUrl('DIRECT_URL');
  watchlistRefreshSecret();
  watchlistRefreshLimits();
  setting('PORT', 4000, 1, 65535);
  setting('EXTERNAL_API_TIMEOUT_MS', 5000, 1, 60000);
  setting('LOOKUP_DEADLINE_MS', 10000, 1, 120000);
  setting('EXTERNAL_API_MAX_RETRIES', 1, 0, 1);
  setting('EXTERNAL_API_MAX_CONCURRENCY', 8, 1, 64);
  setting('LOOKUP_REQUESTS_PER_MINUTE', 30, 1, 10000);
  setting('LOGIN_MAX_FAILURES_PER_ACCOUNT', 5, 1, 1000);
  setting('LOGIN_MAX_FAILURES_PER_IP', 20, 1, 100000);
  setting('LOGIN_WINDOW_SECONDS', 900, 1, 86400);
  for (const name of ['LOOKUP_CACHE_TTL_SECONDS', 'LOOKUP_PARTIAL_CACHE_TTL_SECONDS', 'LOOKUP_STALE_MAX_AGE_SECONDS']) setting(name, 86400, 1, 604800);
  cacheRetentionSeconds();
  providerDegradedAfterFailures();
  healthDbTimeoutMs();
  cronSecret();
  for (const name of ['ABUSEIPDB', 'VIRUSTOTAL', 'SHODAN', 'GREYNOISE', 'OTX', 'URLSCAN', 'IPINFO']) setting(`${name}_MIN_INTERVAL_MS`, 1000, 0, 86400000);
}

/** Validate without putting a credential or connection string into an error. */
export function databaseUrl(name: 'DATABASE_URL' | 'DIRECT_URL' = 'DATABASE_URL'): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} must be configured for PostgreSQL`);
  let url: URL;
  try { url = new URL(value); } catch { throw new Error(`Invalid PostgreSQL configuration: ${name}`); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || !url.username || url.pathname.length <= 1 || url.hash) {
    throw new Error(`Invalid PostgreSQL configuration: ${name}`);
  }
  if (/\.supabase\.(com|co)$/.test(url.hostname)) {
    if (!['require', 'verify-ca', 'verify-full'].includes(url.searchParams.get('sslmode') || '')) throw new Error(`${name} requires TLS for Supabase`);
    if (url.port === '6543' && (name === 'DIRECT_URL' || url.searchParams.get('pgbouncer') !== 'true')) {
      throw new Error(name === 'DIRECT_URL' ? 'DIRECT_URL must use direct or session mode' : 'DATABASE_URL requires pgbouncer=true for transaction mode');
    }
  }
  return value;
}
