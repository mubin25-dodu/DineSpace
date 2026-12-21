import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPaymentAnalyticsIndexes1766800000000
  implements MigrationInterface
{
  name = 'AddPaymentAnalyticsIndexes1766800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_payment_createdat"
      ON "payment" ("createdat")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_payment_status_createdat"
      ON "payment" ("status", "createdat")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_payment_order_id"
      ON "payment" ("orderId")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_payment_addon_order_id"
      ON "payment" ("addOnOrderId")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_withdrawal_requests_wallet_type_status"
      ON "withdrawal_requests" ("walletId", "type", "status")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_withdrawal_requests_payment_id"
      ON "withdrawal_requests" ("paymentId")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_withdrawal_requests_payment_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_withdrawal_requests_wallet_type_status"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_payment_addon_order_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_payment_order_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_payment_status_createdat"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_payment_createdat"`);
  }
}
