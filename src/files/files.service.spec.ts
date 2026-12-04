import { InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { DataSource, Repository } from 'typeorm';
import { FilesService } from './files.service';
import { CloudinaryService } from './cloudinary.service';
import { Files } from './Entity/Files.Entity';
import { RestaurantFileType } from './Enum/files.Enum';
import { Resturant } from 'src/resturant/Entity/Resturant.entity';
import { menu } from 'src/menu/Entity/menu.entity';
import { Result } from 'src/SharedServices/Result';
import {
  buildCloudinaryAssetFolder,
  MAX_IMAGE_FILE_SIZE_BYTES,
  validateUploadedImageFile,
} from './file-validation.util';

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';
const RESTAURANT_ID = '33333333-3333-4333-8333-333333333333';
const MENU_ID = '44444444-4444-4444-8444-444444444444';
const OLD_FILE_ID = '55555555-5555-4555-8555-555555555555';
const NEW_FILE_ID = '66666666-6666-4666-8666-666666666666';

const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00,
]);
const WEBP_BYTES = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP', 'ascii'),
  Buffer.from([0x56, 0x50, 0x38, 0x20]),
]);
const PDF_BYTES = Buffer.from('%PDF-1.4\n', 'ascii');

function makeMulterFile(
  overrides: Partial<Express.Multer.File> = {},
): Express.Multer.File {
  return {
    fieldname: 'file',
    originalname: 'dish.jpg',
    encoding: '7bit',
    mimetype: 'image/jpeg',
    size: JPEG_BYTES.length,
    buffer: JPEG_BYTES,
    stream: undefined as unknown as Express.Multer.File['stream'],
    destination: '',
    filename: '',
    path: '',
    ...overrides,
  };
}

describe('file-validation.util', () => {
  it('accepts valid JPEG, PNG, and WebP buffers matching their MIME type', () => {
    expect(
      validateUploadedImageFile(
        makeMulterFile({ mimetype: 'image/jpeg', buffer: JPEG_BYTES, size: JPEG_BYTES.length }),
      ).detectedMime,
    ).toBe('image/jpeg');

    expect(
      validateUploadedImageFile(
        makeMulterFile({ mimetype: 'image/png', buffer: PNG_BYTES, size: PNG_BYTES.length }),
      ).detectedMime,
    ).toBe('image/png');

    expect(
      validateUploadedImageFile(
        makeMulterFile({ mimetype: 'image/webp', buffer: WEBP_BYTES, size: WEBP_BYTES.length }),
      ).detectedMime,
    ).toBe('image/webp');
  });

  it('rejects empty, oversized, PDF, and signature-mismatched files', () => {
    expect(() =>
      validateUploadedImageFile(
        makeMulterFile({ buffer: Buffer.alloc(0), size: 0 }),
      ),
    ).toThrow('Uploaded image file is empty.');

    const oversized = Buffer.concat([
      JPEG_BYTES,
      Buffer.alloc(MAX_IMAGE_FILE_SIZE_BYTES),
    ]);
    expect(() =>
      validateUploadedImageFile(
        makeMulterFile({ buffer: oversized, size: oversized.length }),
      ),
    ).toThrow('Each image must be 3 MB or smaller.');

    expect(() =>
      validateUploadedImageFile(
        makeMulterFile({
          originalname: 'doc.pdf',
          mimetype: 'application/pdf',
          buffer: PDF_BYTES,
          size: PDF_BYTES.length,
        }),
      ),
    ).toThrow('Only JPEG, PNG, and WebP images are allowed.');

    expect(() =>
      validateUploadedImageFile(
        makeMulterFile({
          originalname: 'fake.jpg',
          mimetype: 'image/jpeg',
          buffer: PNG_BYTES,
          size: PNG_BYTES.length,
        }),
      ),
    ).toThrow('Uploaded file type does not match its content signature.');
  });

  it('rejects arbitrary folder traversal IDs', () => {
    expect(() =>
      buildCloudinaryAssetFolder({
        restaurantId: '../evil',
        restaurantFileType: RestaurantFileType.Logo,
        userId: OWNER_ID,
      }),
    ).toThrow('Invalid resturantId identifier.');
  });
});

