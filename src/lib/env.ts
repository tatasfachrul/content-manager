import type { SocialPlatform } from '@/types/content';

function assertRequiredVars(entries: Array<[string, string | undefined]>): void {
  const missing = entries
    .filter(([, value]) => !value || value.trim().length === 0)
    .map(([name]) => name);

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}`
    );
  }
}

export interface SupabaseEnv {
  url: string;
  anonKey: string;
}

export function getSupabaseEnv(): SupabaseEnv {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  assertRequiredVars([
    ['NEXT_PUBLIC_SUPABASE_URL', url],
    ['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY)', anonKey],
  ]);

  return {
    url: url as string,
    anonKey: anonKey as string,
  };
}

export interface SupabaseAdminEnv {
  url: string;
  serviceRoleKey: string;
}

export function getSupabaseAdminEnv(): SupabaseAdminEnv {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey =
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  assertRequiredVars([
    ['NEXT_PUBLIC_SUPABASE_URL', url],
    ['SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY)', serviceRoleKey],
  ]);

  return {
    url: url as string,
    serviceRoleKey: serviceRoleKey as string,
  };
}

export function getAllowedUserEmail(): string {
  const email = process.env.ALLOWED_USER_EMAIL?.trim().toLowerCase();

  assertRequiredVars([['ALLOWED_USER_EMAIL', email]]);

  return email as string;
}

export interface R2Env {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  publicBaseUrl?: string;
}

export function getR2Env(): R2Env {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucketName = process.env.R2_BUCKET_NAME?.trim();
  const publicBaseUrl = process.env.R2_PUBLIC_BASE_URL?.trim();

  assertRequiredVars([
    ['R2_ACCOUNT_ID', accountId],
    ['R2_ACCESS_KEY_ID', accessKeyId],
    ['R2_SECRET_ACCESS_KEY', secretAccessKey],
    ['R2_BUCKET_NAME', bucketName],
  ]);

  return {
    accountId: accountId as string,
    accessKeyId: accessKeyId as string,
    secretAccessKey: secretAccessKey as string,
    bucketName: bucketName as string,
    ...(publicBaseUrl ? { publicBaseUrl: publicBaseUrl.replace(/\/+$/, '') } : {}),
  };
}

export interface PlatformEnvStatus {
  configured: boolean;
  missingEnvVars: string[];
}

const PLATFORM_REQUIRED_ENV_VARS: Record<SocialPlatform, readonly string[]> = {
  instagram: ['META_APP_ID', 'META_APP_SECRET'],
  facebook: ['META_APP_ID', 'META_APP_SECRET'],
  youtube: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
  tiktok: ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET'],
};

export function getPlatformEnvStatus(platform: SocialPlatform): PlatformEnvStatus {
  const requiredVars = PLATFORM_REQUIRED_ENV_VARS[platform];
  const missingEnvVars: string[] = [];

  for (const envName of requiredVars) {
    const value = process.env[envName];
    if (!value || value.trim().length === 0) {
      missingEnvVars.push(envName);
    }
  }

  return {
    configured: missingEnvVars.length === 0,
    missingEnvVars,
  };
}

export function getPlatformEnv(platform: SocialPlatform): {
  clientId: string;
  clientSecret: string;
} {
  if (platform === 'instagram' || platform === 'facebook') {
    const clientId = process.env.META_APP_ID?.trim();
    const clientSecret = process.env.META_APP_SECRET?.trim();
    assertRequiredVars([
      ['META_APP_ID', clientId],
      ['META_APP_SECRET', clientSecret],
    ]);
    return { clientId: clientId as string, clientSecret: clientSecret as string };
  }

  if (platform === 'youtube') {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    assertRequiredVars([
      ['GOOGLE_CLIENT_ID', clientId],
      ['GOOGLE_CLIENT_SECRET', clientSecret],
    ]);
    return { clientId: clientId as string, clientSecret: clientSecret as string };
  }

  const clientId = process.env.TIKTOK_CLIENT_KEY?.trim();
  const clientSecret = process.env.TIKTOK_CLIENT_SECRET?.trim();
  assertRequiredVars([
    ['TIKTOK_CLIENT_KEY', clientId],
    ['TIKTOK_CLIENT_SECRET', clientSecret],
  ]);
  return { clientId: clientId as string, clientSecret: clientSecret as string };
}

export function getAppUrl(): string {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();

  assertRequiredVars([['NEXT_PUBLIC_APP_URL', appUrl]]);

  return (appUrl as string).replace(/\/+$/, '');
}

export function getTokenEncryptionKey(): string {
  const key = process.env.TOKEN_ENCRYPTION_KEY?.trim();

  assertRequiredVars([['TOKEN_ENCRYPTION_KEY', key]]);

  return key as string;
}
