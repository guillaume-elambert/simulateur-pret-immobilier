// PostToolUse hook : formate avec Prettier le fichier que Claude vient d'écrire.
// Silencieux et sans effet tant que le projet n'a pas installé Prettier.
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, extname } from 'node:path';

try {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  const file = input?.tool_input?.file_path;
  const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
  const exts = new Set(['.ts', '.tsx', '.js', '.mjs', '.json', '.css', '.svelte']);
  const prettier = join(root, 'node_modules', '.bin', 'prettier');
  if (file && exts.has(extname(file)) && existsSync(file) && existsSync(prettier)) {
    spawnSync(prettier, ['--write', file], { stdio: 'ignore' });
  }
} catch {
  // ne jamais bloquer l'agent
}
process.exit(0);
