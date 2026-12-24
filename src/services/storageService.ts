import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import type { IssueCategoryId } from '../types';
import { extractFirestoreFileId, FIRESTORE_FILE_PREFIX } from '../utilities/url';
import { auth, db, storage } from './firebase';

export const MAX_UPLOAD_BYTES = 300 * 1024 * 1024; // 300 MB
export const MAX_FALLBACK_PDF_BYTES = 650 * 1024; // 650 KB (under Firestore 1 MiB doc limit)
export const MAX_REPORT_PHOTOS = 5;

export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const ALLOWED_DOCUMENT_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

type FileScope =
  | 'official_attachment'
  | 'report_photo'
  | 'resolution_proof'
  | 'chat_attachment';

// Cache Storage availability per session so repeated uploads don't stall on a 404 bucket
let storageBucketUnavailable = false;
const resolvedObjectUrlCache = new Map<string, string>();
const inFlightResolveMap = new Map<string, Promise<string | null>>();

export function inferMimeType(file: File): string {
  const raw = (file.type || '').toLowerCase().trim();
  if (raw === 'image/jpg') return 'image/jpeg';
  if (
    raw === 'image/jpeg' ||
    raw === 'image/png' ||
    raw === 'image/webp' ||
    raw === 'application/pdf'
  ) {
    return raw;
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  return raw;
}

export function sanitizeFileName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9.\-_]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 80);
  return cleaned || 'attachment';
}

export function validateImageFile(file: File): 'type' | 'size' | null {
  const mime = inferMimeType(file);
  if (!ALLOWED_IMAGE_TYPES.includes(mime as (typeof ALLOWED_IMAGE_TYPES)[number])) {
    return 'type';
  }
  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    return 'size';
  }
  return null;
}

export function validateSupportingDocument(file: File): 'type' | 'size' | null {
  const mime = inferMimeType(file);
  if (!ALLOWED_DOCUMENT_TYPES.includes(mime as (typeof ALLOWED_DOCUMENT_TYPES)[number])) {
    return 'type';
  }
  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    return 'size';
  }
  return null;
}

export interface UploadedFileResult {
  url: string;
  name: string;
  path: string;
}

function randomToken(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read file.'));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64: string, contentType: string): Blob {
  const commaIdx = base64.indexOf(',');
  const cleaned = (commaIdx >= 0 ? base64.slice(commaIdx + 1) : base64).replace(/\s+/g, '');
  const binary = atob(cleaned);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: contentType });
}

function loadHtmlImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      reject(new Error('Unable to decode image.'));
    };
    img.src = objUrl;
  });
}

/**
 * Compresses image files cleanly in the browser to stay compact inside Firestore fallback docs.
 */
async function compressImageForFallback(
  file: File
): Promise<{ blob: Blob; contentType: string }> {
  const mime = inferMimeType(file);
  if (!mime.startsWith('image/')) {
    return { blob: file, contentType: mime || 'application/pdf' };
  }

  const img = await loadHtmlImage(file);
  const presets = [
    { maxSide: 1280, quality: 0.78 },
    { maxSide: 960, quality: 0.68 },
    { maxSide: 720, quality: 0.58 },
    { maxSide: 560, quality: 0.52 },
  ];

  for (const { maxSide, quality } of presets) {
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height, 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    ctx.drawImage(img, 0, 0, width, height);

    const webpBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/webp', quality)
    );
    const candidate =
      webpBlob && webpBlob.type === 'image/webp'
        ? webpBlob
        : await new Promise<Blob | null>((resolve) =>
            canvas.toBlob((b) => resolve(b), 'image/jpeg', quality)
          );

    if (candidate && candidate.size > 0 && candidate.size <= MAX_FALLBACK_PDF_BYTES) {
      return { blob: candidate, contentType: candidate.type || 'image/webp' };
    }
  }

  throw new Error('FILE_TOO_LARGE_FOR_FALLBACK');
}

