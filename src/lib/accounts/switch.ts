import type { PendingAccountSwitch } from '@/types/content';

function asNullableString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : null;
}

export function parsePendingAccountSwitch(
  metadata: Record<string, unknown> | null | undefined
): PendingAccountSwitch | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return null;
  }

  const raw = metadata.pendingAccountSwitch;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const record = raw as Record<string, unknown>;
  const previousAccountId = asNullableString(record.previousAccountId);
  const newAccountId = asNullableString(record.newAccountId);
  const detectedAt = asNullableString(record.detectedAt);
  const cachedPostCount =
    typeof record.cachedPostCount === 'number' &&
    Number.isFinite(record.cachedPostCount) &&
    record.cachedPostCount >= 0
      ? Math.floor(record.cachedPostCount)
      : 0;

  if (!previousAccountId || !newAccountId || !detectedAt) {
    return null;
  }

  return {
    previousAccountId,
    previousAccountName: asNullableString(record.previousAccountName),
    previousAccountHandle: asNullableString(record.previousAccountHandle),
    newAccountId,
    newAccountName: asNullableString(record.newAccountName),
    newAccountHandle: asNullableString(record.newAccountHandle),
    cachedPostCount,
    detectedAt,
  };
}
