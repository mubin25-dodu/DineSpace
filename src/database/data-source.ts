import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { DataSource } from 'typeorm';
import { createPostgresConnectionOptions } from './database.config';

const localEnvFile = resolve(process.cwd(), '.env');
if (existsSync(localEnvFile)) {
  process.loadEnvFile(localEnvFile);
}

export const AppDataSource = new DataSource({
  ...createPostgresConnectionOptions(),
  synchronize: false,
  migrationsRun: false,
  migrationsTableName: 'typeorm_migrations',
  entities: [
    resolve(__dirname, '..', '**', '*.entity{.ts,.js}'),
    resolve(__dirname, '..', '**', '*.Entity{.ts,.js}'),
  ],
  migrations: [resolve(__dirname, 'migrations', '*{.ts,.js}')],
});

export default AppDataSource;
