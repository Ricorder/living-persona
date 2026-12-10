// Дымовой тест интерфейса для M0: требует запущенный сервер и установленный chromium.
// Запуск: E2E_BASE_URL=http://127.0.0.1:3000 pnpm --filter web e2e
//
// Тест сознательно идёт по режиму записей (LLM_PROVIDER=replay или auto без модели):
// так проверки не зависят от того, скачана модель или нет, и прогон воспроизводим.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000';
const SLUG = 'leonardo-da-vinci';

// Ожидаемый ответ берётся из того же fixture-файла, что читает сервер: так тест
// сверяет конец с концом (браузер ↔ файл), а не пересказывает данные своими словами.
const corpus = JSON.parse(
  readFileSync(new URL('../src/shared/ai/replay/corpus.json', import.meta.url), 'utf8'),
);
const expectedReply = (corpus[SLUG] ?? corpus.default)[0];

const results = [];
let failures = 0;

function check(name, ok, detail = '') {
  const line = `${ok ? 'OK  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`;
  results.push(line);
  console.log(line);
  if (!ok) failures += 1;
}

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

const consoleErrors = [];
const pageErrors = [];
const apiCalls = [];

page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});
page.on('pageerror', (error) => pageErrors.push(String(error)));
page.on('response', (response) => {
  if (response.url().includes('/api/')) apiCalls.push(`← ${response.status()} ${response.url()}`);
});

async function dumpDiagnostics(label) {
  console.log(`\n=== диагностика: ${label} ===`);
  console.log('сетевые вызовы API:');
  for (const call of apiCalls.slice(-12)) console.log('  ', call);
  console.log('ошибки консоли:', consoleErrors.length ? consoleErrors.slice(0, 6) : 'нет');
  console.log('исключения страницы:', pageErrors.length ? pageErrors.slice(0, 6) : 'нет');
  const bodyText =
    (await page
      .locator('body')
      .innerText()
      .catch(() => '')) ?? '';
  console.log('видимый текст страницы (первые 700 знаков):');
  console.log(bodyText.slice(0, 700));
}

