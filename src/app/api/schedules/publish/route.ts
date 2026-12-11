import { handleSchedule } from '@vercel/schedules';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  pollProcessingPosts,
  publishPlatformPost,
  sanitizePlatformError,
} from '@/lib/publishers';
import type { PlatformPost } from '@/types/content';

export const POST = handleSchedule(async (metadata) => {
  const supabase = createAdminClient();
  const executionId = metadata.executionId;

  const pollSummary = await pollProcessingPosts({
    supabase,
    executionId,
    limit: 20,
  });

  const { data: claimedPosts, error: claimError } = await supabase.rpc(
    'claim_due_platform_posts',
    { p_limit: 10 }
  );

  if (claimError) {
    throw new Error(
      `Failed to claim due platform posts: ${sanitizePlatformError(claimError)}`
    );
  }

  const posts = (claimedPosts ?? []) as PlatformPost[];
  const publishSummary = {
    claimed: posts.length,
    published: 0,
    processing: 0,
    failed: 0,
    skipped: 0,
  };

  for (const post of posts) {
    try {
      const result = await publishPlatformPost({
        supabase,
        platformPostId: post.id,
        userId: post.user_id,
        executionId,
        incrementAttempts: false,
      });

      if (result.skipped) {
        publishSummary.skipped += 1;
      } else if (result.status === 'published') {
        publishSummary.published += 1;
      } else if (result.status === 'processing') {
        publishSummary.processing += 1;
      } else {
        publishSummary.failed += 1;
      }
    } catch (error) {
      publishSummary.failed += 1;
      console.error(
        '[schedules/publish] Unexpected error publishing claimed post:',
        {
          platformPostId: post.id,
          executionId,
          error: sanitizePlatformError(error),
        }
      );
    }
  }

  console.info('[schedules/publish] Completed scheduled run', {
    name: metadata.name,
    executionId,
    scheduledAt: metadata.scheduledAt.toISOString(),
    pollSummary,
    publishSummary,
  });
});
