import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { decryptToken, encryptToken } from '@/lib/crypto/tokens';
import {
  SOCIAL_PLATFORMS,
  type AccountStatus,
  type SocialAccountPublic,
  type SocialPlatform,
} from '@/types/content';

export const PUBLIC_ACCOUNT_COLUMNS =
  'id, user_id, platform, external_account_id, account_name, account_handle, token_expires_at, scopes, status, metadata, created_at, updated_at' as const;

export interface SocialAccountWithTokens extends SocialAccountPublic {
  access_token: string | null;
  refresh_token: string | null;
}

export interface UpsertAccountTokensInput {
  userId: string;
  platform: SocialPlatform;
  externalAccountId: string | null;
  accountName: string | null;
  accountHandle: string | null;
  accessToken: string;
  refreshToken?: string | null;
  tokenExpiresAt?: string | null;
  scopes?: string[];
  status?: AccountStatus;
  metadata?: Record<string, unknown>;
}

interface RawSocialAccountRow extends SocialAccountPublic {
  access_token_enc: string | null;
  refresh_token_enc: string | null;
}

const PLATFORM_ORDER = new Map<SocialPlatform, number>(
  SOCIAL_PLATFORMS.map((platform, index) => [platform, index])
);

function normalizeMetadata(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function toPublicAccount(row: SocialAccountPublic): SocialAccountPublic {
  return {
    id: row.id,
    user_id: row.user_id,
    platform: row.platform,
    external_account_id: row.external_account_id ?? null,
    account_name: row.account_name ?? null,
    account_handle: row.account_handle ?? null,
    token_expires_at: row.token_expires_at ?? null,
    scopes: Array.isArray(row.scopes) ? row.scopes : [],
    status: row.status,
    metadata: normalizeMetadata(row.metadata),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function listPublicAccounts(
  supabase: SupabaseClient,
  userId: string
): Promise<SocialAccountPublic[]> {
  const { data, error } = await supabase
    .from('social_accounts')
    .select(PUBLIC_ACCOUNT_COLUMNS)
    .eq('user_id', userId);

  if (error) {
    throw new Error(`Failed to list social accounts: ${error.message}`);
  }

  const accounts = ((data ?? []) as SocialAccountPublic[]).map(toPublicAccount);

  return accounts.sort((a, b) => {
    const orderA = PLATFORM_ORDER.get(a.platform) ?? Number.MAX_SAFE_INTEGER;
    const orderB = PLATFORM_ORDER.get(b.platform) ?? Number.MAX_SAFE_INTEGER;
    return orderA - orderB;
  });
}

export async function getPublicAccount(
  supabase: SupabaseClient,
  userId: string,
  platform: SocialPlatform
): Promise<SocialAccountPublic | null> {
  const { data, error } = await supabase
    .from('social_accounts')
    .select(PUBLIC_ACCOUNT_COLUMNS)
    .eq('user_id', userId)
    .eq('platform', platform)
    .maybeSingle();

  if (error) {
    throw new Error(
      `Failed to load social account for ${platform}: ${error.message}`
    );
  }

  return data ? toPublicAccount(data as SocialAccountPublic) : null;
}

export async function getAccountWithTokens(
  supabase: SupabaseClient,
  userId: string,
  platform: SocialPlatform
): Promise<SocialAccountWithTokens | null> {
  const { data, error } = await supabase
    .from('social_accounts')
    .select(`${PUBLIC_ACCOUNT_COLUMNS}, access_token_enc, refresh_token_enc`)
    .eq('user_id', userId)
    .eq('platform', platform)
    .maybeSingle();

  if (error) {
    throw new Error(
      `Failed to load social account credentials for ${platform}: ${error.message}`
    );
  }

  if (!data) {
    return null;
  }

  const row = data as RawSocialAccountRow;
  const publicAccount = toPublicAccount(row);

  return {
    ...publicAccount,
    access_token: row.access_token_enc
      ? decryptToken(row.access_token_enc)
      : null,
    refresh_token: row.refresh_token_enc
      ? decryptToken(row.refresh_token_enc)
      : null,
  };
}

interface ExistingAccountFields {
  refresh_token_enc: string | null;
  scopes: string[] | null;
  metadata: Record<string, unknown> | null;
}

export async function upsertAccountTokens(
  supabase: SupabaseClient,
  input: UpsertAccountTokensInput
): Promise<SocialAccountPublic> {
  if (!input.accessToken) {
    throw new Error(`Access token is required for ${input.platform}.`);
  }

  const accessTokenEnc = encryptToken(input.accessToken);
  let refreshTokenEnc: string | null = null;
  let existingRow: ExistingAccountFields | null = null;

  const needsExistingRow =
    input.refreshToken === undefined ||
    input.scopes === undefined ||
    input.metadata === undefined;

  if (needsExistingRow) {
    const { data, error } = await supabase
      .from('social_accounts')
      .select('refresh_token_enc, scopes, metadata')
      .eq('user_id', input.userId)
      .eq('platform', input.platform)
      .maybeSingle();

    if (error) {
      throw new Error(
        `Failed to load existing social account for ${input.platform}: ${error.message}`
      );
    }

    existingRow = (data as ExistingAccountFields | null) ?? null;
  }

  if (input.refreshToken === undefined) {
    refreshTokenEnc = existingRow?.refresh_token_enc ?? null;
  } else if (input.refreshToken) {
    refreshTokenEnc = encryptToken(input.refreshToken);
  } else {
    refreshTokenEnc = null;
  }

  const scopes =
    input.scopes !== undefined
      ? input.scopes
      : Array.isArray(existingRow?.scopes)
        ? existingRow.scopes
        : [];

  const metadata =
    input.metadata !== undefined
      ? input.metadata
      : normalizeMetadata(existingRow?.metadata);

  const { data, error } = await supabase
    .from('social_accounts')
    .upsert(
      {
        user_id: input.userId,
        platform: input.platform,
        external_account_id: input.externalAccountId,
        account_name: input.accountName,
        account_handle: input.accountHandle,
        access_token_enc: accessTokenEnc,
        refresh_token_enc: refreshTokenEnc,
        token_expires_at: input.tokenExpiresAt ?? null,
        scopes,
        status: input.status ?? 'connected',
        metadata,
      },
      { onConflict: 'user_id,platform' }
    )
    .select(PUBLIC_ACCOUNT_COLUMNS)
    .single();

  if (error || !data) {
    throw new Error(
      `Failed to save social account for ${input.platform}: ${error?.message ?? 'Missing upserted row'}`
    );
  }

  return toPublicAccount(data as SocialAccountPublic);
}

export async function updateAccountStatus(
  supabase: SupabaseClient,
  userId: string,
  platform: SocialPlatform,
  status: AccountStatus
): Promise<void> {
  const { error } = await supabase
    .from('social_accounts')
    .update({ status })
    .eq('user_id', userId)
    .eq('platform', platform);

  if (error) {
    throw new Error(
      `Failed to update social account status for ${platform}: ${error.message}`
    );
  }
}

export async function disconnectAccount(
  supabase: SupabaseClient,
  userId: string,
  platform: SocialPlatform
): Promise<SocialAccountPublic | null> {
  const { data, error } = await supabase
    .from('social_accounts')
    .update({
      access_token_enc: null,
      refresh_token_enc: null,
      token_expires_at: null,
      status: 'disconnected' as const,
      scopes: [] as string[],
    })
    .eq('user_id', userId)
    .eq('platform', platform)
    .select(PUBLIC_ACCOUNT_COLUMNS)
    .maybeSingle();

  if (error) {
    throw new Error(
      `Failed to disconnect social account for ${platform}: ${error.message}`
    );
  }

  return data ? toPublicAccount(data as SocialAccountPublic) : null;
}

export interface AccountSyncState {
  platform: SocialPlatform;
  lastSyncedAt: string | null;
  lastSyncError: string | null;
}

export async function listAccountSyncStates(
  supabase: SupabaseClient,
  userId: string
): Promise<Map<SocialPlatform, AccountSyncState>> {
  const result = new Map<SocialPlatform, AccountSyncState>();

  const { data, error } = await supabase
    .from('social_accounts')
    .select('platform, last_synced_at, last_sync_error')
    .eq('user_id', userId);

  if (error) {
    // Gracefully degrade if migration 0002 has not been applied yet.
    return result;
  }

  for (const row of (data ?? []) as Array<{
    platform: SocialPlatform;
    last_synced_at: string | null;
    last_sync_error: string | null;
  }>) {
    result.set(row.platform, {
      platform: row.platform,
      lastSyncedAt: row.last_synced_at ?? null,
      lastSyncError: row.last_sync_error ?? null,
    });
  }

  return result;
}

export async function updateAccountSyncState(
  supabase: SupabaseClient,
  userId: string,
  platform: SocialPlatform,
  state: { lastSyncedAt?: string | null; lastSyncError: string | null }
): Promise<void> {
  const payload: Record<string, string | null> = {
    last_sync_error: state.lastSyncError,
  };
  if (state.lastSyncedAt !== undefined) {
    payload.last_synced_at = state.lastSyncedAt;
  }

  const { error } = await supabase
    .from('social_accounts')
    .update(payload)
    .eq('user_id', userId)
    .eq('platform', platform);

  if (error) {
    // Gracefully ignore missing-column errors prior to migration 0002.
    if (error.code === '42703' || error.code === 'PGRST204') {
      return;
    }
    console.error(
      `[accounts/store] Failed to update sync state for ${platform}:`,
      error.message
    );
  }
}

export async function clearPendingAccountSwitch(
  supabase: SupabaseClient,
  userId: string,
  platform: SocialPlatform
): Promise<void> {
  const existing = await getPublicAccount(supabase, userId, platform);
  if (!existing) {
    return;
  }

  const nextMetadata = { ...existing.metadata };
  delete nextMetadata.pendingAccountSwitch;

  const { error } = await supabase
    .from('social_accounts')
    .update({ metadata: nextMetadata })
    .eq('user_id', userId)
    .eq('platform', platform);

  if (error) {
    throw new Error(
      `Failed to clear pending account switch for ${platform}: ${error.message}`
    );
  }
}
