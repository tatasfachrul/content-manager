import { NextResponse, type NextRequest } from 'next/server';
import { requireOwnerOrResponse } from '@/lib/auth/owner';
import { createClient } from '@/lib/supabase/server';
import { linkExternalPostSchema } from '@/lib/validation/schemas';
import type { ExternalChannelPost, PlatformPost } from '@/types/content';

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

  const parsed = linkExternalPostSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'Invalid link payload',
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.map(String).join('.'),
          message: issue.message,
        })),
      },
      { status: 400 }
    );
  }

  const { externalRecordId, contentItemId } = parsed.data;
  const supabase = await createClient();
  const userId = auth.user.id;

  const { data: extData, error: extError } = await supabase
    .from('external_channel_posts')
    .select('*')
    .eq('id', externalRecordId)
    .eq('user_id', userId)
    .maybeSingle();

  if (extError) {
    console.error('[api/channel-content/link] Failed to load external post:', extError.message);
    return NextResponse.json(
      { error: 'Failed to load external channel post' },
      { status: 500 }
    );
  }

  if (!extData) {
    return NextResponse.json(
      { error: 'External channel post not found' },
      { status: 404 }
    );
  }

  const externalPost = extData as ExternalChannelPost;

  if (contentItemId === null) {
    const { error: unlinkError } = await supabase
      .from('external_channel_posts')
      .update({ linked_platform_post_id: null })
      .eq('id', externalRecordId)
      .eq('user_id', userId);

    if (unlinkError) {
      return NextResponse.json(
        { error: 'Failed to unlink external channel post' },
        { status: 500 }
      );
    }

    return NextResponse.json({ linked: false, platformPostId: null });
  }

  const { data: ppData, error: ppError } = await supabase
    .from('platform_posts')
    .select('*')
    .eq('content_item_id', contentItemId)
    .eq('platform', externalPost.platform)
    .eq('user_id', userId)
    .maybeSingle();

  if (ppError) {
    console.error('[api/channel-content/link] Failed to load target platform post:', ppError.message);
    return NextResponse.json(
      { error: 'Failed to load target content item' },
      { status: 500 }
    );
  }

  if (!ppData) {
    return NextResponse.json(
      { error: 'Target content item or platform slot not found' },
      { status: 404 }
    );
  }

  const targetPost = ppData as PlatformPost;

  const { error: linkError } = await supabase
    .from('external_channel_posts')
    .update({ linked_platform_post_id: targetPost.id })
    .eq('id', externalRecordId)
    .eq('user_id', userId);

  if (linkError) {
    return NextResponse.json(
      { error: 'Failed to link external channel post' },
      { status: 500 }
    );
  }

  const postPatch: Record<string, unknown> = {
    enabled: true,
    status: externalPost.status,
    platform_post_id: targetPost.platform_post_id ?? externalPost.external_post_id,
    published_url: targetPost.published_url ?? externalPost.published_url,
    published_at: targetPost.published_at ?? externalPost.published_at,
    scheduled_at: targetPost.scheduled_at ?? externalPost.scheduled_at,
    metrics_synced_at: externalPost.last_synced_at,
    metrics_source: 'synced',
  };

  if (externalPost.views !== null) postPatch.views = externalPost.views;
  if (externalPost.likes !== null) postPatch.likes = externalPost.likes;
  if (externalPost.comments !== null) postPatch.comments = externalPost.comments;
  if (externalPost.shares !== null) postPatch.shares = externalPost.shares;

  await supabase
    .from('platform_posts')
    .update(postPatch)
    .eq('id', targetPost.id)
    .eq('user_id', userId);

  return NextResponse.json({
    linked: true,
    platformPostId: targetPost.id,
  });
}
