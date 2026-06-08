import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const ACCOUNT_ID = process.env.R2_ACCOUNT_ID ?? '';
const ACCESS_KEY_ID = process.env.R2_ACCESS_KEY_ID ?? '';
const SECRET_ACCESS_KEY = process.env.R2_SECRET_ACCESS_KEY ?? '';
const BUCKET = process.env.R2_BUCKET_NAME ?? '';
const ENDPOINT = process.env.R2_ENDPOINT || (ACCOUNT_ID ? `https://${ACCOUNT_ID}.r2.cloudflarestorage.com` : '');
const PUBLIC_URL = process.env.R2_PUBLIC_URL ?? '';
const PREFIX = process.env.R2_PREFIX ?? 'synchro-pulse';

/**
 * R2 is only usable when every credential needed to sign a request is present.
 * When any is missing we fall back to simulation mode instead of crashing the
 * route at runtime (an unconfigured S3Client throws "Credential is missing").
 */
export function isR2Configured(): boolean {
  return Boolean(ACCESS_KEY_ID && SECRET_ACCESS_KEY && BUCKET && ENDPOINT);
}

let warnedMock = false;
function warnMockOnce(): void {
  if (warnedMock) return;
  warnedMock = true;
  console.warn('R2 non configuré - stockage local activé (./.local-uploads via /api/mock-r2)');
}

/**
 * Same-origin stand-in URL served by /api/mock-r2 when R2 is not configured.
 * The key (which contains slashes) is preserved as path segments so the PUT that
 * stores the bytes and the later GET that serves them resolve to the same file.
 */
function mockUrl(key: string): string {
  const path = key.split('/').map(encodeURIComponent).join('/');
  return `/api/mock-r2/${path}`;
}

let cached: S3Client | null = null;

function client() {
  if (cached) return cached;
  cached = new S3Client({
    region: 'auto',
    endpoint: ENDPOINT,
    credentials: { accessKeyId: ACCESS_KEY_ID, secretAccessKey: SECRET_ACCESS_KEY },
  });
  return cached;
}

/**
 * Build a deterministic key tree:
 *   synchro-pulse/center/<center>/imaging/<study>/<filename>
 * All imaging files live under the center prefix so future R2 lifecycle rules
 * or per-center buckets can be applied cleanly.
 */
export function r2ImagingKey(centerId: string, studyId: string, fileName: string): string {
  const safeName = fileName.replace(/[^\w.\-]/g, '_').slice(0, 200);
  return [PREFIX, 'center', centerId, 'imaging', studyId, `${Date.now()}-${safeName}`].join('/');
}

export const ALLOWED_IMAGING_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/tiff',
  'image/x-tiff',
  'application/dicom',
  'application/octet-stream', // DICOM uploads commonly arrive as octet-stream
  'application/pdf',
]);

export const MAX_IMAGING_BYTES = 100 * 1024 * 1024; // 100 MB cap per file

export async function presignUpload(key: string, contentType: string, contentLength?: number, expiresIn = 600) {
  if (!isR2Configured()) {
    warnMockOnce();
    return mockUrl(key);
  }
  const cmd = new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    ContentType: contentType,
    ContentLength: contentLength,
  });
  return getSignedUrl(client(), cmd, { expiresIn });
}

export async function presignDownload(key: string, expiresIn = 600) {
  if (!isR2Configured()) {
    warnMockOnce();
    return mockUrl(key);
  }
  const cmd = new GetObjectCommand({ Bucket: BUCKET, Key: key });
  return getSignedUrl(client(), cmd, { expiresIn });
}

export function publicUrl(key: string): string {
  if (!isR2Configured()) {
    warnMockOnce();
    return mockUrl(key);
  }
  if (!PUBLIC_URL) return '';
  return `${PUBLIC_URL.replace(/\/$/, '')}/${key}`;
}

export const R2_BUCKET = BUCKET;
export const R2_PREFIX = PREFIX;
