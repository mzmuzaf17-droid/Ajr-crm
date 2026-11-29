// Stop: kod o'zgargan bo'lsa, typecheck va unit testlar o'tmaguncha Claude ishni "tugadi" deya olmaydi.
// stop_hook_active = true bo'lsa (allaqachon bir marta bloklangan) — cheksiz aylanishning oldini olish uchun chiqamiz.
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

let input = {};
try {
  input = JSON.parse(readFileSync(0, 'utf8') || '{}');
} catch {
  process.exit(0);
}
if (input.stop_hook_active) process.exit(0);

const projectDir = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
const pkgPath = path.join(projectDir, 'package.json');
if (!existsSync(pkgPath)) process.exit(0);

// Faqat kod o'zgargan bo'lsa tekshiramiz (oddiy savol-javobda testlar ishlamaydi).
const status = spawnSync('git', ['status', '--porcelain'], { cwd: projectDir, encoding: 'utf8' });
if (status.status !== 0) process.exit(0);
const changed = status.stdout
  .split('\n')
  .map((line) => line.slice(3).trim())
  .filter(Boolean);
const relevant = changed.some(
  (f) => /^(src|supabase|tests|scripts)\//.test(f) || f === 'proxy.ts' || /\.(ts|tsx|sql)$/.test(f),
);
if (!relevant) process.exit(0);

let pkg = {};
try {
  pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
} catch {
  process.exit(0);
}

const steps = ['typecheck', 'test:unit'].filter((s) => pkg.scripts && pkg.scripts[s]);
const isWin = process.platform === 'win32';
const npm = isWin ? 'npm.cmd' : 'npm';

for (const step of steps) {
  const r = spawnSync(npm, ['run', step, '--silent'], {
    cwd: projectDir,
    encoding: 'utf8',
    shell: isWin,
    timeout: 280000,
  });
  if (r.status !== 0) {
    const out = `${r.stdout || ''}\n${r.stderr || ''}`.trim().split('\n').slice(-40).join('\n');
    process.stderr.write(
      `"npm run ${step}" yiqildi. Ishni tugatishdan oldin sababini toping va KODNI tuzating (testni emas, agar test o'zi xato bo'lmasa):\n${out}\n`,
    );
    process.exit(2);
  }
}

process.exit(0);
