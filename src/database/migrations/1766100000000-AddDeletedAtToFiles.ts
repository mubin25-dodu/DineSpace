import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDeletedAtToFiles1766100000000 implements MigrationInterface {
  name = 'AddDeletedAtToFiles1766100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "files" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "files" DROP COLUMN IF EXISTS "deletedAt"`,
    );
  }
}
