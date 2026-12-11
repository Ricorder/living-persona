// Скриншоты для сдачи. Требует запущенный сервер на BASE (по умолчанию 3121).
// Запуск: node scripts/screenshots.mjs [BASE_URL]
// Кладёт PNG в docs/screenshots/.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE = process.argv[2] ?? 'http://127.0.0.1:3121';
const ERROR_BASE = process.argv[3] ?? '';
const SLUG = 'gleb-dorohov';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(here, '..', '..', '..', 'docs', 'screenshots');
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

async function shot(page, name, options = {}) {
  const file = path.join(outDir, `${name}.png`);
  await page.screenshot({ path: file, ...options });
  console.log('снимок:', path.relative(path.resolve(here, '..'), file));
}

async function send(page, text, waitDone = true) {
  await page.locator('textarea').fill(text);
  await page.getByRole('button', { name: 'Сказать' }).click();
  if (!waitDone) return;

  await page.waitForTimeout(600);
  for (let stable = 0, previous = null, attempt = 0; attempt < 140 && stable < 3; attempt += 1) {
    const current = await page
      .locator('div[class*="character"] div[class*="bubble"]')
      .last()
      .textContent();
    stable = current === previous ? stable + 1 : 0;
    previous = current;
    await page.waitForTimeout(200);
  }
}

// --- 1. Каталог ---
const wide = await browser.newPage({
  viewport: { width: 1600, height: 1000 },
  deviceScaleFactor: 2,
});
await wide.goto(`${BASE}/`, { waitUntil: 'networkidle' });
await shot(wide, '01-catalog');

// --- 2. Экран диалога с развёрнутой беседой ---
await wide.goto(`${BASE}/chat/${SLUG}`, { waitUntil: 'networkidle' });
await send(
  wide,
  'Привет! Меня зовут Ирина, я живу в Самаре и работаю логопедом. Расскажи, чем занят сегодня.',
);
await send(wide, 'Что у тебя в городе происходит? Видел что-нибудь в новостях?');
await wide
  .locator('div[class*="conversation"]')
  .scrollIntoViewIfNeeded()
  .catch(() => undefined);
await shot(wide, '02-chat-wide');

// --- 3. Панель состояния крупно ---
const panel = wide.locator('aside[class*="stateColumn"]');
if ((await panel.count()) > 0) {
  await panel.scrollIntoViewIfNeeded();
  await shot(wide, '03-state-panel', { clip: await panel.boundingBox() });
}

// --- 4. Лента новостей крупно ---
const news = wide.locator('section[aria-label^="Новости"]');
if ((await news.count()) > 0) {
  await shot(wide, '04-news', { clip: await news.boundingBox() });
}

// --- 5. Состояние ожидания ответа ---
await send(wide, 'Расскажи про лестницу, которую ты нашёл под обшивкой.', false);
await wide.waitForSelector('[role="status"]', { timeout: 15_000 }).catch(() => undefined);
await shot(wide, '05-waiting');
await wide.waitForTimeout(300);
await wide
  .getByRole('button', { name: 'Стоп' })
  .click()
  .catch(() => undefined);

// --- 6. Обратная связь: до и после ---
await wide.waitForTimeout(1500);
await wide.getByRole('button', { name: 'короче' }).click();
await wide.getByRole('button', { name: 'реже сам' }).click();
await wide.waitForTimeout(700);
await shot(wide, '06-adaptation');

// --- 7. Узкий экран ---
const narrow = await browser.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
});
await narrow.goto(`${BASE}/chat/${SLUG}`, { waitUntil: 'networkidle' });
await narrow.waitForTimeout(1200);
await shot(narrow, '07-chat-narrow');
await narrow.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await narrow.waitForTimeout(400);
await shot(narrow, '08-chat-narrow-scrolled');

// --- 8. Ошибка: сервер моделей недоступен ---
if (ERROR_BASE) {
  const errorPage = await browser.newPage({
    viewport: { width: 1600, height: 1000 },
    deviceScaleFactor: 2,
  });
  await errorPage.goto(`${ERROR_BASE}/chat/${SLUG}`, { waitUntil: 'networkidle' });
  await errorPage.waitForTimeout(1500);
  await send(errorPage, 'Ты здесь?', false);
  await errorPage
    .waitForSelector('div[class*="banner"]', { timeout: 30_000 })
    .catch(() => undefined);
  await errorPage.waitForTimeout(600);
  await shot(errorPage, '09-error');
  await errorPage.close();
}

await browser.close();
console.log('готово:', outDir);
