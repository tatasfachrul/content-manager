import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { requireOwnerOrResponse } from '@/lib/auth/owner';
import { deleteObject } from '@/lib/r2/client';
import { createClient } from '@/lib/supabase/server';
import { updateContentSchema } from '@/lib/validation/schemas';
import {
  SOCIAL_PLATFORMS,
  type ContentItemWithPlatforms,
  type PlatformPost,
  type PublishLog,
  type SocialPlatform,
} from '@/types/content';

type RouteContext = {
  params: Promise<{ id: string }>;
};

const uuidSchema = z.uuid();

const PLATFORM_ORDER = new Map<SocialPlatform, number>(
  SOCIAL_PLATFORMS.map((platform, index) => [platform, index])
);

function sortPlatformPosts(posts: PlatformPost[]): PlatformPost[] {
  return [...posts].sort((a, b) => {
    const orderA = PLATFORM_ORDER.get(a.platform) ?? Number.MAX_SAFE_INTEGER;
    const orderB = PLATFORM_ORDER.get(b.platform) ?? Number.MAX_SAFE_INTEGER;
    return orderA - orderB;
  });
}

function normalizeContentItem(
  row: ContentItemWithPlatforms
): ContentItemWithPlatforms {
  return {
    ...row,
    tags: Array.isArray(row.tags) ? row.tags : [],
    platform_posts: sortPlatformPosts(
      Array.isArray(row.platform_posts) ? row.platform_posts : []
    ),
  };
}

function isValidContentMediaKey(
  key: string,
  userId: string,
  contentId: string
): boolean {
  const expectedPrefix = `users/${userId}/content/${contentId}/`;
  return (
    key.startsWith(expectedPrefix) &&
    !key.includes('..') &&
    !key.includes('\0')
  );
}

