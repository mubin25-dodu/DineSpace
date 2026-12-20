import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRestaurantFileColumnsAndIsBanned1766200000000
  implements MigrationInterface
{
  name = 'AddRestaurantFileColumnsAndIsBanned1766200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_type WHERE typname = 'files_restaurantfiletype_enum'
        ) THEN
          CREATE TYPE "public"."files_restaurantfiletype_enum" AS ENUM('logo', 'cover', 'gallery');
        END IF;
      END
      $$;
    `);

    await queryRunner.query(
      `ALTER TABLE "files" ADD COLUMN IF NOT EXISTS "restaurantFileType" "public"."files_restaurantfiletype_enum"`,
    );

    await queryRunner.query(
      `ALTER TABLE "restaurants" ADD COLUMN IF NOT EXISTS "isBanned" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TABLE "restaurants" ADD COLUMN IF NOT EXISTS "logoFileId" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "restaurants" ADD COLUMN IF NOT EXISTS "coverFileId" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "restaurants" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP`,
    );

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_restaurants_logoFileId'
        ) THEN
          ALTER TABLE "restaurants"
            ADD CONSTRAINT "FK_restaurants_logoFileId"
            FOREIGN KEY ("logoFileId") REFERENCES "files"("id") ON DELETE SET NULL;
        END IF;

        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_restaurants_coverFileId'
        ) THEN
          ALTER TABLE "restaurants"
            ADD CONSTRAINT "FK_restaurants_coverFileId"
            FOREIGN KEY ("coverFileId") REFERENCES "files"("id") ON DELETE SET NULL;
        END IF;
      END
      $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "restaurants" DROP CONSTRAINT IF EXISTS "FK_restaurants_coverFileId"`,
    );
    await queryRunner.query(
      `ALTER TABLE "restaurants" DROP CONSTRAINT IF EXISTS "FK_restaurants_logoFileId"`,
    );
    await queryRunner.query(
      `ALTER TABLE "restaurants" DROP COLUMN IF EXISTS "deletedAt"`,
    );
    await queryRunner.query(
      `ALTER TABLE "restaurants" DROP COLUMN IF EXISTS "coverFileId"`,
    );
    await queryRunner.query(
      `ALTER TABLE "restaurants" DROP COLUMN IF EXISTS "logoFileId"`,
    );
    await queryRunner.query(
      `ALTER TABLE "restaurants" DROP COLUMN IF EXISTS "isBanned"`,
    );
    await queryRunner.query(
      `ALTER TABLE "files" DROP COLUMN IF EXISTS "restaurantFileType"`,
    );
  }
}
