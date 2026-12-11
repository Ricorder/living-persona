// Вычитка русских текстов на случайно прибившиеся латинские слова и иероглифы.
// Латиница разрешена только из списка терминов (имена команд, файлов, продуктов).
//
// Область — проза и данные (*.md, *.json). В коде латинских идентификаторов больше,
// чем русских слов, поэтому он под этот проверка не попадает: там смотрит ревью.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const ALLOW = new Set(
  [
    'M0',
    'M1',
    'M2',
    'M3',
    'M4',
    'M5',
    'pnpm',
    'install',
    'lint',
    'typecheck',
    'test',
    'build',
    'filter',
    'start',
    'standalone',
    'e2e',
    'db',
    'migrate',
    'dev',
    'next',
    'Next',
    'react',
    'zod',
    'turbo',
    'biome',
    'check',
    'vitest',
    'playwright',
    'chromium',
    'docker',
    'compose',
    'up',
    'exec',
    'pull',
    'run',
    'qwen3',
    'bge',
    'ollama',
    'Ollama',
    'api',
    'speech',
    'chat',
    'history',
    'health',
    'stt',
    'tts',
    'wav',
    'WAV',
    'SSE',
    'SQLite',
    'sqlite',
    'Postgres',
    'Docker',
    'Linux',
    'macOS',
    'UI',
    'HTML',
    'JSON',
    'CSS',
    'SVG',
    'Node',
    'npm',
    'npx',
    'curl',
    'slug',
    'RAG',
    'KV',
    'LLM',
    'Turbopack',
    'Live2D',
    'Piper',
    'auto',
    'replay',
    'fixture',
    'fixtures',
    'corpus',
    'env',
    'PRAGMA',
    'WAL',
    'RIFF',
    'bash',
    'cd',
    'ls',
    'grep',
    'px',
    'ms',
    'pp',
    'utf',
    'rb',
  ].map((word) => word.toLowerCase()),
);

// Только рантаймовые каталоги: packages/*/data — это как раз тексты, которые надо вычитывать.
const SKIP_DIRS = new Set(['node_modules', '.next', '.turbo', '.git', 'models', 'coverage']);
const files = [];

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walk(full);
    else if (/\.(md|json)$/.test(entry)) files.push(full);
  }
}

walk(process.argv[2] ?? '.');

let problems = 0;
for (const file of files) {
  const source = readFileSync(file, 'utf8');
  const lines = source.split('\n');

  lines.forEach((line, index) => {
    if (!/[а-яёА-ЯЁ]/.test(line)) return;
    const stripped = line
      .replace(/`[^`]*`/g, ' ')
      .replace(/\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/^\s*\d+[.)]\s/g, ' ');
    const words = stripped.match(/(?<![A-Za-z0-9_.@:/-])[A-Za-z]{2,}(?![A-Za-z0-9_./-])/g) ?? [];
    const foreign = words.filter((word) => !ALLOW.has(word.toLowerCase()));

    if (foreign.length > 0) {
      problems += 1;
      console.log(`${file}:${index + 1}  ${foreign.join(', ')}  | ${line.trim().slice(0, 70)}`);
    }

    const cjk = line.match(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/g);
    if (cjk) {
      problems += 1;
      console.log(`${file}:${index + 1}  иероглифы: ${cjk.join('')}`);
    }
  });
}

console.log(`\nфайлов: ${files.length}, строк с подозрением: ${problems}`);

// Второй, более надёжный ловитель того же класса ошибок: кириллическое слово,
// в которое вбилась латинская буква-двойник (portрет, настроена, тестa).
// Такое слово невозможно в корректном тексте, поэтому проверка идёт по всем файлам,
// включая код: ошибка там ровно та же.
const LOOKALIKE_FILES = [];
function walkAll(dir) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walkAll(full);
    else if (/\.(md|json|ts|tsx|mjs|css|yml|yaml)$/.test(entry)) LOOKALIKE_FILES.push(full);
  }
}

walkAll(process.argv[2] ?? '.');

const mixed = [];
for (const file of LOOKALIKE_FILES) {
  // Сам скрипт содержит намеренно битые слова — они служат примерами в комментарии.
  if (file.endsWith('scripts/proofread.mjs')) continue;

  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, index) => {
    // Экрани (\\n) и символьные классы регулярок ([a-zа-яё0-9]) дают ложные
    // смешанные слова: «nПРОВАЛ», «zа». Убираем их до разбора на слова.
    const clean = line.replace(/\\[nrtf]/g, ' ').replace(/\[[^\]\n]{1,80}\]/g, ' ');
    const words = clean.match(/[\wЀ-ӿ]+/g) ?? [];
    for (const word of words) {
      if (/[Ѐ-ӿ]/.test(word) && /[a-zA-Z]/.test(word)) mixed.push(`${file}:${index + 1}  ${word}`);
    }
  });
}

console.log(`слов с подмешанной латиницей: ${mixed.length}`);
for (const item of mixed) console.log(`  ${item}`);
process.exit(mixed.length > 0 ? 1 : 0);
