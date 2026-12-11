import { NextResponse, type NextRequest } from 'next/server';
import { requireOwnerOrResponse } from '@/lib/auth/owner';
import {
  createPresignedViewUrl,
  DEFAULT_VIEW_EXPIRES_SECONDS,
} from '@/lib/r2/client';
import { createClient } from '@/lib/supabase/server';
import { presignViewSchema } from '@/lib/validation/schemas';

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

  const parsed = presignViewSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'Invalid media view request',
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.map(String).join('.'),
          message: issue.message,
        })),
      },
      { status: 400 }
    );
  }

  const { objectKey } = parsed.data;
  const { user } = auth;
  const expectedPrefix = `users/${user.id}/`;

  if (
    !objectKey.startsWith(expectedPrefix) ||
    objectKey.includes('..') ||
    objectKey.includes('\0')
  ) {
    return NextResponse.json(
      { error: 'Forbidden media object key' },
      { status: 403 }
    );
  }

  const supabase = await createClient();
  const [videoMatch, thumbnailMatch] = await Promise.all([
    supabase
      .from('content_items')
      .select('id')
      .eq('user_id', user.id)
      .eq('video_key', objectKey)
      .limit(1)
      .maybeSingle(),
    supabase
      .from('content_items')
      .select('id')
      .eq('user_id', user.id)
      .eq('thumbnail_key', objectKey)
      .limit(1)
      .maybeSingle(),
  ]);

  if (videoMatch.error || thumbnailMatch.error) {
    console.error(
      '[api/media/presign-view] Failed to verify media ownership:',
      videoMatch.error?.message ?? thumbnailMatch.error?.message
    );
    return NextResponse.json(
      { error: 'Failed to verify media object' },
      { status: 500 }
    );
  }

  if (!videoMatch.data && !thumbnailMatch.data) {
    return NextResponse.json(
      { error: 'Media object not found' },
      { status: 404 }
    );
  }

  try {
    const viewUrl = await createPresignedViewUrl({
      key: objectKey,
      expiresInSeconds: DEFAULT_VIEW_EXPIRES_SECONDS,
    });

    return NextResponse.json({
      viewUrl,
      expiresIn: DEFAULT_VIEW_EXPIRES_SECONDS,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unknown storage error';
    console.error(
      '[api/media/presign-view] Failed to generate presigned view URL:',
      message
    );
    return NextResponse.json(
      { error: 'Failed to generate view URL' },
      { status: 500 }
    );
  }
}
