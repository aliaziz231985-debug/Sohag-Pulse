/**
 * Validates that a dynamic URL uses a safe web scheme (`http:` or `https:`)
 * before rendering it in an anchor href or image src.
 */
export function isSafeHttpUrl(value: string | undefined | null): value is string {
  if (!value || typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const FIRESTORE_FILE_PREFIX = 'firestore-file://';

export function isFirestoreFileUri(value: string | undefined | null): value is string {
  if (!value || typeof value !== 'string') return false;
  return /^firestore-file:\/\/[a-zA-Z0-9_-]+$/.test(value.trim());
}

export function extractFirestoreFileId(uri: string): string | null {
  const trimmed = uri.trim();
  if (!isFirestoreFileUri(trimmed)) return null;
  return trimmed.slice(FIRESTORE_FILE_PREFIX.length);
}

/**
 * Validates either an https:// / http:// URL or an internal firestore-file://<id> URI.
 */
export function isSafeFileUrl(value: string | undefined | null): value is string {
  return isSafeHttpUrl(value) || isFirestoreFileUri(value);
}
