import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Public } from '../common/auth/public.decorator';
import type { AppConfig } from '../common/config/env.config';
import {
  getMimeTypeForFilename,
  resolveUploadDirectory,
  SAFE_UPLOAD_FILENAME_REGEX,
} from './product-image.util';

@ApiTags('Uploads')
@Public()
@Controller('uploads')
export class UploadsController {
  private readonly uploadDir: string;

  constructor(private readonly configService: ConfigService<AppConfig, true>) {
    this.uploadDir = resolveUploadDirectory(
      this.configService.get('uploadDir', { infer: true }),
    );
  }

  @Get(':filename')
  @ApiOperation({ summary: 'Serve uploaded product image from external upload directory' })
  async getFile(
    @Param('filename') filename: string,
    @Res() res: Response,
  ): Promise<void> {
    if (!SAFE_UPLOAD_FILENAME_REGEX.test(filename)) {
      throw new BadRequestException({
        code: 'INVALID_FILENAME',
        message: 'Invalid file name.',
        details: null,
      });
    }

    const filePath = join(this.uploadDir, filename);
    try {
      await access(filePath);
    } catch {
      throw new NotFoundException({
        code: 'FILE_NOT_FOUND',
        message: 'Uploaded file not found.',
        details: null,
      });
    }

    const buffer = await readFile(filePath);
    res.setHeader('Content-Type', getMimeTypeForFilename(filename));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(buffer);
  }
}
