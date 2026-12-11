import { NextResponse, type NextRequest } from 'next/server';
import { requireOwnerOrResponse } from '@/lib/auth/owner';
import {
  buildMediaObjectKey,
  createPresignedUploadUrl,
  DEFAULT_UPLOAD_EXPIRES_SECONDS,
} from '@/lib/r2/client';
import { createClient } from '@/lib/supabase/server';
import { presignUploadSchema } from '@/lib/validation/schemas';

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

  const parsed = presignUploadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'Invalid media upload request',
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.map(String).join('.'),
          message: issue.message,
        })),
      },
      { status: 400 }
    );
  }

  const { contentId, kind, contentType, fileSizeBytes } = parsed.data;
  const { user } = auth;

  const supabase = await createClient();
  const { data: contentItem, error: dbError } = await supabase
    .from('content_items')
    .select('id')
    .eq('id', contentId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (dbError) {
    console.error(
      '[api/media/presign-upload] Failed to verify content ownership:',
      dbError.message
    );
    return NextResponse.json(
      { error: 'Failed to verify content item' },
      { status: 500 }
    );
  }

  if (!contentItem) {
    return NextResponse.json(
      { error: 'Content item not found' },
      { status: 404 }
    );
  }

  try {
    const objectKey = buildMediaObjectKey({
      userId: user.id,
      contentId,
      kind,
      contentType,
    });

    const uploadUrl = await createPresignedUploadUrl({
      key: objectKey,
      contentType,
      contentLength: fileSizeBytes,
      expiresInSeconds: DEFAULT_UPLOAD_EXPIRES_SECONDS,
    });

    return NextResponse.json({
      uploadUrl,
      objectKey,
      expiresIn: DEFAULT_UPLOAD_EXPIRES_SECONDS,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unknown storage error';
    console.error(
      '[api/media/presign-upload] Failed to generate presigned upload URL:',
      message
    );
    return NextResponse.json(
      { error: 'Failed to generate upload URL' },
      { status: 500 }
    );
  }
}
