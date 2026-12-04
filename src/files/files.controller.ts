import {
  BadRequestException,
  Controller,
  Delete,
  Param,
  Post,
  Query,
  Req,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesService } from './files.service';
import { jwtGuard } from 'src/auth/jwtGuard.guard';
import { RolesGuard } from 'src/auth/Role/Roles.Guard';
import { Roles } from 'src/auth/Role/Roles.decorator';
import { Result } from 'src/SharedServices/Result';
import { ApiBearerAuth } from '@nestjs/swagger';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { Resturant } from 'src/resturant/Entity/Resturant.entity';
import { menu } from 'src/menu/Entity/menu.entity';
import { RestaurantFileType } from './Enum/files.Enum';
import {
  MAX_IMAGE_FILE_SIZE_BYTES,
  MAX_IMAGE_FILES_PER_REQUEST,
} from './file-validation.util';

const ALLOWED_UPLOAD_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

@Controller('files')
export class FilesController {
  constructor(private readonly filesService: FilesService) {}

  @UseGuards(jwtGuard, RolesGuard)
  @ApiBearerAuth('bearerAuth')
  @Roles('owner', 'admin')
  @Delete('DeleteFile/:id')
  Deletefile(
    @Param('id') id: string,
    @Req() req: { user: { userId: string } },
  ): Promise<Result<null>> {
    return this.filesService.deletefile(id, req.user.userId);
  }

  @UseGuards(jwtGuard, RolesGuard)
  @ApiBearerAuth('bearerAuth')
  @Roles('owner', 'admin')
  @Post('uploadImages')
  @UseInterceptors(
    FilesInterceptor('file', MAX_IMAGE_FILES_PER_REQUEST, {
      storage: memoryStorage(),
      fileFilter: (_req, file, cb) => {
        const mime = (file.mimetype ?? '').toLowerCase().trim();
        if (ALLOWED_UPLOAD_MIMES.has(mime)) {
          cb(null, true);
        } else {
          cb(
            new BadRequestException(
              'Only JPEG, PNG, and WebP images are acceptable.',
            ),
            false,
          );
        }
      },
      limits: {
        fileSize: MAX_IMAGE_FILE_SIZE_BYTES,
        files: MAX_IMAGE_FILES_PER_REQUEST,
      },
    }),
  )
  async uploadfiles(
    @UploadedFiles() file: Express.Multer.File[],
    @Req() req: { user: { userId: string } },
    @Query('resturantId') resturenId?: string,
    @Query('menuId') menuId?: string,
    @Query('restaurantFileType') restaurantFileType?: RestaurantFileType,
  ): Promise<Result<Resturant | menu>> {
    const result = new Result<Resturant | menu>();
    if (!file || file.length === 0) {
      result.Message = 'NO file was Uploaded';
      result.Success = false;
      return result;
    }
    if (
      restaurantFileType !== undefined &&
      !Object.values(RestaurantFileType).includes(restaurantFileType)
    ) {
      result.Message = 'Invalid restaurant file type';
      result.Success = false;
      return result;
    }

    return await this.filesService.addfiles(
      file,
      req.user,
      resturenId,
      menuId,
      restaurantFileType,
    );
  }
}
