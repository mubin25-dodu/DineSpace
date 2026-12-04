import type { DataSourceOptions } from 'typeorm';

type PostgresOptions = Extract<DataSourceOptions, { type: 'postgres' }>;

export function createPostgresConnectionOptions(
  env: NodeJS.ProcessEnv = process.env,
): PostgresOptions {
  const isProduction = env.NODE_ENV === 'production';
  const host = env.DBHost ?? (isProduction ? undefined : 'localhost');
  const username = env.DBusername;
  const password = env.DBpassword;
  const database = env.database;
  const port = Number(env.DBport ?? 5432);

  if (!host) {
    throw new Error('Missing required database environment variable: DBHost');
  }
  if (!username) {
    throw new Error(
      'Missing required database environment variable: DBusername',
    );
  }
  if (!password) {
    throw new Error(
      'Missing required database environment variable: DBpassword',
    );
  }
  if (!database) {
    throw new Error('Missing required database environment variable: database');
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('DBport must be an integer between 1 and 65535');
  }

  return {
    type: 'postgres',
    host,
    port,
    username,
    password,
    database,
    extra: {
      options: `-c timezone=${env.DBtimezone ?? 'Asia/Dhaka'}`,
    },
  };
}
