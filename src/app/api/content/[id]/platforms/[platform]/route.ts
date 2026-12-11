import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { requireOwnerOrResponse } from '@/lib/auth/owner';
import { createClient } from '@/lib/supabase/server';
import { updatePlatformPostSchema } from '@/lib/validation/schemas';
import { SOCIAL_PLATFORMS, type PlatformPost } from '@/types/content';

type RouteContext = {
  params: Promise<{ id: string; platform: string }>;
};

const uuidSchema = z.uuid();
const platformSchema = z.enum(SOCIAL_PLATFORMS);

export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = await requireOwnerOrResponse();
  if (auth.response) {
    return auth.response;
  }

  const { id, platform } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid content ID' }, { status: 400 });
  }

  const parsedPlatform = platformSchema.safeParse(platform);
  if (!parsedPlatform.success) {
    return NextResponse.json(
      { error: 'Invalid social platform' },
      { status: 400 }
    );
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

  const parsed = updatePlatformPostSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'Invalid platform post payload',
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.map(String).join('.'),
          message: issue.message,
        })),
      },
      { status: 400 }
    );
  }

  const { user } = auth;
  const payload = parsed.data;
  const validPlatform = parsedPlatform.data;
  const supabase = await createClient();

  const { data: existingData, error: fetchError } = await supabase
    .from('platform_posts')
    .select('*')
    .eq('content_item_id', id)
    .eq('platform', validPlatform)
    .eq('user_id', user.id)
    .maybeSingle();

  if (fetchError) {
    console.error(
      '[api/content/[id]/platforms/[platform]] Failed to fetch platform post:',
      fetchError.message
    );
    return NextResponse.json(
      { error: 'Failed to load platform post' },
      { status: 500 }
    );
  }

  if (!existingData) {
    return NextResponse.json(
      { error: 'Platform post not found' },
      { status: 404 }
    );
  }

  const existing = existingData as PlatformPost;

  if (
    (existing.status === 'queued' || existing.status === 'processing') &&
    payload.status !== undefined
  ) {
    return NextResponse.json(
      { error: 'Cannot change status while post is queued or processing' },
      { status: 409 }
    );
  }

  const nextStatus = payload.status ?? existing.status;
  const nextScheduledAt =
    payload.scheduled_at !== undefined
      ? payload.scheduled_at
      : existing.scheduled_at;

  if (nextStatus === 'scheduled' && !nextScheduledAt) {
    return NextResponse.json(
      { error: 'A schedule date and time is required before scheduling' },
      { status: 400 }
    );
  }

  const updateData: Record<string, unknown> = {};
  if (payload.enabled !== undefined) updateData.enabled = payload.enabled;
  if (payload.title !== undefined) updateData.title = payload.title;
  if (payload.caption !== undefined) updateData.caption = payload.caption;
  if (payload.hashtags !== undefined) updateData.hashtags = payload.hashtags;
  if (payload.scheduled_at !== undefined) {
    updateData.scheduled_at = payload.scheduled_at;
  }
  if (payload.status !== undefined) updateData.status = payload.status;
  if (payload.published_url !== undefined) {
    updateData.published_url = payload.published_url;
  }
  if (payload.views !== undefined) updateData.views = payload.views;
  if (payload.likes !== undefined) updateData.likes = payload.likes;
  if (payload.comments !== undefined) updateData.comments = payload.comments;
  if (payload.shares !== undefined) updateData.shares = payload.shares;
  if (payload.learnings !== undefined) updateData.learnings = payload.learnings;

  if (payload.published_at !== undefined) {
    updateData.published_at = payload.published_at;
  } else if (
    payload.status === 'published' &&
    existing.published_at === null
  ) {
    updateData.published_at = new Date().toISOString();
  }

  if (payload.platform_options !== undefined) {
    const existingOptions =
      existing.platform_options &&
      typeof existing.platform_options === 'object' &&
      !Array.isArray(existing.platform_options)
        ? (existing.platform_options as Record<string, unknown>)
        : {};

    updateData.platform_options = {
      ...existingOptions,
      ...payload.platform_options,
    };
  }

  const { data: updated, error: updateError } = await supabase
    .from('platform_posts')
    .update(updateData)
    .eq('id', existing.id)
    .eq('content_item_id', id)
    .eq('platform', validPlatform)
    .eq('user_id', user.id)
    .select('*')
    .single();

  if (updateError || !updated) {
    console.error(
      '[api/content/[id]/platforms/[platform]] Failed to update platform post:',
      updateError?.message ?? 'Missing updated row'
    );
    return NextResponse.json(
      { error: 'Failed to update platform post' },
      { status: 500 }
    );
  }

  return NextResponse.json({ platform_post: updated as PlatformPost });
}
