// SessionStart: sessiya boshida qisqa holat beradi (stdout Claude kontekstiga qo'shiladi).
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

let input = {};
try {
  input = JSON.parse(readFileSync(0, 'utf8') || '{}');
} catch {
  input = {};
}
const projectDir = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();

function git(args) {
  const r = spawnSync('git', args, { cwd: projectDir, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : '';
}

const lines = ['## Sessiya holati (avtomatik)'];

const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']);
if (branch) lines.push(`- Tarmoq: ${branch}`);

const dirty = git(['status', '--porcelain']).split('\n').filter(Boolean);
if (dirty.length) {
  lines.push(`- Commit qilinmagan fayllar: ${dirty.length} ta (${dirty.slice(0, 8).map((l) => l.slice(3)).join(', ')}${dirty.length > 8 ? ', ...' : ''})`);
}

const planPath = path.join(projectDir, 'docs', 'plan.md');
if (existsSync(planPath)) {
  const plan = readFileSync(planPath, 'utf8');
  const inProgress = [...plan.matchAll(/^\|\s*(S\d{2})\s*\|\s*◐/gm)].map((m) => m[1]);
  const done = [...plan.matchAll(/^\|\s*(S\d{2})\s*\|\s*☑/gm)].map((m) => m[1]);
  if (inProgress.length) lines.push(`- Jarayondagi bo'lak: ${inProgress.join(', ')}`);
  lines.push(`- Tugagan bo'laklar: ${done.length ? done.join(', ') : "hali yo'q"}`);
}

lines.push("- Eslatma: qoidalar CLAUDE.md'da. Bo'lak boshlash — /slice Sxx, yakunlash — /kun-yakuni. Foydalanuvchiga o'zbek tilida, oddiy so'zlar bilan javob bering.");

process.stdout.write(lines.join('\n') + '\n');
process.exit(0);
