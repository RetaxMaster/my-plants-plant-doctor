import { createConnection, type Connection } from 'mysql2/promise';

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) {
    console.error(
      `Missing env var ${name}. Copy .env.example to .env, then export it: set -a; source .env; set +a`,
    );
    process.exit(2);
  }
  return v;
}

// Single place that opens the READ connection to the API-owned MariaDB, used by the context loader. The
// doctor never writes to the DB — all writes go through the API — so this user is read-scoped where the
// deployment allows it (spec §4.1 / §9). Assembled from separate DB_* vars, never a connection string.
export async function connectToDb(): Promise<Connection> {
  return createConnection({
    host: requireEnv('DB_HOST'),
    port: Number(process.env.DB_PORT ?? 3306),
    user: requireEnv('DB_USER'),
    password: process.env.DB_PASSWORD ?? '',
    database: requireEnv('DB_NAME'),
  });
}