function tryUploadToFirebaseStorage(
  path: string,
  file: File,
  contentType: string,
  onProgress?: (percent: number) => void
): Promise<UploadedFileResult> {
  return new Promise((resolve, reject) => {
    const storageRef = ref(storage, path);
    const task = uploadBytesResumable(storageRef, file, {
      contentType,
      cacheControl: 'private, max-age=3600',
    });

    let settled = false;
    let lastBytes = 0;
    let timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        task.cancel();
      } catch {
        // ignore cancel error
      }
      reject(new Error('STORAGE_TIMEOUT'));
    }, 5500);

    const resetStallTimer = () => {
      window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          task.cancel();
        } catch {
          // ignore cancel error
        }
        reject(new Error('STORAGE_TIMEOUT'));
      }, 15000);
    };

    task.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.bytesTransferred > lastBytes) {
          lastBytes = snapshot.bytesTransferred;
          resetStallTimer();
        }
        if (onProgress && snapshot.totalBytes > 0) {
          onProgress(Math.min(95, Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100)));
        }
      },
      (error) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        reject(error);
      },
      async () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          onProgress?.(100);
          resolve({ url, name: file.name, path });
        } catch (err) {
          reject(err);
        }
      }
    );
  });
}

async function uploadToFirestoreFallback(options: {
  file: File;
  scope: FileScope;
  departmentId?: IssueCategoryId | 'unassigned';
  reportId?: string;
  reportOwnerId?: string;
  onProgress?: (percent: number) => void;
}): Promise<UploadedFileResult> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Please sign in before uploading files.');
  }

  options.onProgress?.(20);
  const mime = inferMimeType(options.file);
  let blob: Blob;
  let finalType: string;

  if (mime.startsWith('image/')) {
    const compressed = await compressImageForFallback(options.file);
    blob = compressed.blob;
    finalType = compressed.contentType;
  } else if (mime === 'application/pdf') {
    if (options.file.size > MAX_FALLBACK_PDF_BYTES) {
      throw new Error(
        'PDF exceeds 650 KB. Please compress the PDF or upload a photo (JPG/PNG/WebP).'
      );
    }
    blob = options.file;
    finalType = 'application/pdf';
  } else {
    throw new Error('Unsupported file type. Use JPG, PNG, WebP, or PDF.');
  }

  options.onProgress?.(55);
  const dataBase64 = await blobToBase64(blob);
  if (dataBase64.length > 920000 || blob.size > 690000) {
    throw new Error('File is too large after compression. Try a smaller file.');
  }

  const fileId = `att-${Date.now()}-${randomToken()}`;
  const safeName = sanitizeFileName(options.file.name).slice(0, 200);
  const payload: Record<string, unknown> = {
    ownerId: uid,
    fileName: options.file.name.slice(0, 200) || safeName,
    contentType: finalType,
    dataBase64,
    size: blob.size,
    scope: options.scope,
    ...(options.departmentId ? { departmentId: options.departmentId } : {}),
    ...(options.reportId ? { reportId: options.reportId } : {}),
    ...(options.reportOwnerId ? { reportOwnerId: options.reportOwnerId } : {}),
    createdAt: serverTimestamp(),
  };

  await setDoc(doc(db, 'file_attachments', fileId), payload);

  // Cache immediately so sender sees instant preview with zero extra read
  const objectUrl = URL.createObjectURL(blob);
  const uri = `${FIRESTORE_FILE_PREFIX}${fileId}`;
  resolvedObjectUrlCache.set(uri, objectUrl);

  options.onProgress?.(100);
  return {
    url: uri,
    name: options.file.name || safeName,
    path: `file_attachments/${fileId}`,
  };
}

async function uploadWithFallback(options: {
  storagePath: string;
  file: File;
  scope: FileScope;
  departmentId?: IssueCategoryId | 'unassigned';
  reportId?: string;
  reportOwnerId?: string;
  onProgress?: (percent: number) => void;
}): Promise<UploadedFileResult> {
  const mime = inferMimeType(options.file);

  if (!storageBucketUnavailable) {
    try {
      return await tryUploadToFirebaseStorage(
        options.storagePath,
        options.file,
        mime,
        options.onProgress
      );
    } catch {
      // Mark Storage unavailable for this session so future uploads fall back instantaneously
      storageBucketUnavailable = true;
    }
  }

  return uploadToFirestoreFallback({
    file: options.file,
    scope: options.scope,
    departmentId: options.departmentId,
    reportId: options.reportId,
    reportOwnerId: options.reportOwnerId,
    onProgress: options.onProgress,
  });
}

