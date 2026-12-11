import 'server-only';

import { randomUUID } from 'node:crypto';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { getR2Env } from '@/lib/env';

export type MediaKind = 'video' | 'thumbnail';

export const DEFAULT_UPLOAD_EXPIRES_SECONDS = 900;
export const MAX_UPLOAD_EXPIRES_SECONDS = 900;
export const DEFAULT_VIEW_EXPIRES_SECONDS = 1800;
export const MAX_VIEW_EXPIRES_SECONDS = 3600;

const CONTENT_TYPE_EXTENSIONS: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const ALLOWED_CONTENT_TYPES_BY_KIND: Record<MediaKind, ReadonlySet<string>> = {
  video: new Set(['video/mp4', 'video/quicktime']),
  thumbnail: new Set(['image/jpeg', 'image/png', 'image/webp']),
};

interface CachedR2Client {
  client: S3Client;
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
}

let cachedR2Client: CachedR2Client | null = null;

function getR2Client(): { client: S3Client; bucketName: string } {
  const env = getR2Env();

  if (
    !cachedR2Client ||
    cachedR2Client.accountId !== env.accountId ||
    cachedR2Client.accessKeyId !== env.accessKeyId ||
    cachedR2Client.secretAccessKey !== env.secretAccessKey
  ) {
    const client = new S3Client({
      region: 'auto',
      endpoint: `https://${env.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: env.accessKeyId,
        secretAccessKey: env.secretAccessKey,
      },
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });

    cachedR2Client = {
      client,
      accountId: env.accountId,
      accessKeyId: env.accessKeyId,
      secretAccessKey: env.secretAccessKey,
    };
  }

  return {
    client: cachedR2Client.client,
    bucketName: env.bucketName,
  };
}

function clampExpiry(
  value: number | undefined,
  defaultSeconds: number,
  maxSeconds: number
): number {
  const candidate = value ?? defaultSeconds;
  if (!Number.isFinite(candidate) || candidate < 1) {
    return defaultSeconds;
  }
  return Math.min(Math.floor(candidate), maxSeconds);
}

function normalizeObjectBody(
  body: unknown
): ReadableStream<Uint8Array> | NodeJS.ReadableStream | null {
  if (!body || typeof body !== 'object') {
    return null;
  }

  if ('pipe' in body && typeof (body as { pipe?: unknown }).pipe === 'function') {
    return body as NodeJS.ReadableStream;
  }

  if (
    'getReader' in body &&
    typeof (body as { getReader?: unknown }).getReader === 'function'
  ) {
    return body as ReadableStream<Uint8Array>;
  }

  if (
    'transformToWebStream' in body &&
    typeof (body as { transformToWebStream?: unknown }).transformToWebStream ===
      'function'
  ) {
    return (
      body as { transformToWebStream: () => ReadableStream<Uint8Array> }
    ).transformToWebStream();
  }

  return null;
}

export function buildMediaObjectKey(params: {
  userId: string;
  contentId: string;
  kind: MediaKind;
  contentType: string;
}): string {
  const normalizedType = params.contentType.trim().toLowerCase();
  const allowedTypes = ALLOWED_CONTENT_TYPES_BY_KIND[params.kind];
  const ext = CONTENT_TYPE_EXTENSIONS[normalizedType];

  if (!allowedTypes.has(normalizedType) || !ext) {
    throw new Error(
      `Unsupported content type "${params.contentType}" for media kind "${params.kind}".`
    );
  }

  return `users/${params.userId}/content/${params.contentId}/${params.kind}-${randomUUID()}.${ext}`;
}

export async function createPresignedUploadUrl(params: {
  key: string;
  contentType: string;
  contentLength: number;
  expiresInSeconds?: number;
}): Promise<string> {
  const { client, bucketName } = getR2Client();
  const expiresIn = clampExpiry(
    params.expiresInSeconds,
    DEFAULT_UPLOAD_EXPIRES_SECONDS,
    MAX_UPLOAD_EXPIRES_SECONDS
  );

  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: params.key,
    ContentType: params.contentType,
    ContentLength: params.contentLength,
  });

  return getSignedUrl(client, command, { expiresIn });
}

export async function createPresignedViewUrl(params: {
  key: string;
  expiresInSeconds?: number;
}): Promise<string> {
  const { client, bucketName } = getR2Client();
  const expiresIn = clampExpiry(
    params.expiresInSeconds,
    DEFAULT_VIEW_EXPIRES_SECONDS,
    MAX_VIEW_EXPIRES_SECONDS
  );

  const command = new GetObjectCommand({
    Bucket: bucketName,
    Key: params.key,
  });

  return getSignedUrl(client, command, { expiresIn });
}

export async function getObjectStream(params: {
  key: string;
  range?: string;
}): Promise<{
  body: ReadableStream<Uint8Array> | NodeJS.ReadableStream | null;
  contentLength?: number;
  contentType?: string;
}> {
  const { client, bucketName } = getR2Client();
  const command = new GetObjectCommand({
    Bucket: bucketName,
    Key: params.key,
    ...(params.range ? { Range: params.range } : {}),
  });

  const response = await client.send(command);

  return {
    body: normalizeObjectBody(response.Body),
    contentLength: response.ContentLength,
    contentType: response.ContentType,
  };
}

export async function deleteObject(key: string): Promise<void> {
  const { client, bucketName } = getR2Client();
  const command = new DeleteObjectCommand({
    Bucket: bucketName,
    Key: key,
  });

  await client.send(command);
}
