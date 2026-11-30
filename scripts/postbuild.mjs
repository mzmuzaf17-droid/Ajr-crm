// Copies static assets and SQL next to the standalone server (Airnet Docker image, local e2e).
// Cross-platform (Windows too). Skipped on Vercel, which packages its own output.
import { cpSync, existsSync } from 'node:fs';

if (!process.env.VERCEL && existsSync('.next/standalone')) {
  cpSync('.next/static', '.next/standalone/.next/static', { recursive: true });
  if (existsSync('public')) cpSync('public', '.next/standalone/public', { recursive: true });
  cpSync('supabase', '.next/standalone/supabase', { recursive: true });
  if (existsSync('.demo')) cpSync('.demo', '.next/standalone/.demo', { recursive: true });
  console.log('standalone: assets copied');
}
