import { NextResponse, type NextRequest } from 'next/server';
import {
  clearPendingAccountSwitch,
  getPublicAccount,
} from '@/lib/accounts/store';
import { requireOwnerOrResponse } from '@/lib/auth/owner';
import { syncConnectedChannels } from '@/lib/channel-content/sync';
import { createClient } from '@/lib/supabase/server';
import { resolveAccountSwitchSchema } from '@/lib/validation/schemas';

export async function POST(request: NextRequest) {
  const auth = await requireOwnerOrResponse();
  if (auth.response) {
    return auth.response;
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body' },
      { status: 400 }
    );
  }

  const parsed = resolveAccountSwitchSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'Invalid resolve-switch payload',
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.map(String).join('.'),
          message: issue.message,
        })),
      },
      { status: 400 }
    );
  }

  const { platform, action } = parsed.data;
  const userId = auth.user.id;
  const supabase = await createClient();

  try {
    const account = await getPublicAccount(supabase, userId, platform);

    if (action === 'keep') {
      await clearPendingAccountSwitch(supabase, userId, platform);
      return NextResponse.json({
        ok: true,
        action: 'keep',
        deletedCount: 0,
      });
    }

    const currentExtId = account?.external_account_id?.trim() || null;

    let deleteQuery = supabase
      .from('external_channel_posts')
      .delete()
      .eq('user_id', userId)
      .eq('platform', platform);

    if (currentExtId) {
      deleteQuery = deleteQuery.or(
        `external_account_id.is.null,external_account_id.neq.${currentExtId}`
      );
    }

    const { data: deletedRows, error: deleteError } =
      await deleteQuery.select('id');

    if (deleteError) {
      throw new Error(
        `Failed to remove previous channel cache: ${deleteError.message}`
      );
    }

    await clearPendingAccountSwitch(supabase, userId, platform);

    let syncResults = null;
    if (account?.status === 'connected') {
      syncResults = await syncConnectedChannels({
        supabase,
        userId,
        platform,
      });
    }

    return NextResponse.json({
      ok: true,
      action: 'clear_and_sync',
      deletedCount: Array.isArray(deletedRows) ? deletedRows.length : 0,
      syncResults,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unknown error resolving switch';
    console.error('[api/channel-content/resolve-switch] Failed:', message);
    return NextResponse.json(
      { error: 'Failed to resolve account switch' },
      { status: 500 }
    );
  }
}
