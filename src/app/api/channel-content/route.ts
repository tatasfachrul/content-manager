import { NextResponse, type NextRequest } from 'next/server';
import { requireOwnerOrResponse } from '@/lib/auth/owner';
import { getMergedChannelContent } from '@/lib/channel-content/merge';
import { createClient } from '@/lib/supabase/server';
import { channelContentQuerySchema } from '@/lib/validation/schemas';

const QUERY_KEYS = ['source', 'status', 'platform', 'search', 'sort'] as const;

export async function GET(request: NextRequest) {
  const auth = await requireOwnerOrResponse();
  if (auth.response) {
    return auth.response;
  }

  const rawQuery: Record<string, string> = {};
  for (const key of QUERY_KEYS) {
    const value = request.nextUrl.searchParams.get(key);
    if (value !== null && value !== '') {
      rawQuery[key] = value;
    }
  }

  const parsed = channelContentQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'Invalid query parameters',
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
    const payload = await getMergedChannelContent({
      supabase,
      userId: auth.user.id,
      filters: parsed.data,
    });

    return NextResponse.json(payload);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unknown channel content error';
    console.error('[api/channel-content] Failed to load:', message);
    return NextResponse.json(
      { error: 'Failed to load channel content' },
      { status: 500 }
    );
  }
}
