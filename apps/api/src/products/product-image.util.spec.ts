import { BadRequestException } from '@nestjs/common';
import {
  detectImageFormat,
  MAX_PRODUCT_IMAGE_BYTES,
  SAFE_UPLOAD_FILENAME_REGEX,
  validateProductImage,
} from './product-image.util';

const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52,
]);

const VALID_JPEG_BUFFER = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);

describe('product-image.util', () => {
  it('detects PNG and JPEG magic bytes', () => {
    expect(detectImageFormat(VALID_PNG_BUFFER)).toEqual({
      ext: 'png',
      mimeType: 'image/png',
    });
    expect(detectImageFormat(VALID_JPEG_BUFFER)).toEqual({
      ext: 'jpg',
      mimeType: 'image/jpeg',
    });
  });

  it('accepts valid image uploads under 2 MB', () => {
    const result = validateProductImage({
      originalname: 'photo.png',
      mimetype: 'image/png',
      size: VALID_PNG_BUFFER.length,
      buffer: VALID_PNG_BUFFER,
    });
    expect(result).toEqual({ ext: 'png', mimeType: 'image/png' });
  });

  it('rejects files larger than 2 MB', () => {
    expect(() =>
      validateProductImage({
        originalname: 'huge.png',
        mimetype: 'image/png',
        size: MAX_PRODUCT_IMAGE_BYTES + 1,
        buffer: VALID_PNG_BUFFER,
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects spoofed non-image payloads even with image/png MIME type', () => {
    expect(() =>
      validateProductImage({
        originalname: 'script.png',
        mimetype: 'image/png',
        size: 32,
        buffer: Buffer.from('<script>alert(1)</script>'),
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects non-image MIME types', () => {
    expect(() =>
      validateProductImage({
        originalname: 'doc.pdf',
        mimetype: 'application/pdf',
        size: VALID_PNG_BUFFER.length,
        buffer: VALID_PNG_BUFFER,
      }),
    ).toThrow(BadRequestException);
  });

  it('blocks path traversal filenames in SAFE_UPLOAD_FILENAME_REGEX', () => {
    expect(SAFE_UPLOAD_FILENAME_REGEX.test('abc-123_def.png')).toBe(true);
    expect(SAFE_UPLOAD_FILENAME_REGEX.test('../etc/passwd.png')).toBe(false);
    expect(SAFE_UPLOAD_FILENAME_REGEX.test('sub/image.jpg')).toBe(false);
    expect(SAFE_UPLOAD_FILENAME_REGEX.test('payload.svg')).toBe(false);
  });
});
