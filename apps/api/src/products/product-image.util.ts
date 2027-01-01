import { BadRequestException } from '@nestjs/common';
import { resolve } from 'node:path';

export const MAX_PRODUCT_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

export interface UploadedImageFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface DetectedImageFormat {
  ext: 'png' | 'jpg' | 'webp' | 'gif';
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
}

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

export function detectImageFormat(buffer: Buffer): DetectedImageFormat | null {
  if (buffer.length < 12) {
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: 'png', mimeType: 'image/png' };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mimeType: 'image/jpeg' };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mimeType: 'image/webp' };
  }

  // GIF: GIF87a or GIF89a
  const header6 = buffer.subarray(0, 6).toString('ascii');
  if (header6 === 'GIF87a' || header6 === 'GIF89a') {
    return { ext: 'gif', mimeType: 'image/gif' };
  }

  return null;
}

export function validateProductImage(
  file: UploadedImageFile | undefined,
): DetectedImageFormat {
  if (!file || !file.buffer || file.buffer.length === 0) {
    throw new BadRequestException({
      code: 'IMAGE_REQUIRED',
      message: 'An image file is required.',
      details: null,
    });
  }

  if (
    file.size > MAX_PRODUCT_IMAGE_BYTES ||
    file.buffer.length > MAX_PRODUCT_IMAGE_BYTES
  ) {
    throw new BadRequestException({
      code: 'IMAGE_TOO_LARGE',
      message: 'Image file must be 2 MB or smaller.',
      details: { maxBytes: MAX_PRODUCT_IMAGE_BYTES },
    });
  }

  if (!ALLOWED_MIME_TYPES.has(file.mimetype.toLowerCase())) {
    throw new BadRequestException({
      code: 'INVALID_IMAGE_TYPE',
      message: 'Only PNG, JPEG, WebP, and GIF images are allowed.',
      details: { mimetype: file.mimetype },
    });
  }

  const detected = detectImageFormat(file.buffer);
  if (!detected) {
    throw new BadRequestException({
      code: 'INVALID_IMAGE_CONTENT',
      message: 'Uploaded file is not a valid image.',
      details: null,
    });
  }

  return detected;
}

export function resolveUploadDirectory(configuredDir: string): string {
  return resolve(process.cwd(), configuredDir);
}

export const SAFE_UPLOAD_FILENAME_REGEX =
  /^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|gif)$/i;

export function getMimeTypeForFilename(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  return 'application/octet-stream';
}
