// Copies static assets and SQL next to the standalone server (Airnet Docker image, local e2e).
// Cross-platform (Windows too). Skipped on Vercel, which packages its own output.
import { cpSync, existsSync } from 'node:fs';

// Region move, after a successful build only: a failed build must not leave the live database read-only.
const target = process.env.CRM_DATABASE_URL_UNPOOLED || process.env.CRM_DATABASE_URL;
if (process.env.VERCEL_ENV === 'production' && target && process.env.DATABASE_URL) {
  const { moveDatabase } = await import('./db-move.mjs');
  await moveDatabase(process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL, target);
}

if (!process.env.VERCEL && existsSync('.next/standalone')) {
  cpSync('.next/static', '.next/standalone/.next/static', { recursive: true });
  if (existsSync('public')) cpSync('public', '.next/standalone/public', { recursive: true });
  cpSync('supabase', '.next/standalone/supabase', { recursive: true });
  if (existsSync('.demo')) cpSync('.demo', '.next/standalone/.demo', { recursive: true });
  console.log('standalone: assets copied');
}
