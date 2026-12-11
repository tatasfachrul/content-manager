import { z } from 'zod';
import {
  CONTENT_STAGES,
  PUBLISH_STATUSES,
  SOCIAL_PLATFORMS,
} from '@/types/content';

export const ALLOWED_VIDEO_CONTENT_TYPES = [
  'video/mp4',
  'video/quicktime',
] as const;

export const ALLOWED_THUMBNAIL_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const MAX_VIDEO_SIZE_BYTES = 524_288_000; // 500 MiB
export const MAX_THUMBNAIL_SIZE_BYTES = 10_485_760; // 10 MiB

export const presignUploadSchema = z
  .object({
    contentId: z.uuid(),
    kind: z.enum(['video', 'thumbnail']),
    contentType: z.string().trim().min(1),
    fileSizeBytes: z.number().int().positive(),
  })
  .superRefine((data, ctx) => {
    if (data.kind === 'video') {
      if (
        !(ALLOWED_VIDEO_CONTENT_TYPES as readonly string[]).includes(
          data.contentType
        )
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['contentType'],
          message: `Video contentType must be one of: ${ALLOWED_VIDEO_CONTENT_TYPES.join(', ')}`,
        });
      }
      if (data.fileSizeBytes > MAX_VIDEO_SIZE_BYTES) {
        ctx.addIssue({
          code: 'custom',
          path: ['fileSizeBytes'],
          message: `Video fileSizeBytes must not exceed ${MAX_VIDEO_SIZE_BYTES} bytes (500 MB)`,
        });
      }
    } else {
      if (
        !(ALLOWED_THUMBNAIL_CONTENT_TYPES as readonly string[]).includes(
          data.contentType
        )
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['contentType'],
          message: `Thumbnail contentType must be one of: ${ALLOWED_THUMBNAIL_CONTENT_TYPES.join(', ')}`,
        });
      }
      if (data.fileSizeBytes > MAX_THUMBNAIL_SIZE_BYTES) {
        ctx.addIssue({
          code: 'custom',
          path: ['fileSizeBytes'],
          message: `Thumbnail fileSizeBytes must not exceed ${MAX_THUMBNAIL_SIZE_BYTES} bytes (10 MB)`,
        });
      }
    }
  });

export const presignViewSchema = z.object({
  objectKey: z.string().min(1),
});

export const createContentSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200),
  hook: z.string().max(2000).nullable().optional(),
  script: z.string().max(20000).nullable().optional(),
  stage: z.enum(CONTENT_STAGES).optional(),
  tags: z.array(z.string().trim().min(1).max(50)).max(30).optional(),
  notes: z.string().max(10000).nullable().optional(),
});

export const updateContentSchema = z
  .object({
    title: z.string().trim().min(1, 'Title is required').max(200).optional(),
    hook: z.string().max(2000).nullable().optional(),
    script: z.string().max(20000).nullable().optional(),
    stage: z.enum(CONTENT_STAGES).optional(),
    tags: z.array(z.string().trim().min(1).max(50)).max(30).optional(),
    video_key: z.string().min(1).max(512).nullable().optional(),
    thumbnail_key: z.string().min(1).max(512).nullable().optional(),
    video_duration_sec: z.number().nonnegative().max(86400).nullable().optional(),
    video_size_bytes: z
      .number()
      .int()
      .positive()
      .max(MAX_VIDEO_SIZE_BYTES)
      .nullable()
      .optional(),
    notes: z.string().max(10000).nullable().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one field must be provided',
  });

export const instagramOptionsSchema = z.object({
  shareToFeed: z.boolean().optional(),
  thumbOffsetMs: z.number().int().nonnegative().optional(),
  locationId: z.string().trim().min(1).max(128).optional(),
  collaborators: z.array(z.string().trim().min(1).max(64)).max(5).optional(),
});

export const facebookOptionsSchema = z.object({
  title: z.string().trim().max(255).optional(),
  allowRemix: z.boolean().optional(),
});

export const youtubeOptionsSchema = z.object({
  privacyStatus: z.enum(['private', 'unlisted', 'public']).optional(),
  madeForKids: z.boolean().optional(),
  categoryId: z.string().trim().min(1).max(16).optional(),
  notifySubscribers: z.boolean().optional(),
  appendShortsTag: z.boolean().optional(),
});

