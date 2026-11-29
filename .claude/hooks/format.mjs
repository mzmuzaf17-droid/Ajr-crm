// PostToolUse (Edit|Write): o'zgargan faylni Prettier bilan formatlaydi.
// Hech qachon bloklamaydi: Prettier hali o'rnatilmagan bo'lsa jim chiqadi.
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

let input = {};
try {
  input = JSON.parse(readFileSync(0, 'utf8') || '{}');
} catch {
  process.exit(0);
}

const projectDir = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
const filePath = input?.tool_input?.file_path;
if (!filePath) process.exit(0);

const abs = path.resolve(projectDir, filePath);
if (!/\.(ts|tsx|js|jsx|mjs|cjs|json|css)$/i.test(abs)) process.exit(0);
if (abs.includes(`${path.sep}node_modules${path.sep}`)) process.exit(0);

const prettierCli = path.join(projectDir, 'node_modules', 'prettier', 'bin', 'prettier.cjs');
if (!existsSync(prettierCli) || !existsSync(abs)) process.exit(0);

spawnSync(process.execPath, [prettierCli, '--write', '--log-level', 'warn', abs], {
  cwd: projectDir,
  stdio: 'ignore',
  timeout: 50000,
});

process.exit(0);
