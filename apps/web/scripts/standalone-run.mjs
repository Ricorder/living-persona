// Проверка «как в контейнере» без Docker: собирает standalone-раскладку и запускает
// тот же server.js, который стартует образом (CMD ["node", "apps/web/server.js"]).
// Статика в standalone не попадает сама — её копирует и Dockerfile, и этот скрипт.

import { spawn } from 'node:child_process';
import { cpSync, existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(here, '..');
const nextDir = path.join(webDir, '.next');
const standaloneDir = path.join(nextDir, 'standalone');
const standaloneWeb = path.join(standaloneDir, 'apps', 'web');

if (!existsSync(path.join(standaloneWeb, 'server.js'))) {
  console.error(`нет сборки: ${standaloneWeb}/server.js — сначала pnpm --filter web build`);
  process.exit(1);
}

for (const [from, to] of [
  [path.join(nextDir, 'static'), path.join(standaloneWeb, '.next', 'static')],
  [path.join(webDir, 'public'), path.join(standaloneWeb, 'public')],
]) {
  if (!existsSync(from)) continue;
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true });
  console.log(`скопирую ${path.relative(webDir, from)} → ${path.relative(webDir, to)}`);
}

const port = process.env.PORT ?? '3000';
const child = spawn(process.execPath, ['server.js'], {
  cwd: standaloneWeb,
  stdio: 'inherit',
  env: { ...process.env, PORT: port, HOSTNAME: process.env.HOSTNAME ?? '127.0.0.1' },
});

child.on('exit', (code) => process.exit(code ?? 0));
