import { NextResponse, type NextRequest } from 'next/server';
import { requireOwnerOrResponse } from '@/lib/auth/owner';
import { syncConnectedChannels } from '@/lib/channel-content/sync';
import { createClient } from '@/lib/supabase/server';
import { syncChannelContentSchema } from '@/lib/validation/schemas';

export async function POST(request: NextRequest) {
  const auth = await requireOwnerOrResponse();
  if (auth.response) {
    return auth.response;
  }

  let rawBody: unknown = {};
  const textBody = await request.text();
  if (textBody.trim().length > 0) {
    try {
      rawBody = JSON.parse(textBody);
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON request body' },
        { status: 400 }
      );
    }
  }

  const parsed = syncChannelContentSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'Invalid sync request payload',
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.map(String).join('.'),
          message: issue.message,
        })),
      },
      { status: 400 }
    );
  }

  try {
    const supabase = await createClient();
    const summary = await syncConnectedChannels({
      supabase,
      userId: auth.user.id,
      platform: parsed.data.platform,
    });

    return NextResponse.json(summary);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unknown channel sync error';
    console.error('[api/channel-content/sync] Failed to sync:', message);
    return NextResponse.json(
      { error: 'Failed to sync connected channels' },
      { status: 500 }
    );
  }
}
