// Which database is live. CRM_DATABASE_URL is the Frankfurt database; it becomes live only after
// scripts/db-move.mjs copied everything and left its mark there.
import postgres from 'postgres';

export async function isMoved(url) {
  const sql = postgres(url, { max: 1, prepare: false });
  try {
    const [row] = await sql`select to_regclass('app_private.database_move') is not null as present`;
    return row.present;
  } finally {
    await sql.end();
  }
}

export async function activeDatabaseUrl(env = process.env) {
  if (env.CRM_DATABASE_URL && (!env.DATABASE_URL || (await isMoved(env.CRM_DATABASE_URL)))) return env.CRM_DATABASE_URL;
  return env.DATABASE_URL;
}
