import { MigrationInterface, QueryRunner } from 'typeorm';

export class EnsureMissingEntityColumns1766300000000
  implements MigrationInterface
{
  name = 'EnsureMissingEntityColumns1766300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      BEGIN
        IF to_regclass('public."menu"') IS NOT NULL THEN
          ALTER TABLE "menu" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP;
          ALTER TABLE "menu" ADD COLUMN IF NOT EXISTS "discountPrice" numeric;
        END IF;

        IF to_regclass('public."tables"') IS NOT NULL THEN
          ALTER TABLE "tables" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP;
          ALTER TABLE "tables" ADD COLUMN IF NOT EXISTS "reservationId" character varying;
        END IF;

        IF to_regclass('public."order"') IS NOT NULL THEN
          ALTER TABLE "order" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP;
          ALTER TABLE "order" ADD COLUMN IF NOT EXISTS "customerEmail" character varying(255);
        END IF;

        IF to_regclass('public."ordered_items"') IS NOT NULL THEN
          ALTER TABLE "ordered_items" ADD COLUMN IF NOT EXISTS "addOnOrderId" uuid;
          ALTER TABLE "ordered_items" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;
          ALTER TABLE "ordered_items" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP DEFAULT CURRENT_TIMESTAMP;
        END IF;

        IF to_regclass('public."payment"') IS NOT NULL THEN
          ALTER TABLE "payment" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP;
          ALTER TABLE "payment" ADD COLUMN IF NOT EXISTS "addOnOrderId" uuid;
          ALTER TABLE "payment" ADD COLUMN IF NOT EXISTS "walletId" uuid;
        END IF;

        IF to_regclass('public."users"') IS NOT NULL THEN
          ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP;
          ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "authVersion" integer NOT NULL DEFAULT 1;
        END IF;

        IF to_regclass('public."withdrawal_requests"') IS NOT NULL THEN
          ALTER TABLE "withdrawal_requests" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP;
          ALTER TABLE "withdrawal_requests" ADD COLUMN IF NOT EXISTS "paymentId" uuid;
          ALTER TABLE "withdrawal_requests" ADD COLUMN IF NOT EXISTS "orderId" uuid;
          ALTER TABLE "withdrawal_requests" ADD COLUMN IF NOT EXISTS "processedAt" TIMESTAMP;
          ALTER TABLE "withdrawal_requests" ADD COLUMN IF NOT EXISTS "rejectionReason" character varying(500);
        END IF;

        IF to_regclass('public."restaurants"') IS NOT NULL THEN
          ALTER TABLE "restaurants" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP;
          ALTER TABLE "restaurants" ADD COLUMN IF NOT EXISTS "isBanned" boolean NOT NULL DEFAULT false;
          ALTER TABLE "restaurants" ADD COLUMN IF NOT EXISTS "logoFileId" uuid;
          ALTER TABLE "restaurants" ADD COLUMN IF NOT EXISTS "coverFileId" uuid;
        END IF;

        IF to_regclass('public."files"') IS NOT NULL THEN
          ALTER TABLE "files" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP;
        END IF;
      END
      $$;
    `);
  }

  public async down(_queryRunner: QueryRunner): Promise<void> {
    // Additive safety catch-up migration; intentionally no-op on down to avoid dropping pre-existing columns.
  }
}
