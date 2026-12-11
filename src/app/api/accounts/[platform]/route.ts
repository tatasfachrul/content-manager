import { NextResponse, type NextRequest } from 'next/server';
import { disconnectAccount } from '@/lib/accounts/store';
import { requireOwnerOrResponse } from '@/lib/auth/owner';
import { createClient } from '@/lib/supabase/server';
import { SOCIAL_PLATFORMS, type SocialPlatform } from '@/types/content';

type RouteContext = {
  params: Promise<{ platform: string }>;
};

function isSocialPlatform(value: string): value is SocialPlatform {
  return (SOCIAL_PLATFORMS as readonly string[]).includes(value);
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const auth = await requireOwnerOrResponse();
  if (auth.response) {
    return auth.response;
  }

  const { platform } = await context.params;
  if (!isSocialPlatform(platform)) {
    return NextResponse.json(
      { error: 'Invalid social platform' },
      { status: 400 }
    );
  }

  const { user } = auth;
  const supabase = await createClient();

  try {
    const account = await disconnectAccount(supabase, user.id, platform);
    return NextResponse.json({ ok: true, platform, account });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unknown disconnect error';
    console.error(
      `[api/accounts/${platform}] Failed to disconnect account:`,
      message
    );
    return NextResponse.json(
      { error: 'Failed to disconnect social account' },
      { status: 500 }
    );
  }
}
