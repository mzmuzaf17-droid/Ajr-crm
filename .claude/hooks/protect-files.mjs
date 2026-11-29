// PreToolUse (Edit|Write): himoyalangan fayllarga yozishni to'xtatadi.
// Exit 2 + stderr = amal bloklanadi, sabab Claude'ga ko'rsatiladi.
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

function readInput() {
  try {
    return JSON.parse(readFileSync(0, 'utf8') || '{}');
  } catch {
    return {};
  }
}

function block(reason) {
  process.stderr.write(reason + '\n');
  process.exit(2);
}

const input = readInput();
const projectDir = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
const filePath = input?.tool_input?.file_path || input?.tool_input?.notebook_path || '';
if (!filePath) process.exit(0);

const abs = path.resolve(projectDir, filePath);
const rel = path.relative(projectDir, abs).split(path.sep).join('/');
const base = path.basename(rel);

if (rel.startsWith('..')) {
  block(`Loyiha papkasidan tashqaridagi faylga yozish taqiqlangan: ${filePath}`);
}

if (/^\.env(\..+)?$/.test(base) && base !== '.env.example') {
  block(`${rel} — maxfiy kalitlar fayli. Claude unga yozmaydi; Muzaffar qo'lda to'ldiradi (.env.example'ga qarang).`);
}

if (rel === 'docs/intent.md') {
  block("docs/intent.md direktor tasdiqlagan hujjat. O'zgartirish kerak bo'lsa, Muzaffarga ayting.");
}

if (rel === '.claude/settings.json' || rel.startsWith('.claude/hooks/')) {
  block(`${rel} — himoya sozlamalari. Ularni faqat Muzaffar o'zgartiradi; kerak bo'lsa nima va nega o'zgarishini taklif qiling.`);
}

if (rel.startsWith('supabase/migrations/') && existsSync(abs)) {
  let tracked = false;
  try {
    execFileSync('git', ['ls-files', '--error-unmatch', rel], { cwd: projectDir, stdio: 'ignore' });
    tracked = true;
  } catch {
    tracked = false; // hali commit qilinmagan yangi migratsiya — tahrirlash mumkin
  }
  if (tracked) {
    block(`${rel} allaqachon commit qilingan migratsiya. Uni tahrirlamang: \`supabase migration new <nom>\` bilan yangi migratsiya yozing.`);
  }
}

process.exit(0);
