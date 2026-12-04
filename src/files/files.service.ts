import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Not, Repository } from 'typeorm';
import fs from 'node:fs/promises';
import { Files } from './Entity/Files.Entity';
import { Result } from 'src/SharedServices/Result';
import { Resturant } from 'src/resturant/Entity/Resturant.entity';
import { menu } from 'src/menu/Entity/menu.entity';
import { ResturantService } from 'src/resturant/resturant.service';
import { MenuService } from 'src/menu/menu.service';
import { RestaurantFileType } from './Enum/files.Enum';
import {
  CloudinaryService,
  type CloudinaryUploadResult,
} from './cloudinary.service';
import {
  assertValidEntityUuid,
  buildCloudinaryAssetFolder,
  generateServerAssetPublicId,
  MAX_IMAGE_FILES_PER_REQUEST,
  validateUploadedImageFile,
  type ValidatedImageFile,
} from './file-validation.util';

const CLOUDINARY_PROVIDER = 'cloudinary';

@Injectable()
export class FilesService {
  private readonly logger = new Logger(FilesService.name);

  constructor(
    @InjectRepository(Files) private readonly filerepo: Repository<Files>,
    private readonly dataSource: DataSource,
    private readonly resturentService: ResturantService,
    private readonly menuService: MenuService,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  async addfiles(
    files: Express.Multer.File[],
    user: { userId: string },
    restaurantId?: string,
    menuId?: string,
    restaurantFileType?: RestaurantFileType,
  ): Promise<Result<Resturant | menu>> {
    const result = new Result<Resturant | menu>();
    const uploadedAssets: Array<{
      validated: ValidatedImageFile;
      uploaded: CloudinaryUploadResult;
    }> = [];

    try {
      if (!files || files.length === 0) {
        result.Success = false;
        result.Message = 'NO file was Uploaded';
        return result;
      }

      if (files.length > MAX_IMAGE_FILES_PER_REQUEST) {
        result.Success = false;
        result.Message = `You can upload at most ${MAX_IMAGE_FILES_PER_REQUEST} images at a time.`;
        return result;
      }

      if (restaurantId !== undefined) {
        assertValidEntityUuid(restaurantId, 'resturantId');
      }
      if (menuId !== undefined) {
        assertValidEntityUuid(menuId, 'menuId');
      }

      let restaurantResult: Result<Resturant> | undefined;
      if (restaurantId !== undefined) {
        restaurantResult = await this.resturentService.FindbyID(restaurantId);
        if (
          !restaurantResult.Success ||
          restaurantResult.Data?.ownerid !== user.userId
        ) {
          result.Success = false;
          result.Message =
            'resturant not found check the id Or you are not the owner';
          return result;
        }
        if (restaurantFileType === undefined && menuId === undefined) {
          result.Success = false;
          result.Message = 'Restaurant file type is required';
          return result;
        }
        if (
          restaurantFileType !== undefined &&
          files.length > 1 &&
          [RestaurantFileType.Logo, RestaurantFileType.Cover].includes(
            restaurantFileType,
          )
        ) {
          result.Success = false;
          result.Message =
            'Only one logo or cover file can be uploaded at a time';
          return result;
        }
      }

      let menuResult: Result<menu> | undefined;
      if (menuId !== undefined) {
        menuResult = await this.menuService.getbyid(menuId);
        if (
          !menuResult.Success ||
          menuResult.Data?.resturent?.ownerid !== user.userId
        ) {
          result.Success = false;
          result.Message =
            'item not found check the id Or you are not the owner';
          return result;
        }
      }

      // Validate all files (signature, MIME, size, non-empty) before touching Cloudinary
      const validatedFiles = files.map((file) =>
        validateUploadedImageFile(file),
      );

      // Identify files that will be replaced upon DB commit
      const filesToReplace = await this.findPreviousFilesToReplace({
        restaurant: restaurantResult?.Data,
        restaurantFileType,
        menuId,
      });

      const folder = buildCloudinaryAssetFolder({
        restaurantId: restaurantResult?.Data?.id ?? restaurantId,
        restaurantFileType,
        menuId,
        userId: user.userId,
      });

      const idPrefix = menuId
        ? 'menu'
        : (restaurantFileType ?? 'asset');

      // Upload all new assets first; roll back any already-uploaded assets if one fails
      for (const validated of validatedFiles) {
        const publicId = generateServerAssetPublicId(idPrefix);
        const uploaded = await this.cloudinaryService.uploadCanonicalWebpImage({
          buffer: validated.buffer,
          folder,
          publicId,
        });
        uploadedAssets.push({ validated, uploaded });
      }

      // Commit new file rows, entity references, and soft-deletes in one transaction
      try {
        await this.dataSource.transaction(async (manager) => {
          const txFileRepo = manager.getRepository(Files);
          const txRestaurantRepo = manager.getRepository(Resturant);

          const targetRestaurantId = restaurantResult?.Data?.id ?? restaurantId;
          const fileEntities = uploadedAssets.map(({ validated, uploaded }) =>
            txFileRepo.create({
              FileName: `${uploaded.publicId.split('/').pop() || 'image'}.webp`,
              OriginalName: validated.safeOriginalName,
              Path: uploaded.secureUrl,
              Size: uploaded.bytes,
              UploadedByUserId: user.userId,
              RestaurantId: targetRestaurantId,
              restaurantFileType,
              MenuId: menuId,
              publicId: uploaded.publicId,
              resourceType: uploaded.resourceType,
              format: uploaded.format,
              width: uploaded.width,
              height: uploaded.height,
              storageProvider: CLOUDINARY_PROVIDER,
            }),
          );

          const savedFiles = await txFileRepo.save(fileEntities);
          if (!savedFiles || savedFiles.length === 0) {
            throw new Error('Failed to persist uploaded file records.');
          }

          if (
            restaurantId !== undefined &&
            restaurantFileType !== undefined &&
            restaurantResult?.Data
          ) {
            if (restaurantFileType === RestaurantFileType.Logo) {
              await txRestaurantRepo.update(
                { id: restaurantResult.Data.id },
                { logoFileId: savedFiles[0].id },
              );
            } else if (restaurantFileType === RestaurantFileType.Cover) {
              await txRestaurantRepo.update(
                { id: restaurantResult.Data.id },
                { coverFileId: savedFiles[0].id },
              );
            }
          }

          if (filesToReplace.length > 0) {
            await txFileRepo.softDelete(filesToReplace.map((f) => f.id));
          }
        });
      } catch {
        // DB commit failed: preserve old DB state & old assets, clean up newly uploaded assets
        await this.rollbackNewUploads(uploadedAssets);
        result.Success = false;
        result.Message = "couldn't save images";
        return result;
      }

      // DB commit succeeded: destroy replaced assets only if no active reference remains
      const cleanupPending = await this.cleanupReplacedFiles(filesToReplace);

      result.Data =
        restaurantId !== undefined
          ? (await this.resturentService.FindbyID(restaurantId)).Data
          : menuId !== undefined
            ? (await this.menuService.getbyid(menuId)).Data
            : undefined;
      result.Message = cleanupPending
        ? 'images saved successfully (previous asset cleanup pending)'
        : 'images saved successfully';
      if (cleanupPending) {
        result.additionalData = { cleanupPending: true };
      }
      return result;
    } catch (error) {
      if (uploadedAssets.length > 0) {
        await this.rollbackNewUploads(uploadedAssets);
      }

      result.Success = false;
      if (error instanceof BadRequestException) {
        result.Message = error.message;
      } else {
        this.logger.error('Image upload failed during processing.');
        result.Message = 'Failed to upload images. Please try again.';
      }
      return result;
    }
  }

  async deletefile(fileid: string, userId: string): Promise<Result<null>> {
    const result = new Result<null>();
    try {
      assertValidEntityUuid(fileid, 'fileId');

      const existing = await this.filerepo.findOne({
        where: { id: fileid, UploadedByUserId: userId },
      });

      if (!existing) {
        result.Message = "couldn't find the file";
        result.Success = false;
        return result;
      }

      const deleteResult = await this.filerepo.softDelete({ id: fileid });
      if (!deleteResult || deleteResult.affected === 0) {
        result.Message = "couldn't delete the file";
        result.Success = false;
        return result;
      }

      const cleanupPending = await this.cleanupStoredFileIfUnreferenced(
        existing,
      );
      result.Message = cleanupPending
        ? 'file deleted successfully (remote asset cleanup pending)'
        : 'file deleted successfully';
      if (cleanupPending) {
        result.additionalData = { cleanupPending: true };
      }
      return result;
    } catch (error) {
      result.Success = false;
      if (error instanceof BadRequestException) {
        result.Message = error.message;
      } else {
        this.logger.error(`File delete failed for fileId="${fileid}"`);
        result.Message = 'Unable to delete file. Please try again.';
      }
      return result;
    }
  }

  private async findPreviousFilesToReplace(params: {
    restaurant?: Resturant;
    restaurantFileType?: RestaurantFileType;
    menuId?: string;
  }): Promise<Files[]> {
    if (params.menuId !== undefined) {
      return this.filerepo.find({ where: { MenuId: params.menuId } });
    }

    if (params.restaurant && params.restaurantFileType) {
      const previousId =
        params.restaurantFileType === RestaurantFileType.Logo
          ? params.restaurant.logoFileId
          : params.restaurantFileType === RestaurantFileType.Cover
            ? params.restaurant.coverFileId
            : undefined;

      if (previousId) {
        const previousFile = await this.filerepo.findOne({
          where: { id: previousId },
        });
        return previousFile ? [previousFile] : [];
      }
    }

    return [];
  }

  private async rollbackNewUploads(
    uploadedAssets: Array<{ uploaded: CloudinaryUploadResult }>,
  ): Promise<void> {
    for (const { uploaded } of uploadedAssets) {
      const destroyed = await this.cloudinaryService.destroyAsset(
        uploaded.publicId,
        uploaded.resourceType,
      );
      if (!destroyed.ok) {
        this.logger.warn(
          `Rollback cleanup pending for newly uploaded publicId="${uploaded.publicId}"`,
        );
      }
    }
  }

  private async cleanupReplacedFiles(files: Files[]): Promise<boolean> {
    let anyCleanupFailed = false;
    for (const file of files) {
      const failed = await this.cleanupStoredFileIfUnreferenced(file);
      if (failed) {
        anyCleanupFailed = true;
      }
    }
    return anyCleanupFailed;
  }

  private async cleanupStoredFileIfUnreferenced(file: Files): Promise<boolean> {
    const isStillReferenced = await this.hasActiveReferences(file);
    if (isStillReferenced) {
      this.logger.warn(
        `Skipping asset destruction for fileId="${file.id}" because an active reference still exists.`,
      );
      return false;
    }

    if (file.publicId && file.storageProvider === CLOUDINARY_PROVIDER) {
      const destroyResult = await this.cloudinaryService.destroyAsset(
        file.publicId,
        file.resourceType || 'image',
      );
      if (!destroyResult.ok) {
        this.logger.warn(
          `Post-commit Cloudinary cleanup pending for fileId="${file.id}" publicId="${file.publicId}"`,
        );
        return true;
      }
      return false;
    }

    // Legacy local file cleanup (non-HTTP path, no Cloudinary publicId)
    if (file.Path && !/^https?:\/\//i.test(file.Path)) {
      try {
        await fs.unlink(file.Path);
      } catch (err: unknown) {
        const code = (err as NodeJS.ErrnoException | undefined)?.code;
        if (code !== 'ENOENT') {
          this.logger.warn(
            `Legacy local file cleanup pending for fileId="${file.id}"`,
          );
          return true;
        }
      }
    }

    return false;
  }

  private async hasActiveReferences(file: Files): Promise<boolean> {
    const restaurantRepo = this.dataSource.getRepository(Resturant);
    const activeRestaurantRef = await restaurantRepo.count({
      where: [{ logoFileId: file.id }, { coverFileId: file.id }],
    });
    if (activeRestaurantRef > 0) {
      return true;
    }

    if (file.publicId) {
      const otherActiveFileCount = await this.filerepo.count({
        where: {
          publicId: file.publicId,
          id: Not(file.id),
          deletedAt: IsNull(),
        },
      });
      if (otherActiveFileCount > 0) {
        return true;
      }
    }

    return false;
  }
}
