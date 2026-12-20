import { MigrationInterface, QueryRunner } from 'typeorm';

export class EnsureMissingTables1766400000000 implements MigrationInterface {
  name = 'EnsureMissingTables1766400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "categories" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying(255) NOT NULL,
        CONSTRAINT "UQ_categories_name" UNIQUE ("name"),
        CONSTRAINT "PK_categories" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'add_on_order_orderstatus_enum') THEN
          CREATE TYPE "public"."add_on_order_orderstatus_enum" AS ENUM(
            'confirmed', 'preparing', 'ready', 'completed', 'canceled', 'failed', 'pending'
          );
        END IF;

        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'withdrawal_requests_status_enum') THEN
          CREATE TYPE "public"."withdrawal_requests_status_enum" AS ENUM(
            'pending', 'approved', 'rejected', 'cancled'
          );
        END IF;

        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'withdrawal_requests_type_enum') THEN
          CREATE TYPE "public"."withdrawal_requests_type_enum" AS ENUM(
            'withdraw', 'refund'
          );
        END IF;
      END
      $$;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "add_on_order" (
        "id" character varying NOT NULL,
        "orderId" uuid NOT NULL,
        "payable" numeric(10,2) NOT NULL,
        "discount" numeric(10,2),
        "OrderStatus" "public"."add_on_order_orderstatus_enum" NOT NULL,
        "OrderTime" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_add_on_order" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "wallets" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "balance" numeric(12,2) NOT NULL DEFAULT '0',
        "restaurantId" uuid NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_wallets_restaurantId" UNIQUE ("restaurantId"),
        CONSTRAINT "PK_wallets" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "wallet_transactions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "walletId" uuid NOT NULL,
        "paymentId" uuid NOT NULL,
        "amount" numeric(12,2) NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_wallet_transactions_paymentId" UNIQUE ("paymentId"),
        CONSTRAINT "PK_wallet_transactions" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "withdrawal_requests" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "walletId" uuid NOT NULL,
        "paymentId" uuid,
        "orderId" uuid,
        "amount" numeric(12,2) NOT NULL,
        "status" "public"."withdrawal_requests_status_enum" NOT NULL DEFAULT 'pending',
        "type" "public"."withdrawal_requests_type_enum" NOT NULL DEFAULT 'withdraw',
        "paymentMethod" character varying(30) NOT NULL,
        "accountNumber" character varying(100) NOT NULL,
        "processedAt" TIMESTAMP,
        "rejectionReason" character varying(500),
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        "deletedAt" TIMESTAMP,
        CONSTRAINT "PK_withdrawal_requests" PRIMARY KEY ("id")
      )
    `);
  }

  public async down(_queryRunner: QueryRunner): Promise<void> {
    // Additive safety catch-up migration; no-op on down to avoid dropping pre-existing tables.
  }
}
