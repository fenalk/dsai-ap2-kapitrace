// SPEC-FDE 011, E1: provider health persisted after every real collection (cache hits do not count).
import prisma from '../../shared/prisma';
import type { SourceStatus } from '../intelligence/http';
import { next_provider_health } from './rules';

/** Atomic per-provider upserts (increment in SQL), so concurrent lookups never lose a failure. */
export async function recordProviderHealth(sources: readonly { name: string; status: SourceStatus }[], now = new Date()): Promise<void> {
  const changes = sources.map(source => next_provider_health(source.name, source.status, now)).filter(change => change !== null);
  const results = await Promise.allSettled(changes.map(change => prisma.providerHealth.upsert({ where: { provider: change.create.provider }, create: change.create, update: change.update })));
  const failure = results.find(result => result.status === 'rejected');
  if (failure) throw failure.reason;
}