export interface ResolvedFileResult {
  url: string | null;
  error: string | null;
}

export function resolveStoredFileUrlWithStatus(
  uri: string | undefined | null
): Promise<ResolvedFileResult> {
  if (!uri) return Promise.resolve({ url: null, error: 'missing' });
  const trimmed = uri.trim();
  if (!trimmed) return Promise.resolve({ url: null, error: 'missing' });
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return Promise.resolve({ url: trimmed, error: null });
  }
  const fileId = extractFirestoreFileId(trimmed);
  if (!fileId) return Promise.resolve({ url: null, error: 'invalid' });

  const cached = resolvedObjectUrlCache.get(trimmed);
  if (cached) return Promise.resolve({ url: cached, error: null });

  return getDoc(doc(db, 'file_attachments', fileId))
    .then((snap) => {
      if (!snap.exists()) return { url: null, error: 'not-found' };
      const data = snap.data() as { dataBase64?: string; contentType?: string };
      if (!data.dataBase64 || !data.contentType) {
        return { url: null, error: 'corrupted' };
      }
      const blob = base64ToBlob(data.dataBase64, data.contentType);
      const url = URL.createObjectURL(blob);
      resolvedObjectUrlCache.set(trimmed, url);
      return { url, error: null };
    })
    .catch((err: unknown) => {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      return { url: null, error: code || 'load-failed' };
    });
}

export function resolveStoredFileUrl(uri: string | undefined | null): Promise<string | null> {
  if (!uri) return Promise.resolve(null);
  const trimmed = uri.trim();
  if (!trimmed) return Promise.resolve(null);
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return Promise.resolve(trimmed);
  }
  const cached = resolvedObjectUrlCache.get(trimmed);
  if (cached) return Promise.resolve(cached);

  const existing = inFlightResolveMap.get(trimmed);
  if (existing) return existing;

  const promise = resolveStoredFileUrlWithStatus(trimmed)
    .then((res) => res.url)
    .finally(() => {
      inFlightResolveMap.delete(trimmed);
    });

  inFlightResolveMap.set(trimmed, promise);
  return promise;
}

export function uploadOfficialDocument(
  uid: string,
  file: File,
  onProgress?: (percent: number) => void
): Promise<UploadedFileResult> {
  const safeName = `${Date.now()}-${randomToken()}-${sanitizeFileName(file.name)}`;
  return uploadWithFallback({
    storagePath: `official_attachments/${uid}/${safeName}`,
    file,
    scope: 'official_attachment',
    onProgress,
  });
}

export function uploadReportPhoto(
  uid: string,
  reportId: string,
  file: File,
  onProgress?: (percent: number) => void,
  departmentId?: IssueCategoryId | 'unassigned'
): Promise<UploadedFileResult> {
  const safeName = `${Date.now()}-${randomToken()}-${sanitizeFileName(file.name)}`;
  return uploadWithFallback({
    storagePath: `reports/${uid}/${reportId}/${safeName}`,
    file,
    scope: 'report_photo',
    departmentId,
    reportId,
    onProgress,
  });
}

export function uploadResolutionProof(
  departmentId: string,
  entityId: string,
  file: File,
  onProgress?: (percent: number) => void,
  reportOwnerId?: string
): Promise<UploadedFileResult> {
  const safeName = `${Date.now()}-${randomToken()}-${sanitizeFileName(file.name)}`;
  return uploadWithFallback({
    storagePath: `resolution_proofs/${departmentId}/${entityId}/${safeName}`,
    file,
    scope: 'resolution_proof',
    departmentId: departmentId as IssueCategoryId,
    reportOwnerId,
    onProgress,
  });
}

export function uploadChatAttachment(
  reportId: string,
  file: File,
  onProgress?: (percent: number) => void,
  options?: { departmentId?: IssueCategoryId | 'unassigned'; reportOwnerId?: string }
): Promise<UploadedFileResult> {
  const safeName = `${Date.now()}-${randomToken()}-${sanitizeFileName(file.name)}`;
  return uploadWithFallback({
    storagePath: `chat_attachments/${reportId}/${safeName}`,
    file,
    scope: 'chat_attachment',
    departmentId: options?.departmentId,
    reportId,
    reportOwnerId: options?.reportOwnerId,
    onProgress,
  });
}
