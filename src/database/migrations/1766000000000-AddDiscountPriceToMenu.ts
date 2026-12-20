import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDiscountPriceToMenu1766000000000 implements MigrationInterface {
  name = 'AddDiscountPriceToMenu1766000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "menu" ADD COLUMN IF NOT EXISTS "discountPrice" numeric`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "menu" DROP COLUMN IF EXISTS "discountPrice"`,
    );
  }
}