describe('CloudinaryService config validation', () => {
  it('fails clearly when required env variables are missing', async () => {
    const configService = {
      get: jest.fn().mockReturnValue(undefined),
    } as unknown as ConfigService;

    const service = new CloudinaryService(configService);
    await expect(
      service.uploadCanonicalWebpImage({
        buffer: JPEG_BYTES,
        folder: `dinespace/users/${OWNER_ID}`,
        publicId: 'test-id',
      }),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
  });
});

describe('FilesService (mocked Cloudinary & TypeORM)', () => {
  let service: FilesService;
  let fileRepo: {
    find: jest.Mock;
    findOne: jest.Mock;
    count: jest.Mock;
    softDelete: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let restaurantRepo: {
    update: jest.Mock;
    count: jest.Mock;
  };
  let dataSource: {
    transaction: jest.Mock;
    getRepository: jest.Mock;
  };
  let resturantService: {
    FindbyID: jest.Mock;
  };
  let menuService: {
    getbyid: jest.Mock;
  };
  let cloudinaryService: {
    uploadCanonicalWebpImage: jest.Mock;
    destroyAsset: jest.Mock;
  };

  beforeEach(() => {
    fileRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
      count: jest.fn().mockResolvedValue(0),
      softDelete: jest.fn().mockResolvedValue({ affected: 1 }),
      create: jest.fn((data: Partial<Files>) => ({ ...data })),
      save: jest.fn(async (items: Partial<Files>[]) =>
        items.map((item, idx) => ({
          ...item,
          id: idx === 0 ? NEW_FILE_ID : `new-file-${idx}`,
        })),
      ),
    };

    restaurantRepo = {
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      count: jest.fn().mockResolvedValue(0),
    };

    dataSource = {
      transaction: jest.fn(
        async (cb: (manager: { getRepository: jest.Mock }) => Promise<void>) =>
          cb({
            getRepository: jest.fn((entity: unknown) => {
              if (entity === Files) return fileRepo;
              if (entity === Resturant) return restaurantRepo;
              throw new Error('Unexpected entity');
            }),
          }),
      ),
      getRepository: jest.fn((entity: unknown) => {
        if (entity === Resturant) return restaurantRepo;
        if (entity === Files) return fileRepo;
        throw new Error('Unexpected entity');
      }),
    };

    resturantService = {
      FindbyID: jest.fn().mockResolvedValue({
        Success: true,
        Data: {
          id: RESTAURANT_ID,
          ownerid: OWNER_ID,
          logoFileId: null,
          coverFileId: null,
        } as unknown as Resturant,
      } as Result<Resturant>),
    };

    menuService = {
      getbyid: jest.fn().mockResolvedValue({
        Success: true,
        Data: {
          id: MENU_ID,
          resturent: { id: RESTAURANT_ID, ownerid: OWNER_ID },
        } as unknown as menu,
      } as Result<menu>),
    };

    cloudinaryService = {
      uploadCanonicalWebpImage: jest.fn().mockResolvedValue({
        publicId: `dinespace/restaurants/${RESTAURANT_ID}/logo/logo-1`,
        secureUrl: `https://res.cloudinary.com/demo/image/upload/dinespace/restaurants/${RESTAURANT_ID}/logo/logo-1.webp`,
        resourceType: 'image',
        format: 'webp',
        bytes: 1234,
        width: 800,
        height: 600,
      }),
      destroyAsset: jest.fn().mockResolvedValue({ ok: true, result: 'ok' }),
    };

    service = new FilesService(
      fileRepo as unknown as Repository<Files>,
      dataSource as unknown as DataSource,
      resturantService as never,
      menuService as never,
      cloudinaryService as unknown as CloudinaryService,
    );
  });

  it('rejects uploading to a restaurant owned by another user (no admin override)', async () => {
    const res = await service.addfiles(
      [makeMulterFile()],
      { userId: OTHER_USER_ID },
      RESTAURANT_ID,
      undefined,
      RestaurantFileType.Logo,
    );

    expect(res.Success).toBe(false);
    expect(cloudinaryService.uploadCanonicalWebpImage).not.toHaveBeenCalled();
  });

  it('uploads canonical WebP image to entity folder and saves Cloudinary metadata', async () => {
    const res = await service.addfiles(
      [makeMulterFile()],
      { userId: OWNER_ID },
      RESTAURANT_ID,
      undefined,
      RestaurantFileType.Logo,
    );

    expect(res.Success).toBe(true);
    expect(cloudinaryService.uploadCanonicalWebpImage).toHaveBeenCalledWith(
      expect.objectContaining({
        folder: `dinespace/restaurants/${RESTAURANT_ID}/logo`,
      }),
    );
    expect(fileRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        Path: expect.stringMatching(/^https:\/\/res\.cloudinary\.com\/.*\.webp$/),
        format: 'webp',
        resourceType: 'image',
        storageProvider: 'cloudinary',
        width: 800,
        height: 600,
      }),
    );
    expect(restaurantRepo.update).toHaveBeenCalledWith(
      { id: RESTAURANT_ID },
      { logoFileId: NEW_FILE_ID },
    );
  });

  it('preserves old asset and rolls back new Cloudinary upload when DB transaction fails', async () => {
    const oldFile: Partial<Files> = {
      id: OLD_FILE_ID,
      publicId: 'dinespace/menu-items/old-1',
      resourceType: 'image',
      storageProvider: 'cloudinary',
      Path: 'https://res.cloudinary.com/demo/image/upload/old-1.webp',
    };
    fileRepo.find.mockResolvedValue([oldFile]);
    dataSource.transaction.mockRejectedValueOnce(new Error('DB write failed'));

    const res = await service.addfiles(
      [makeMulterFile()],
      { userId: OWNER_ID },
      undefined,
      MENU_ID,
    );

    expect(res.Success).toBe(false);
    expect(cloudinaryService.destroyAsset).toHaveBeenCalledTimes(1);
    expect(cloudinaryService.destroyAsset).toHaveBeenCalledWith(
      `dinespace/restaurants/${RESTAURANT_ID}/logo/logo-1`,
      'image',
    );
    expect(cloudinaryService.destroyAsset).not.toHaveBeenCalledWith(
      'dinespace/menu-items/old-1',
      'image',
    );
  });

  it('keeps upload successful and reports cleanupPending if post-commit old asset cleanup fails', async () => {
    const oldFile: Partial<Files> = {
      id: OLD_FILE_ID,
      publicId: 'dinespace/menu-items/old-1',
      resourceType: 'image',
      storageProvider: 'cloudinary',
      Path: 'https://res.cloudinary.com/demo/image/upload/old-1.webp',
    };
    fileRepo.find.mockResolvedValue([oldFile]);
    cloudinaryService.destroyAsset.mockResolvedValueOnce({ ok: false });

    const res = await service.addfiles(
      [makeMulterFile()],
      { userId: OWNER_ID },
      undefined,
      MENU_ID,
    );

    expect(res.Success).toBe(true);
    expect(res.additionalData).toEqual({ cleanupPending: true });
    expect(cloudinaryService.destroyAsset).toHaveBeenCalledWith(
      'dinespace/menu-items/old-1',
      'image',
    );
  });

  it('enforces uploader ownership on deletefile and skips destroy if active reference remains', async () => {
    fileRepo.findOne.mockResolvedValueOnce(null);
    const denied = await service.deletefile(OLD_FILE_ID, OTHER_USER_ID);
    expect(denied.Success).toBe(false);
    expect(cloudinaryService.destroyAsset).not.toHaveBeenCalled();

    fileRepo.findOne.mockResolvedValueOnce({
      id: OLD_FILE_ID,
      UploadedByUserId: OWNER_ID,
      publicId: 'dinespace/restaurants/shared-logo',
      resourceType: 'image',
      storageProvider: 'cloudinary',
      Path: 'https://res.cloudinary.com/demo/image/upload/shared-logo.webp',
    });
    restaurantRepo.count.mockResolvedValueOnce(1);

    const deletedWhileReferenced = await service.deletefile(
      OLD_FILE_ID,
      OWNER_ID,
    );
    expect(deletedWhileReferenced.Success).toBe(true);
    expect(cloudinaryService.destroyAsset).not.toHaveBeenCalled();
  });
});
