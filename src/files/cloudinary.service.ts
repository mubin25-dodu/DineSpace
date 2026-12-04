import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary, type UploadApiResponse } from 'cloudinary';

export interface CloudinaryUploadResult {
  publicId: string;
  secureUrl: string;
  resourceType: string;
  format: string;
  bytes: number;
  width: number | null;
  height: number | null;
}

export interface CloudinaryDestroyResult {
  ok: boolean;
  result?: string;
}

interface CloudinaryRuntimeConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

@Injectable()
export class CloudinaryService {
  private readonly logger = new Logger(CloudinaryService.name);
  private configured = false;

  constructor(private readonly configService: ConfigService) {}

  private resolveConfig(): CloudinaryRuntimeConfig {
    const cloudName = this.configService
      .get<string>('CLOUDINARY_CLOUD_NAME')
      ?.trim();
    const apiKey = this.configService.get<string>('CLOUDINARY_API_KEY')?.trim();
    const apiSecret = this.configService
      .get<string>('CLOUDINARY_API_SECRET')
      ?.trim();

    const missing: string[] = [];
    if (!cloudName) missing.push('CLOUDINARY_CLOUD_NAME');
    if (!apiKey) missing.push('CLOUDINARY_API_KEY');
    if (!apiSecret) missing.push('CLOUDINARY_API_SECRET');

    if (missing.length > 0) {
      this.logger.error(
        `Cloudinary configuration missing required environment variable(s): ${missing.join(', ')}`,
      );
      throw new InternalServerErrorException(
        'Cloud media storage is not configured.',
      );
    }

    return {
      cloudName: cloudName!,
      apiKey: apiKey!,
      apiSecret: apiSecret!,
    };
  }

  private ensureConfigured(): void {
    const cfg = this.resolveConfig();
    if (!this.configured) {
      cloudinary.config({
        cloud_name: cfg.cloudName,
        api_key: cfg.apiKey,
        api_secret: cfg.apiSecret,
        secure: true,
      });
      this.configured = true;
    }
  }

  async uploadCanonicalWebpImage(params: {
    buffer: Buffer;
    folder: string;
    publicId: string;
  }): Promise<CloudinaryUploadResult> {
    this.ensureConfigured();

    let uploadResponse: UploadApiResponse;
    try {
      uploadResponse = await new Promise<UploadApiResponse>(
        (resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            {
              folder: params.folder,
              public_id: params.publicId,
              resource_type: 'image',
              format: 'webp',
              transformation: [{ fetch_format: 'webp', quality: 'auto' }],
              overwrite: false,
              unique_filename: false,
            },
            (error, result) => {
              if (error || !result) {
                reject(error ?? new Error('Empty Cloudinary upload response'));
                return;
              }
              resolve(result);
            },
          );

          stream.end(params.buffer);
        },
      );
    } catch {
      this.logger.error(
        `Cloudinary upload failed for folder="${params.folder}" publicId="${params.publicId}"`,
      );
      throw new InternalServerErrorException(
        'Failed to upload image. Please try again later.',
      );
    }

    const returnedFormat = (uploadResponse.format ?? '').toLowerCase();
    const secureUrl = uploadResponse.secure_url ?? '';
    const returnedPublicId = uploadResponse.public_id ?? '';
    const resourceType = uploadResponse.resource_type ?? 'image';

    if (
      returnedFormat !== 'webp' ||
      !secureUrl.startsWith('https://') ||
      !returnedPublicId
    ) {
      this.logger.error(
        `Cloudinary asset verification failed (format="${returnedFormat}", publicId="${returnedPublicId}")`,
      );
      if (returnedPublicId) {
        await this.destroyAsset(returnedPublicId, resourceType);
      }
      throw new InternalServerErrorException(
        'Uploaded image could not be verified as WebP.',
      );
    }

    return {
      publicId: returnedPublicId,
      secureUrl,
      resourceType,
      format: returnedFormat,
      bytes:
        typeof uploadResponse.bytes === 'number'
          ? uploadResponse.bytes
          : params.buffer.length,
      width:
        typeof uploadResponse.width === 'number' ? uploadResponse.width : null,
      height:
        typeof uploadResponse.height === 'number'
          ? uploadResponse.height
          : null,
    };
  }

  async destroyAsset(
    publicId: string,
    resourceType = 'image',
  ): Promise<CloudinaryDestroyResult> {
    if (!publicId) {
      return { ok: true, result: 'skipped' };
    }

    try {
      this.ensureConfigured();
      const response = (await cloudinary.uploader.destroy(publicId, {
        resource_type: resourceType,
        invalidate: true,
      })) as { result?: string };

      const status = response?.result;
      if (status === 'ok' || status === 'not found') {
        return { ok: true, result: status };
      }

      this.logger.warn(
        `Cloudinary destroy returned unexpected status="${String(status)}" for publicId="${publicId}"`,
      );
      return { ok: false, result: status };
    } catch {
      this.logger.warn(
        `Cloudinary destroy failed for publicId="${publicId}" resourceType="${resourceType}"`,
      );
      return { ok: false };
    }
  }
}
