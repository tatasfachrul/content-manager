import { NextResponse, type NextRequest } from 'next/server';
import { requireOwnerOrResponse } from '@/lib/auth/owner';
import { createClient } from '@/lib/supabase/server';
import {
  contentListQuerySchema,
  createContentSchema,
} from '@/lib/validation/schemas';
import {
  SOCIAL_PLATFORMS,
  type ContentItem,
  type ContentItemWithPlatforms,
  type PlatformPost,
  type SocialPlatform,
} from '@/types/content';

const PLATFORM_ORDER = new Map<SocialPlatform, number>(
  SOCIAL_PLATFORMS.map((platform, index) => [platform, index])
);

const LIST_QUERY_KEYS = [
  'stage',
  'platform',
  'status',
  'tag',
  'search',
  'from',
  'to',
  'limit',
  'offset',
] as const;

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

function isWithinDateRange(
  isoValue: string | null,
  fromMs: number | null,
  toMs: number | null
): boolean {
  if (!isoValue) {
    return false;
  }

  const timestamp = Date.parse(isoValue);
  if (Number.isNaN(timestamp)) {
    return false;
  }

  if (fromMs !== null && timestamp < fromMs) {
    return false;
  }

  if (toMs !== null && timestamp > toMs) {
    return false;
  }

  return true;
}

export async function GET(request: NextRequest) {
  const auth = await requireOwnerOrResponse();
  if (auth.response) {
    return auth.response;
  }

  const rawQuery: Record<string, string> = {};
  for (const key of LIST_QUERY_KEYS) {
    const value = request.nextUrl.searchParams.get(key);
    if (value !== null && value !== '') {
      rawQuery[key] = value;
    }
  }

  const parsed = contentListQuerySchema.safeParse(rawQuery);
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

  const {
    stage,
    platform,
    status,
    tag,
    search,
    from,
    to,
    limit = 100,
    offset = 0,
  } = parsed.data;
  const { user } = auth;

  const hasInMemoryFilters = Boolean(
    tag || search || platform || status || from || to
  );

  const supabase = await createClient();
  let query = supabase
    .from('content_items')
    .select('*, platform_posts(*)')
    .eq('user_id', user.id)
    .order('updated_at', { ascending: false });

  if (stage) {
    query = query.eq('stage', stage);
  }

  if (!hasInMemoryFilters) {
    query = query.range(offset, offset + limit - 1);
  }

  const { data, error } = await query;

  if (error) {
    console.error('[api/content] Failed to fetch content items:', error.message);
    return NextResponse.json(
      { error: 'Failed to load content items' },
      { status: 500 }
    );
  }

  let items = ((data ?? []) as ContentItemWithPlatforms[]).map(
    normalizeContentItem
  );

  if (hasInMemoryFilters) {
    const normalizedTag = tag?.toLowerCase();
    const normalizedSearch = search?.toLowerCase();
    const fromMs = from ? Date.parse(from) : null;
    const toMs = to ? Date.parse(to) : null;

    items = items.filter((item) => {
      if (
        normalizedTag &&
        !item.tags.some((t) => t.toLowerCase() === normalizedTag)
      ) {
        return false;
      }

      if (normalizedSearch) {
        const matchesTitle = item.title.toLowerCase().includes(normalizedSearch);
        const matchesHook =
          item.hook?.toLowerCase().includes(normalizedSearch) ?? false;
        const matchesScript =
          item.script?.toLowerCase().includes(normalizedSearch) ?? false;
        const matchesTags = item.tags.some((t) =>
          t.toLowerCase().includes(normalizedSearch)
        );

        if (!matchesTitle && !matchesHook && !matchesScript && !matchesTags) {
          return false;
        }
      }

      if (platform && status) {
        const matchesPlatformStatus = item.platform_posts.some(
          (post) => post.platform === platform && post.status === status
        );
        if (!matchesPlatformStatus) {
          return false;
        }
      } else if (platform) {
        const matchesPlatform = item.platform_posts.some(
          (post) => post.platform === platform && post.enabled
        );
        if (!matchesPlatform) {
          return false;
        }
      } else if (status) {
        const matchesStatus = item.platform_posts.some(
          (post) => post.status === status
        );
        if (!matchesStatus) {
          return false;
        }
      }

      if (fromMs !== null || toMs !== null) {
        const matchesDateRange = item.platform_posts.some(
          (post) =>
            isWithinDateRange(post.scheduled_at, fromMs, toMs) ||
            isWithinDateRange(post.published_at, fromMs, toMs)
        );
        if (!matchesDateRange) {
          return false;
        }
      }

      return true;
    });

    items = items.slice(offset, offset + limit);
  }

  return NextResponse.json({ items });
}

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

  const parsed = createContentSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'Invalid content item payload',
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.map(String).join('.'),
          message: issue.message,
        })),
      },
      { status: 400 }
    );
  }

  const { user } = auth;
  const supabase = await createClient();

  const { data: createdItem, error: createError } = await supabase
    .from('content_items')
    .insert({
      user_id: user.id,
      title: parsed.data.title,
      hook: parsed.data.hook ?? null,
      script: parsed.data.script ?? null,
      stage: parsed.data.stage ?? 'idea',
      tags: parsed.data.tags ?? [],
      notes: parsed.data.notes ?? null,
    })
    .select('*')
    .single();

  if (createError || !createdItem) {
    console.error(
      '[api/content] Failed to create content item:',
      createError?.message ?? 'Missing created row'
    );
    return NextResponse.json(
      { error: 'Failed to create content item' },
      { status: 500 }
    );
  }

  const typedItem = createdItem as ContentItem;
  const platformPostRows = SOCIAL_PLATFORMS.map((platform) => ({
    content_item_id: typedItem.id,
    user_id: user.id,
    platform,
    enabled: true,
    status: 'draft' as const,
    hashtags: [] as string[],
    platform_options: {},
  }));

  const { data: createdPosts, error: postsError } = await supabase
    .from('platform_posts')
    .insert(platformPostRows)
    .select('*');

  if (postsError || !createdPosts) {
    console.error(
      '[api/content] Failed to initialize platform posts:',
      postsError?.message ?? 'Missing platform post rows'
    );

    const { error: rollbackError } = await supabase
      .from('content_items')
      .delete()
      .eq('id', typedItem.id)
      .eq('user_id', user.id);

    if (rollbackError) {
      console.error(
        '[api/content] Failed to roll back content item after platform_posts insert error:',
        rollbackError.message
      );
    }

    return NextResponse.json(
      { error: 'Failed to initialize platform posts' },
      { status: 500 }
    );
  }

  const item = normalizeContentItem({
    ...typedItem,
    platform_posts: createdPosts as PlatformPost[],
  });

  return NextResponse.json({ item }, { status: 201 });
}
