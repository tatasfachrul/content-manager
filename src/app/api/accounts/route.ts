import { NextResponse } from 'next/server';
import { listPublicAccounts } from '@/lib/accounts/store';
import { requireOwnerOrResponse } from '@/lib/auth/owner';
import { getPlatformEnvStatus } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';
import {
  SOCIAL_PLATFORMS,
  type SocialAccountPublic,
  type SocialPlatform,
} from '@/types/content';

export async function GET() {
  const auth = await requireOwnerOrResponse();
  if (auth.response) {
    return auth.response;
  }

  const { user } = auth;
  const supabase = await createClient();

  try {
    const publicAccounts = await listPublicAccounts(supabase, user.id);
    const accountByPlatform = new Map<SocialPlatform, SocialAccountPublic>(
      publicAccounts.map((account) => [account.platform, account])
    );

    const accounts = SOCIAL_PLATFORMS.map((platform) => {
      const envStatus = getPlatformEnvStatus(platform);
      return {
        platform,
        configured: envStatus.configured,
        missingEnvVars: envStatus.missingEnvVars,
        account: accountByPlatform.get(platform) ?? null,
      };
    });

    return NextResponse.json({ accounts });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unknown accounts error';
    console.error('[api/accounts] Failed to load social accounts:', message);
    return NextResponse.json(
      { error: 'Failed to load social accounts' },
      { status: 500 }
    );
  }
}