async function bestEffortDeleteMedia(
  key: string,
  logPrefix: string
): Promise<void> {
  try {
    await deleteObject(key);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unknown storage error';
    console.error(
      `${logPrefix} Best-effort R2 object deletion failed for key "${key}":`,
      message
    );
  }
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const auth = await requireOwnerOrResponse();
  if (auth.response) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid content ID' }, { status: 400 });
  }

  const { user } = auth;
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('content_items')
    .select('*, platform_posts(*)')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) {
    console.error(
      '[api/content/[id]] Failed to fetch content item:',
      error.message
    );
    return NextResponse.json(
      { error: 'Failed to load content item' },
      { status: 500 }
    );
  }

  if (!data) {
    return NextResponse.json(
      { error: 'Content item not found' },
      { status: 404 }
    );
  }

  const item = normalizeContentItem(data as ContentItemWithPlatforms);
  const platformPostIds = item.platform_posts.map((post) => post.id);

  let publishLogs: PublishLog[] = [];
  if (platformPostIds.length > 0) {
    const { data: logsData, error: logsError } = await supabase
      .from('publish_logs')
      .select('*')
      .eq('user_id', user.id)
      .in('platform_post_id', platformPostIds)
      .order('created_at', { ascending: false })
      .limit(50);

    if (logsError) {
      console.error(
        '[api/content/[id]] Failed to fetch publish logs:',
        logsError.message
      );
      return NextResponse.json(
        { error: 'Failed to load publish logs' },
        { status: 500 }
      );
    }

    publishLogs = (logsData ?? []) as PublishLog[];
  }

  return NextResponse.json({ item, publish_logs: publishLogs });
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = await requireOwnerOrResponse();
  if (auth.response) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid content ID' }, { status: 400 });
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

  const parsed = updateContentSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'Invalid content update payload',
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

  if (
    typeof payload.video_key === 'string' &&
    !isValidContentMediaKey(payload.video_key, user.id, id)
  ) {
    return NextResponse.json(
      { error: 'Forbidden media object key' },
      { status: 403 }
    );
  }

  if (
    typeof payload.thumbnail_key === 'string' &&
    !isValidContentMediaKey(payload.thumbnail_key, user.id, id)
  ) {
    return NextResponse.json(
      { error: 'Forbidden media object key' },
      { status: 403 }
    );
  }

  const supabase = await createClient();
  const { data: existing, error: fetchError } = await supabase
    .from('content_items')
    .select('id, video_key, thumbnail_key')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle();

  if (fetchError) {
    console.error(
      '[api/content/[id]] Failed to fetch existing content item:',
      fetchError.message
    );
    return NextResponse.json(
      { error: 'Failed to load content item' },
      { status: 500 }
    );
  }

  if (!existing) {
    return NextResponse.json(
      { error: 'Content item not found' },
      { status: 404 }
    );
  }

  const updateData: Record<string, unknown> = {};
  if (payload.title !== undefined) updateData.title = payload.title;
  if (payload.hook !== undefined) updateData.hook = payload.hook;
  if (payload.script !== undefined) updateData.script = payload.script;
  if (payload.stage !== undefined) updateData.stage = payload.stage;
  if (payload.tags !== undefined) updateData.tags = payload.tags;
  if (payload.video_key !== undefined) updateData.video_key = payload.video_key;
  if (payload.thumbnail_key !== undefined) {
    updateData.thumbnail_key = payload.thumbnail_key;
  }
  if (payload.video_duration_sec !== undefined) {
    updateData.video_duration_sec = payload.video_duration_sec;
  }
  if (payload.video_size_bytes !== undefined) {
    updateData.video_size_bytes = payload.video_size_bytes;
  }
  if (payload.notes !== undefined) updateData.notes = payload.notes;

  const { data: updated, error: updateError } = await supabase
    .from('content_items')
    .update(updateData)
    .eq('id', id)
    .eq('user_id', user.id)
    .select('*, platform_posts(*)')
    .single();

  if (updateError || !updated) {
    console.error(
      '[api/content/[id]] Failed to update content item:',
      updateError?.message ?? 'Missing updated row'
    );
    return NextResponse.json(
      { error: 'Failed to update content item' },
      { status: 500 }
    );
  }

  const staleKeys = new Set<string>();
  if (
    payload.video_key !== undefined &&
    existing.video_key &&
    existing.video_key !== payload.video_key
  ) {
    staleKeys.add(existing.video_key);
  }
  if (
    payload.thumbnail_key !== undefined &&
    existing.thumbnail_key &&
    existing.thumbnail_key !== payload.thumbnail_key
  ) {
    staleKeys.add(existing.thumbnail_key);
  }

  if (staleKeys.size > 0) {
    await Promise.all(
      Array.from(staleKeys).map((key) =>
        bestEffortDeleteMedia(key, '[api/content/[id]] PATCH')
      )
    );
  }

  const item = normalizeContentItem(updated as ContentItemWithPlatforms);
  return NextResponse.json({ item });
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const auth = await requireOwnerOrResponse();
  if (auth.response) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid content ID' }, { status: 400 });
  }

  const { user } = auth;
  const supabase = await createClient();

  const { data: existing, error: fetchError } = await supabase
    .from('content_items')
    .select('id, video_key, thumbnail_key')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle();

  if (fetchError) {
    console.error(
      '[api/content/[id]] Failed to fetch content item for deletion:',
      fetchError.message
    );
    return NextResponse.json(
      { error: 'Failed to load content item' },
      { status: 500 }
    );
  }

  if (!existing) {
    return NextResponse.json(
      { error: 'Content item not found' },
      { status: 404 }
    );
  }

  const { error: deleteError } = await supabase
    .from('content_items')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id);

  if (deleteError) {
    console.error(
      '[api/content/[id]] Failed to delete content item:',
      deleteError.message
    );
    return NextResponse.json(
      { error: 'Failed to delete content item' },
      { status: 500 }
    );
  }

  const mediaKeys = new Set<string>();
  if (existing.video_key) {
    mediaKeys.add(existing.video_key);
  }
  if (existing.thumbnail_key) {
    mediaKeys.add(existing.thumbnail_key);
  }

  if (mediaKeys.size > 0) {
    await Promise.all(
      Array.from(mediaKeys).map((key) =>
        bestEffortDeleteMedia(key, '[api/content/[id]] DELETE')
      )
    );
  }

  return NextResponse.json({ ok: true, id });
}
