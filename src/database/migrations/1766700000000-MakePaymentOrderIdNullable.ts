import { MigrationInterface, QueryRunner } from 'typeorm';

export class MakePaymentOrderIdNullable1766700000000
  implements MigrationInterface
{
  name = 'MakePaymentOrderIdNullable1766700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "payment" ALTER COLUMN "orderId" DROP NOT NULL`,
    );
  }

  public async down(_queryRunner: QueryRunner): Promise<void> {
    // Non-destructive constraint relaxation; intentional no-op on down.
  }
}
