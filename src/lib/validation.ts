import type { UavTelemetry } from './types';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB strict limit
export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export interface ImageValidationResult {
  valid: boolean;
  error?: string;
  mimeType?: string;
  byteLength?: number;
}

/**
 * Verifies magic bytes of a base64-encoded image buffer against declared MIME type.
 */
export function validateUploadedImagePayload(
  base64Data: string,
  declaredMimeType: string,
  filename?: string
): ImageValidationResult {
  if (!base64Data || typeof base64Data !== 'string') {
    return { valid: false, error: 'Image data payload is required.' };
  }

  const normalizedMime = declaredMimeType.toLowerCase().trim();
  if (!ALLOWED_IMAGE_MIME_TYPES.has(normalizedMime)) {
    return {
      valid: false,
      error: 'Unsupported image type. Allowed formats: JPEG, PNG, WebP.',
    };
  }

  if (filename && /[^\w.\- ()]/.test(filename)) {
    return {
      valid: false,
      error: 'Filename contains disallowed characters.',
    };
  }

  const cleaned = base64Data.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
  if (!/^[A-Za-z0-9+/=]+$/.test(cleaned)) {
    return { valid: false, error: 'Malformed base64 image encoding.' };
  }

  const bytes = Buffer.from(cleaned, 'base64');
  if (bytes.length === 0) {
    return { valid: false, error: 'Uploaded image is empty.' };
  }
  if (bytes.length > MAX_UPLOAD_BYTES) {
    return {
      valid: false,
      error: `Image exceeds the ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB safety limit.`,
    };
  }

  // Magic-byte verification
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng =
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47;
  const isWebp =
    bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
    bytes.subarray(8, 12).toString('ascii') === 'WEBP';

  const matchesDeclared =
    (normalizedMime === 'image/jpeg' && isJpeg) ||
    (normalizedMime === 'image/png' && isPng) ||
    (normalizedMime === 'image/webp' && isWebp);

  if (!matchesDeclared) {
    return {
      valid: false,
      error: 'File signature does not match the declared image MIME type.',
    };
  }

  return {
    valid: true,
    mimeType: normalizedMime,
    byteLength: bytes.length,
  };
}

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

export function sanitizeTelemetry(
  input: Partial<UavTelemetry> | undefined,
  defaults: UavTelemetry
): UavTelemetry {
  if (!input || typeof input !== 'object') {
    return { ...defaults };
  }
  return {
    lat: clampFinite(input.lat, -90, 90, defaults.lat),
    lon: clampFinite(input.lon, -180, 180, defaults.lon),
    altMeters: clampFinite(input.altMeters, 20, 5000, defaults.altMeters),
    groundElevationMeters: clampFinite(
      input.groundElevationMeters,
      -50,
      4500,
      defaults.groundElevationMeters
    ),
    yawDeg: ((clampFinite(input.yawDeg, -360, 720, defaults.yawDeg) % 360) + 360) % 360,
    pitchDeg: clampFinite(input.pitchDeg, -90, -10, defaults.pitchDeg),
    rollDeg: clampFinite(input.rollDeg, -45, 45, defaults.rollDeg),
  };
}

export function sanitizeTextLabel(raw: unknown, maxLen = 140): string {
  if (typeof raw !== 'string') {
    return '';
  }
  return raw.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, maxLen);
}
