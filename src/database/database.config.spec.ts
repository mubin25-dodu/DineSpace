import { createPostgresConnectionOptions } from './database.config';

describe('createPostgresConnectionOptions', () => {
  const requiredEnv = {
    DBusername: 'db-user',
    DBpassword: 'db-password',
    database: 'dine-space',
  };

  it('uses the local host default outside production', () => {
    expect(
      createPostgresConnectionOptions({
        ...requiredEnv,
        NODE_ENV: 'development',
      }),
    ).toMatchObject({
      type: 'postgres',
      host: 'localhost',
      port: 5432,
      database: 'dine-space',
    });
  });

  it('requires an explicit host in production', () => {
    expect(() =>
      createPostgresConnectionOptions({
        ...requiredEnv,
        NODE_ENV: 'production',
      }),
    ).toThrow('Missing required database environment variable: DBHost');
  });

  it('rejects invalid database ports', () => {
    expect(() =>
      createPostgresConnectionOptions({
        ...requiredEnv,
        DBport: 'not-a-port',
      }),
    ).toThrow('DBport must be an integer between 1 and 65535');
  });
});
