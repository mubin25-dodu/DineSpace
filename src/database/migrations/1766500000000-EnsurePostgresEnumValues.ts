import { MigrationInterface, QueryRunner } from 'typeorm';

const ENUM_VALUE_SPECS: Array<{ typeName: string; values: string[] }> = [
  {
    typeName: 'tables_status_enum',
    values: ['Occupied', 'Available', 'Reserved', 'Cleaning'],
  },
  {
    typeName: 'order_orderstatus_enum',
    values: [
      'confirmed',
      'preparing',
      'ready',
      'completed',
      'canceled',
      'failed',
      'pending',
    ],
  },
  {
    typeName: 'add_on_order_orderstatus_enum',
    values: [
      'confirmed',
      'preparing',
      'ready',
      'completed',
      'canceled',
      'failed',
      'pending',
    ],
  },
  {
    typeName: 'payment_status_enum',
    values: ['paid', 'pending', 'failed', 'processingrefund', 'refund'],
  },
  {
    typeName: 'payment_paymentmethode_enum',
    values: ['cash', 'card', 'bkash', 'nagad', 'rocket'],
  },
  {
    typeName: 'withdrawal_requests_status_enum',
    values: ['pending', 'approved', 'rejected', 'cancled'],
  },
  {
    typeName: 'withdrawal_requests_type_enum',
    values: ['withdraw', 'refund'],
  },
  {
    typeName: 'files_restaurantfiletype_enum',
    values: ['logo', 'cover', 'gallery'],
  },
];

export class EnsurePostgresEnumValues1766500000000
  implements MigrationInterface
{
  name = 'EnsurePostgresEnumValues1766500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const { typeName, values } of ENUM_VALUE_SPECS) {
      const exists: Array<{ typname: string }> = await queryRunner.query(
        `SELECT typname FROM pg_type WHERE typname = $1`,
        [typeName],
      );
      if (exists.length === 0) continue;

      for (const value of values) {
        const escaped = value.replace(/'/g, "''");
        await queryRunner.query(
          `ALTER TYPE "public"."${typeName}" ADD VALUE IF NOT EXISTS '${escaped}'`,
        );
      }
    }
  }

  public async down(_queryRunner: QueryRunner): Promise<void> {
    // Postgres does not support dropping individual enum values safely; intentional no-op.
  }
}
