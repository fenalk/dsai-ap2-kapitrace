// Lookup history persistence (SPEC-FDE 014). A failed write never changes the lookup answer.
import prisma from '../../shared/prisma';
import { errorLabel, logEvent } from '../../shared/event-log';
import { HISTORY_ACTION, type HistoryDetails } from './history';

/** Records one lookup for the user; errors are logged by category only (no user, no indicator) and swallowed. */
export async function recordLookupHistory(userId: string | undefined, details: HistoryDetails): Promise<void> {
  if (!userId) return;
  try {
    await prisma.auditLog.create({ data: { userId, action: HISTORY_ACTION, details: JSON.stringify(details) } });
  } catch (error) {
    logEvent('history', { result: 'error', error: errorLabel(error) }, 'error');
  }
}