export const tiktokOptionsSchema = z.object({
  postMode: z.enum(['direct_post', 'inbox_draft']).optional(),
  privacyLevel: z
    .enum([
      'PUBLIC_TO_EVERYONE',
      'MUTUAL_FOLLOW_FRIENDS',
      'FOLLOWER_OF_CREATOR',
      'SELF_ONLY',
    ])
    .optional(),
  disableDuet: z.boolean().optional(),
  disableStitch: z.boolean().optional(),
  disableComment: z.boolean().optional(),
  brandContentToggle: z.boolean().optional(),
  brandOrganicToggle: z.boolean().optional(),
});

export const platformOptionsSchema = z.object({
  ...instagramOptionsSchema.shape,
  ...facebookOptionsSchema.shape,
  ...youtubeOptionsSchema.shape,
  ...tiktokOptionsSchema.shape,
});

const optionalNullableUrlSchema = z
  .union([
    z.string().trim().max(2048).pipe(z.url()),
    z.literal(''),
    z.null(),
  ])
  .transform((value) => (value === '' ? null : value))
  .optional();

export const updatePlatformPostSchema = z
  .object({
    enabled: z.boolean().optional(),
    title: z.string().max(200).nullable().optional(),
    caption: z.string().max(5000).nullable().optional(),
    hashtags: z.array(z.string().trim().min(1).max(100)).max(50).optional(),
    platform_options: platformOptionsSchema.optional(),
    scheduled_at: z.iso.datetime({ offset: true }).nullable().optional(),
    status: z.enum(['draft', 'scheduled', 'published']).optional(),
    published_url: optionalNullableUrlSchema,
    published_at: z.iso.datetime({ offset: true }).nullable().optional(),
    views: z.number().int().nonnegative().nullable().optional(),
    likes: z.number().int().nonnegative().nullable().optional(),
    comments: z.number().int().nonnegative().nullable().optional(),
    shares: z.number().int().nonnegative().nullable().optional(),
    learnings: z.string().max(10000).nullable().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one field must be provided',
  });

export const contentListQuerySchema = z.object({
  stage: z.enum(CONTENT_STAGES).optional(),
  platform: z.enum(SOCIAL_PLATFORMS).optional(),
  status: z.enum(PUBLISH_STATUSES).optional(),
  tag: z.string().trim().min(1).max(50).optional(),
  search: z.string().trim().min(1).max(200).optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export const channelContentQuerySchema = z.object({
  source: z.enum(['all', 'app', 'external']).optional(),
  status: z
    .enum(['all', 'published', 'scheduled', 'processing', 'failed'])
    .optional(),
  platform: z.enum(SOCIAL_PLATFORMS).optional(),
  search: z.string().trim().min(1).max(200).optional(),
  sort: z
    .enum([
      'date_desc',
      'date_asc',
      'views_desc',
      'engagement_desc',
      'comments_desc',
    ])
    .optional(),
});

export const syncChannelContentSchema = z.object({
  platform: z.enum(SOCIAL_PLATFORMS).optional(),
});

export const linkExternalPostSchema = z.object({
  externalRecordId: z.uuid(),
  contentItemId: z.uuid().nullable(),
});

export const resolveAccountSwitchSchema = z.object({
  platform: z.enum(SOCIAL_PLATFORMS),
  action: z.enum(['clear_and_sync', 'keep']),
});

export type PresignUploadInput = z.infer<typeof presignUploadSchema>;
export type PresignViewInput = z.infer<typeof presignViewSchema>;
export type CreateContentInput = z.infer<typeof createContentSchema>;
export type UpdateContentInput = z.infer<typeof updateContentSchema>;
export type UpdatePlatformPostInput = z.infer<typeof updatePlatformPostSchema>;
export type ContentListQuery = z.infer<typeof contentListQuerySchema>;
export type ChannelContentQuery = z.infer<typeof channelContentQuerySchema>;
export type SyncChannelContentInput = z.infer<typeof syncChannelContentSchema>;
export type LinkExternalPostInput = z.infer<typeof linkExternalPostSchema>;
export type ResolveAccountSwitchInput = z.infer<typeof resolveAccountSwitchSchema>;
