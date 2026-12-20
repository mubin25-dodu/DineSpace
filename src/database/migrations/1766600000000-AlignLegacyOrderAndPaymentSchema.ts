import { MigrationInterface, QueryRunner } from 'typeorm';

export class AlignLegacyOrderAndPaymentSchema1766600000000
  implements MigrationInterface
{
  name = 'AlignLegacyOrderAndPaymentSchema1766600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Rename legacy typo column "OrderstStatus" -> "OrderStatus" (and enum) if present
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'order' AND column_name = 'OrderstStatus'
        ) AND NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'order' AND column_name = 'OrderStatus'
        ) THEN
          ALTER TABLE "order" RENAME COLUMN "OrderstStatus" TO "OrderStatus";
        END IF;

        IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'order_orderststatus_enum')
           AND NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'order_orderstatus_enum') THEN
          ALTER TYPE "public"."order_orderststatus_enum" RENAME TO "order_orderstatus_enum";
        END IF;
      END
      $$;
    `);

    // 2. Payment table: add missing columns & align types without dropping existing data
    await queryRunner.query(`
      ALTER TABLE "payment" ADD COLUMN IF NOT EXISTS "amount" numeric(10,2) NOT NULL DEFAULT 0
    `);
    await queryRunner.query(`
      ALTER TABLE "payment" ADD COLUMN IF NOT EXISTS "createdat" TIMESTAMP NOT NULL DEFAULT now()
    `);
    await queryRunner.query(`
      ALTER TABLE "payment"
        ALTER COLUMN "acountNumber" TYPE character varying USING "acountNumber"::text,
        ALTER COLUMN "acountNumber" DROP NOT NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "payment"
        ALTER COLUMN "orderId" TYPE character varying USING "orderId"::text,
        ALTER COLUMN "addOnOrderId" TYPE character varying USING "addOnOrderId"::text
    `);

    // 3. OrderedItems table: allow null orderId (for add-on orders) and align addOnOrderId type
    await queryRunner.query(`
      ALTER TABLE "ordered_items"
        ALTER COLUMN "orderId" DROP NOT NULL,
        ALTER COLUMN "addOnOrderId" TYPE character varying USING "addOnOrderId"::text
    `);

    // 4. AddOnOrder table: align orderId type to character varying matching order.id
    await queryRunner.query(`
      ALTER TABLE "add_on_order"
        ALTER COLUMN "orderId" TYPE character varying USING "orderId"::text
    `);

    // 5. Ensure renamed order_orderstatus_enum has all OrderStatus values
    const enumExists: Array<{ typname: string }> = await queryRunner.query(
      `SELECT typname FROM pg_type WHERE typname = 'order_orderstatus_enum'`,
    );
    if (enumExists.length > 0) {
      for (const value of [
        'confirmed',
        'preparing',
        'ready',
        'completed',
        'canceled',
        'failed',
        'pending',
      ]) {
        await queryRunner.query(
          `ALTER TYPE "public"."order_orderstatus_enum" ADD VALUE IF NOT EXISTS '${value}'`,
        );
      }
    }
  }

  public async down(_queryRunner: QueryRunner): Promise<void> {
    // Non-destructive schema alignment; intentional no-op on down.
  }
}
