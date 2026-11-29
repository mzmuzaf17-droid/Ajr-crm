// PreToolUse (Bash|PowerShell): xavfli buyruqlarni to'xtatadi.
// permissions.deny bilan birga ishlaydi; bu yerda murakkabroq naqshlar tekshiriladi.
import { readFileSync } from 'node:fs';

function readInput() {
  try {
    return JSON.parse(readFileSync(0, 'utf8') || '{}');
  } catch {
    return {};
  }
}

function block(reason) {
  process.stderr.write(`Bloklandi: ${reason}\n`);
  process.exit(2);
}

const input = readInput();
const cmd = String(input?.tool_input?.command || '');
if (!cmd) process.exit(0);

// .env, .env.local, .env.production ... (lekin .env.example emas)
function touchesSecretEnv(text) {
  const re = /(?:^|[\s'"=\/\\(])\.env((?:\.[A-Za-z0-9_-]+)*)(?=$|[\s'";|&<>)])/g;
  for (const m of text.matchAll(re)) {
    if (m[1] !== '.example') return true;
  }
  return false;
}

const rules = [
  [/\bsupabase\s+(db\s+push|link)\b/i, "Bulutdagi bazaga qo'llash (db push / link) faqat Muzaffar qo'lda qiladi."],
  [/\bgit\s+push\b[^\n]*\s(--force(-with-lease)?|-f)\b/i, 'Majburiy push taqiqlangan.'],
  [/\bgit\s+reset\s+--hard\b/i, "`git reset --hard` taqiqlangan — saqlanmagan ish yo'qoladi."],
  [/\bgit\s+clean\s+-[a-z]*f/i, "`git clean -f` taqiqlangan — fayllar qaytarib bo'lmas o'chadi."],
  [/--no-verify\b/i, "Tekshiruvlarni chetlab o'tish (--no-verify) taqiqlangan."],
  [/\bvercel\b[^\n]*--prod\b/i, 'Production deploy faqat Muzaffar qiladi.'],
  [/\b(printenv|env\s*$|Get-ChildItem\s+env:|gci\s+env:|dir\s+env:)/i, "Muhit o'zgaruvchilarini chop etish taqiqlangan (kalitlar oshkor bo'ladi)."],
  [/\brm\s+-[a-z]*r[a-z]*\s+(\/|~|\*|\.)(\s|$)/i, "Xavfli o'chirish buyrug'i."],
  [/\bRemove-Item\b[^\n]*-Recurse[^\n]*\s([A-Za-z]:\\?|\\|~|\*|\.)\s*$/i, "Xavfli o'chirish buyrug'i."],
  [/\b(drop\s+database|drop\s+schema\s+public)\b/i, "Bazani yoki sxemani butunlay o'chirish taqiqlangan."],
];

for (const [re, reason] of rules) {
  if (re.test(cmd)) block(reason);
}

if (touchesSecretEnv(cmd)) {
  block(".env fayllari bilan ishlash taqiqlangan (.env.example bundan mustasno). Kerakli o'zgaruvchini Muzaffardan so'rang.");
}

process.exit(0);
