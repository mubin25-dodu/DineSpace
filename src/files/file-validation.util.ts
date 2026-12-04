import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { RestaurantFileType } from './Enum/files.Enum';

export const MAX_IMAGE_FILE_SIZE_BYTES = 3 * 1024 * 1024; // 3 MB
export const MAX_IMAGE_FILES_PER_REQUEST = 5;

export type AllowedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

const ALLOWED_IMAGE_MIMES = new Set<string>([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ValidatedImageFile {
  detectedMime: AllowedImageMime;
  safeOriginalName: string;
  size: number;
  buffer: Buffer;
}

export function detectImageMimeFromBuffer(
  buffer: Buffer,
): AllowedImageMime | null {
  if (!buffer || buffer.length < 3) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

export function sanitizeOriginalFilename(originalName?: string): string {
  const baseName = (originalName ?? 'image')
    .replace(/^.*[/\\]/, '')
    .replace(/[\x00-\x1f\x7f<>:"/\\|?*]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim();

  if (!baseName) {
    return 'image';
  }

  return baseName.slice(0, 180);
}

export function validateUploadedImageFile(
  file: Express.Multer.File,
): ValidatedImageFile {
  if (!file || !file.buffer || file.buffer.length === 0) {
    throw new BadRequestException('Uploaded image file is empty.');
  }

  const byteSize = file.buffer.length;
  if (
    byteSize > MAX_IMAGE_FILE_SIZE_BYTES ||
    (typeof file.size === 'number' && file.size > MAX_IMAGE_FILE_SIZE_BYTES)
  ) {
    throw new BadRequestException('Each image must be 3 MB or smaller.');
  }

  const declaredMime = (file.mimetype ?? '').toLowerCase().trim();
  if (!ALLOWED_IMAGE_MIMES.has(declaredMime)) {
    throw new BadRequestException(
      'Only JPEG, PNG, and WebP images are allowed.',
    );
  }

  const detectedMime = detectImageMimeFromBuffer(file.buffer);
  if (!detectedMime) {
    throw new BadRequestException(
      'Uploaded file content is not a valid JPEG, PNG, or WebP image.',
    );
  }

  if (detectedMime !== declaredMime) {
    throw new BadRequestException(
      'Uploaded file type does not match its content signature.',
    );
  }

  return {
    detectedMime,
    safeOriginalName: sanitizeOriginalFilename(file.originalname),
    size: byteSize,
    buffer: file.buffer,
  };
}

export function assertValidEntityUuid(id: string, fieldName: string): string {
  const trimmed = (id ?? '').trim();
  if (!UUID_PATTERN.test(trimmed)) {
    throw new BadRequestException(`Invalid ${fieldName} identifier.`);
  }
  return trimmed;
}

export function buildCloudinaryAssetFolder(params: {
  restaurantId?: string;
  restaurantFileType?: RestaurantFileType;
  menuId?: string;
  userId: string;
}): string {
  if (params.menuId) {
    const safeMenuId = assertValidEntityUuid(params.menuId, 'menuId');
    return `dinespace/menu-items/${safeMenuId}`;
  }

  if (params.restaurantId) {
    const safeRestaurantId = assertValidEntityUuid(
      params.restaurantId,
      'resturantId',
    );
    if (
      params.restaurantFileType &&
      Object.values(RestaurantFileType).includes(params.restaurantFileType)
    ) {
      return `dinespace/restaurants/${safeRestaurantId}/${params.restaurantFileType}`;
    }
    return `dinespace/restaurants/${safeRestaurantId}`;
  }

  const safeUserId = assertValidEntityUuid(params.userId, 'userId');
  return `dinespace/users/${safeUserId}`;
}

export function generateServerAssetPublicId(prefix: string): string {
  const safePrefix = prefix.replace(/[^a-z0-9_-]/gi, '').slice(0, 24) || 'img';
  return `${safePrefix}-${Date.now()}-${randomUUID().slice(0, 12)}`;
}