try {
  // --- 1. Каталог ---
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });

  const tiles = await page.locator('a[href^="/chat/"]').count();
  check('каталог: плитки персонажей на месте', tiles >= 8, `найдено ${tiles}`);

  const homeSvgs = await page.locator('svg[role="img"]').count();
  check('каталог: процедурные портреты отрисованы', homeSvgs >= 8, `svg ${homeSvgs}`);

  // --- 2. Экран диалога ---
  // Номер записанной реплики зависит от длины истории, поэтому прогон начинается
  // с чистой переписки: иначе результаты предыдущего запуска сдвинули бы ответ.
  await page.evaluate(
    async (slug) => fetch(`/api/history/${slug}`, { method: 'DELETE' }).then((r) => r.json()),
    SLUG,
  );
  await page.goto(`${BASE}/chat/${SLUG}`, { waitUntil: 'networkidle' });

  check('диалог: узел рта на месте', (await page.locator('[data-part="mouth"]').count()) === 1);
  check(
    'диалог: приветствие персонажа показано',
    (await page.getByText('отложу циркуль', { exact: false }).count()) > 0,
  );
  check('гидрация: поле ввода активно', await page.locator('textarea').isEnabled());
  check(
    'интерфейс: микрофона больше нет',
    (await page.getByRole('button', { name: /говорить голосом/i }).count()) === 0,
  );

  const headSamples = new Set();
  for (let i = 0; i < 18; i += 1) {
    const transform = await page.locator('[data-part="head"]').getAttribute('transform');
    if (transform) headSamples.add(transform);
    await page.waitForTimeout(90);
  }
  check(
    'анимация простоя: цикл requestAnimationFrame двигает голову',
    headSamples.size > 5,
    `различных положений ${headSamples.size} из 18 замеров`,
  );

  // --- 3. Индикатор состояния: какой слой реально отвечает ---
  const headerText = await page.locator('header').first().innerText();
  check(
    'индикатор показывает режим записей, а не выдуманную модель',
    /записанный набор/.test(headerText),
    headerText.replace(/\s+/g, ' ').slice(0, 90),
  );

  // --- 4. Диалог: отправка, состояние ожидания, различимые реплики ---
  await page.locator('textarea').fill('Почему вы не закончили столько своих работ?');
  const sendButton = page.getByRole('button', { name: 'Сказать' });
  check('ввод: кнопка отправки стала активной', await sendButton.isEnabled());
  // Ждать начинаем ДО клика: окно «обдумывает» может закрыться раньше, чем
  // дойдёт очередь вызовов, и тогда проверка была бы гонкой.
  const pendingVisible = page
    .waitForSelector('[role="status"]', { timeout: 8000 })
    .then(() => true)
    .catch(() => false);
  await sendButton.click();

  check('состояние ожидания: «персонаж обдумывает ответ» показано', await pendingVisible);

  let replied = false;
  try {
    await page.waitForFunction(
      () => document.querySelectorAll('div[class*="bubble"]').length >= 3,
      null,
      { timeout: 90_000, polling: 250 },
    );
    replied = true;
  } catch {
    replied = false;
  }
  check('диалог: появился ответ персонажа', replied);

  if (!replied) {
    await dumpDiagnostics('ответ персонажа не появился');
    throw new Error('нет ответа — дальнейшие проверки бессмысленны');
  }

  // Индикатор «обдумывает» снимается на ПЕРВОМ токене, поэтому концом стрима
  // служит мигающий курсор: он рисуется только у хвостового сообщения генерации.
  const streamFinished = await page
    .waitForFunction(
      () =>
        !document.querySelector('[class*="caret"]') && !document.querySelector('[role="status"]'),
      null,
      { timeout: 90_000, polling: 100 },
    )
    .then(() => true)
    .catch(() => false);
  check('стриминг завершился, курсор генерации исчез', streamFinished);

  const rows = await page.locator('div[class*="row"]').all();
  const userRows = await page.locator('div[class*="user"]').count();
  const characterRows = await page.locator('div[class*="character"]').count();
  check(
    'лента: свои и чужие реплики разнесены по разным стилям',
    userRows >= 1 && characterRows >= 2,
    `рядов ${rows.length}, ваших ${userRows}, персонажа ${characterRows}`,
  );

  const replyText = await page
    .locator('div[class*="character"] div[class*="bubble"]')
    .last()
    .innerText();
  check(
    'ответ в точности равен записанной реплике (склейка кусков не теряет текст)',
    replyText === expectedReply,
    `получено ${replyText.length} зн. из ${expectedReply.length}`,
  );

  // --- 5. История переживает перезагрузку ---
  // Ответ пишется в базу по событию done, поэтому сначала добиваемся строк в API.
  let stored = 0;
  for (let attempt = 0; attempt < 25 && stored < 2; attempt += 1) {
    stored = await page.evaluate(
      async (slug) => (await (await fetch(`/api/history/${slug}`)).json()).messages.length,
      SLUG,
    );
    if (stored < 2) await page.waitForTimeout(200);
  }
  check('история: оба сообщения записаны в базу', stored === 2, `строк ${stored}`);

  await page.reload({ waitUntil: 'networkidle' });
  const bubblesAfterReload = await page.locator('div[class*="bubble"]').count();
  check(
    'история: переписка восстановилась после перезагрузки страницы',
    bubblesAfterReload >= 3,
    `пузырей ${bubblesAfterReload}`,
  );
  check(
    'история: ответ персонажа тот же, что и до перезагрузки',
    (await page.locator('div[class*="character"] div[class*="bubble"]').last().innerText()) ===
      replyText,
  );

  // --- 6. Ошибка не остаётся незамеченной ---
  const badRequest = await page.evaluate(async () => {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ characterSlug: 'leonardo-da-vinci', messages: [] }),
    });
    return { status: response.status, body: await response.json() };
  });
  check(
    'ошибка: пустой запрос даёт 400 с внятным текстом',
    badRequest.status === 400 && typeof badRequest.body.error === 'string',
    `${badRequest.status} · ${String(badRequest.body.error).slice(0, 60)}`,
  );

  const missingCharacter = await page.evaluate(async () => {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        characterSlug: 'kogo-net-takogo',
        messages: [{ role: 'user', content: 'привет' }],
      }),
    });
    return response.status;
  });
  check('ошибка: неизвестный персонаж даёт 404', missingCharacter === 404, `${missingCharacter}`);

  // --- 7. «Начать заново» чистит историю ---
  await page.getByRole('button', { name: 'Начать заново' }).click();
  await page.waitForTimeout(600);
  const afterClear = await page.locator('div[class*="bubble"]').count();
  check('сброс: остались только приветствие', afterClear === 1, `пузырей ${afterClear}`);

  const historyAfterClear = await page.evaluate(async (slug) => {
    const response = await fetch(`/api/history/${slug}`);
    return (await response.json()).messages.length;
  }, SLUG);
  check('сброс: база тоже очищена', historyAfterClear === 0, `строк ${historyAfterClear}`);

  // --- 8. Узкий экран ---
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  check('узкий экран 390px: горизонтального переполнения нет', overflow <= 1, `${overflow} px`);

  const narrowInput = await page.locator('textarea').isVisible();
  check('узкий экран 390px: поле ввода доступно', narrowInput);

  const narrowAvatar = await page.locator('[data-part="mouth"]').isVisible();
  check('узкий экран 390px: портрет остаётся видимым', narrowAvatar);

  // --- 9. Широкий экран: ничего не расплющило ---
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.waitForTimeout(300);
  const wideOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  check(
    'широкий экран 1920px: горизонтального переполнения нет',
    wideOverflow <= 1,
    `${wideOverflow} px`,
  );

  // --- 10. Чистота консоли ---
  // Сам тест намеренно вызывает 400 и 404, чтобы проверить обработку ошибок.
  // Браузеры пишут такие ответы в консоль — их надо отличать от ошибок приложения.
  const appErrors = consoleErrors.filter((text) => !/Failed to load resource/.test(text));
  const resourceErrors = consoleErrors.filter((text) => /Failed to load resource/.test(text));

  check(
    'консоль браузера без ошибок приложения',
    appErrors.length === 0,
    appErrors.slice(0, 3).join(' | '),
  );
  check(
    'ресурсные ошибки в консоли — только намеренные пробы 400/404',
    resourceErrors.length === 2 && resourceErrors.every((text) => /status of 40[04]/.test(text)),
    `${resourceErrors.length} шт: ${resourceErrors.map((text) => text.slice(-12)).join(' | ')}`,
  );
  check('исключений страницы нет', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
} catch (error) {
  console.log(`\nПРОВАЛ прогона: ${error instanceof Error ? error.message : String(error)}`);
  await dumpDiagnostics('исключение в тесте');
  failures += 1;
} finally {
  await browser.close();
}

console.log(
  `\n${results.filter((line) => line.startsWith('OK')).length} проверок прошло, ${failures} провалено`,
);
process.exit(failures === 0 ? 0 : 1);
