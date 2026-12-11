import 'server-only';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { getTokenEncryptionKey } from '@/lib/env';

const ALGORITHM = 'aes-256-gcm' as const;
const FORMAT_VERSION = 'v1' as const;
const KEY_BYTE_LENGTH = 32;
const IV_BYTE_LENGTH = 12;
const AUTH_TAG_BYTE_LENGTH = 16;

const HEX_KEY_REGEX = /^[0-9a-fA-F]{64}$/;
const BASE64_REGEX = /^[A-Za-z0-9+/]+={0,2}$/;

function resolveEncryptionKey(keyOverride?: string): Buffer {
  const rawKey = (
    keyOverride !== undefined ? keyOverride : getTokenEncryptionKey()
  ).trim();

  if (!rawKey) {
    throw new Error(
      'TOKEN_ENCRYPTION_KEY must be a non-empty 64-character hex string or a base64-encoded 32-byte key.'
    );
  }

  if (HEX_KEY_REGEX.test(rawKey)) {
    const hexBuf = Buffer.from(rawKey, 'hex');
    if (hexBuf.length === KEY_BYTE_LENGTH) {
      return hexBuf;
    }
  }

  if (BASE64_REGEX.test(rawKey)) {
    const b64Buf = Buffer.from(rawKey, 'base64');
    if (b64Buf.length === KEY_BYTE_LENGTH) {
      return b64Buf;
    }
  }

  throw new Error(
    'Invalid TOKEN_ENCRYPTION_KEY: expected a 64-character hex string or a base64 string decoding to 32 bytes.'
  );
}

function decodeBase64Segment(
  segment: string,
  label: string,
  allowEmpty = false
): Buffer {
  if (segment.length === 0) {
    if (allowEmpty) {
      return Buffer.alloc(0);
    }
    throw new Error(`Invalid encrypted token: missing ${label}.`);
  }

  if (!BASE64_REGEX.test(segment)) {
    throw new Error(`Invalid encrypted token: malformed base64 ${label}.`);
  }

  return Buffer.from(segment, 'base64');
}

export function encryptToken(plaintext: string, keyOverride?: string): string {
  if (typeof plaintext !== 'string') {
    throw new Error('Token plaintext must be a string.');
  }

  const key = resolveEncryptionKey(keyOverride);
  const iv = randomBytes(IV_BYTE_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_BYTE_LENGTH,
  });

  const ciphertext = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return `${FORMAT_VERSION}:${iv.toString('base64')}:${authTag.toString('base64')}:${ciphertext.toString('base64')}`;
}

export function decryptToken(encoded: string, keyOverride?: string): string {
  if (typeof encoded !== 'string' || encoded.length === 0) {
    throw new Error('Invalid encrypted token: expected a non-empty string.');
  }

  const parts = encoded.split(':');
  if (parts.length !== 4 || parts[0] !== FORMAT_VERSION) {
    throw new Error(
      'Invalid encrypted token format: expected v1:<iv>:<tag>:<ciphertext>.'
    );
  }

  const [, ivB64, tagB64, ciphertextB64] = parts;

  const iv = decodeBase64Segment(ivB64, 'IV');
  if (iv.length !== IV_BYTE_LENGTH) {
    throw new Error(
      `Invalid encrypted token: IV must be ${IV_BYTE_LENGTH} bytes.`
    );
  }

  const authTag = decodeBase64Segment(tagB64, 'auth tag');
  if (authTag.length !== AUTH_TAG_BYTE_LENGTH) {
    throw new Error(
      `Invalid encrypted token: auth tag must be ${AUTH_TAG_BYTE_LENGTH} bytes.`
    );
  }

  const ciphertext = decodeBase64Segment(ciphertextB64, 'ciphertext', true);
  const key = resolveEncryptionKey(keyOverride);

  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv, {
      authTagLength: AUTH_TAG_BYTE_LENGTH,
    });
    decipher.setAuthTag(authTag);

    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);

    return plaintext.toString('utf8');
  } catch {
    throw new Error(
      'Failed to decrypt token: ciphertext is malformed, tampered, or encrypted with a different key.'
    );
  }
}
