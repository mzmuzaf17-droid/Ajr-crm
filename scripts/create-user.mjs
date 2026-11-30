// Creates (or resets) a user directly in the database — first admin on a new server.
// Usage: DATABASE_URL=postgres://... node scripts/create-user.mjs <login> "<Full Name>" [admin|operator]
// A random temporary password is printed once; it must be changed at first login.
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import postgres from 'postgres';

const [login, fullName, role = 'admin'] = process.argv.slice(2);
if (!process.env.DATABASE_URL || !login || !fullName || !['admin', 'operator'].includes(role)) {
  console.error('Usage: DATABASE_URL=... node scripts/create-user.mjs <login> "<Full Name>" [admin|operator]');
  process.exit(1);
}
const password = randomBytes(9).toString('base64url');
const hash = await bcrypt.hash(password, 10);
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
try {
  await sql.begin(async (tx) => {
    const [u] = await tx`
      insert into public.users (login, full_name, role, must_change_password)
      values (${login.toLowerCase()}, ${fullName}, ${role}, true)
      on conflict (login) do update set full_name = excluded.full_name, role = excluded.role, is_active = true, must_change_password = true
      returning id`;
    await tx`
      insert into app_private.credentials (user_id, password_hash) values (${u.id}, ${hash})
      on conflict (user_id) do update set password_hash = excluded.password_hash, updated_at = now()`;
  });
  console.log(`User "${login}" (${role}) ready. Temporary password: ${password}`);
} finally {
  await sql.end();
}
