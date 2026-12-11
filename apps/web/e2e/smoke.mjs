// Дымовой тест интерфейса. Требует запущенный сервер и установленный chromium.
// Запуск: E2E_BASE_URL=http://127.0.0.1:3000 pnpm --filter web e2e
//
// Тест идёт по режиму записей (LLM_PROVIDER=replay или auto без модели): ответы
// детерминированы, а вся остальная логика — настроение, память, истории,
// адаптация, новости — исполняется по-настоящему.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000';
const SLUG = 'gleb-dorohov';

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

async function api(path, init) {
  const response = await fetch(`${BASE}${path}`, init);
  const body = await response.json().catch(() => null);
  return { status: response.status, body };
}

// Ждать конца стрима по «нет курсора» нельзя: сразу после клика курсора ещё нет,
// и условие выполняется мгновенно, поэтому тест читал ответ на полуслове.
// Ждём появления ответного пузыря, а потом — стабильности его текста.
async function send(page, text) {
  const bubblesBefore = await page.locator('div[class*="bubble"]').count();

  await page.locator('textarea').fill(text);
  await page.getByRole('button', { name: 'Сказать' }).click();

  await page
    .waitForFunction(
      (before) => document.querySelectorAll('div[class*="bubble"]').length > before,
      bubblesBefore,
      { timeout: 90_000, polling: 100 },
    )
    .catch(() => undefined);

  let previous = null;
  let stable = 0;
  for (let attempt = 0; attempt < 120 && stable < 3; attempt += 1) {
    const current = await page
      .locator('div[class*="character"] div[class*="bubble"]')
      .last()
      .textContent()
      .catch(() => '');
    stable = current === previous ? stable + 1 : 0;
    previous = current;
    await page.waitForTimeout(150);
  }
}

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });

const consoleErrors = [];
const pageErrors = [];

page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});
page.on('pageerror', (error) => pageErrors.push(String(error)));

async function dumpDiagnostics(label) {
  console.log(`\n=== диагностика: ${label} ===`);
  console.log('ошибки консоли:', consoleErrors.length ? consoleErrors.slice(0, 6) : 'нет');
  console.log('исключения страницы:', pageErrors.length ? pageErrors.slice(0, 6) : 'нет');
  const bodyText =
    (await page
      .locator('body')
      .textContent()
      .catch(() => '')) ?? '';
  console.log('видимый текст (первые 700 знаков):');
  console.log(bodyText.slice(0, 700));
}

try {
  // --- 1. Каталог ---
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  check('каталог: персонаж на месте', (await page.locator('a[href^="/chat/"]').count()) === 1);
  check('каталог: портрет процедурный', (await page.locator('svg[role="img"]').count()) === 1);
  check(
    'каталог: виден город и занятие',
    (await page.getByText('Нижний Новгород').first().isVisible()) &&
      (await page.getByText('реставратор').first().isVisible()),
  );
  check(
    'каталог: помечен как вымышленный',
    (await page.getByText('вымышленный персонаж').count()) > 0,
  );

  // --- 2. Экран диалога ---
  // Сброс обязан пройти без ошибок: именно на нём ловятся опечатки в SQL.
  const resetResult = await api(`/api/reset/${SLUG}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ what: 'all' }),
  });
  check(
    'сброс всего состояния проходит без ошибки',
    resetResult.status === 200 &&
      Array.isArray(resetResult.body?.done) &&
      resetResult.body.done.length >= 3,
    `${resetResult.status} · ${JSON.stringify(resetResult.body?.error ?? resetResult.body?.done)}`,
  );
  await page.goto(`${BASE}/chat/${SLUG}`, { waitUntil: 'networkidle' });

  check('диалог: узел рта на месте', (await page.locator('[data-part="mouth"]').count()) === 1);
  check('диалог: приветствие показано', (await page.getByText('руки в шеллаке').count()) > 0);
  check('гидрация: поле ввода активно', await page.locator('textarea').isEnabled());
  check(
    'диалог: микрофона нет',
    (await page.getByRole('button', { name: /говорить голосом/i }).count()) === 0,
  );
  check(
    'диалог: показаны возраст и город',
    (await page.locator('text=/46 лет · Нижний Новгород/').count()) > 0,
  );

  const headSamples = new Set();
  for (let index = 0; index < 18; index += 1) {
    const transform = await page.locator('[data-part="head"]').getAttribute('transform');
    if (transform) headSamples.add(transform);
    await page.waitForTimeout(90);
  }
  check(
    'анимация простоя двигает голову',
    headSamples.size > 5,
    `${headSamples.size} из 18 замеров`,
  );

  // --- 3. Индикатор режима ---
  const headerText = (await page.locator('header').first().textContent()) ?? '';
  check(
    'индикатор показывает режим записей, а не выдуманную модель',
    /записанный набор/.test(headerText),
    headerText.replace(/\s+/g, ' ').slice(0, 80),
  );

  // --- 4. Настроение показывается с причиной ---
  const stateBefore = await api(`/api/state/${SLUG}`);
  check(
    'настроение читается числом и причиной',
    typeof stateBefore.body.mood?.valence === 'number' && stateBefore.body.mood.cause.length > 3,
    `${stateBefore.body.mood?.label} · ${stateBefore.body.mood?.valence} · ${stateBefore.body.mood?.cause}`,
  );
  check('настроение видно в интерфейсе', (await page.locator('text=/Причина:/').count()) > 0);

  // --- 5. Новости с источником ---
  const newsBlock = page.locator('section[aria-label^="Новости"]');
  check('новости: блок на экране', (await newsBlock.count()) === 1);
  const newsLinks = newsBlock.locator('a[href^="http"]');
  const linksCount = await newsLinks.count();
  check('новости: есть ссылка на источник', linksCount > 0, `${linksCount} ссылок`);
  const firstNewsHref = await newsLinks.first().getAttribute('href');
  check(
    'новости: ссылка ведёт наружу',
    /^https?:\/\//.test(firstNewsHref ?? ''),
    String(firstNewsHref).slice(0, 46),
  );
  check(
    'новости: происхождение подписано',
    (await newsBlock.locator('text=/из ленты|из кэша|пример данных/').count()) > 0,
  );
  const newsText = (await newsBlock.textContent()) ?? '';
  check(
    'новости: назван источник и давность',
    /(Прогород|РИА Новости|ТАСС|Газета)/.test(newsText) &&
      /(ч назад|только что|дн\. назад)/.test(newsText),
    newsText.replace(/\s+/g, ' ').slice(0, 90),
  );

  // --- 6. Отправка: тёплая реплика двигает настроение ---
  const pendingVisible = page
    .waitForSelector('[role="status"]', { timeout: 8000 })
    .then(() => true)
    .catch(() => false);
  await send(page, 'Спасибо, отлично, что ты здесь! Расскажи, как день прошёл?');
  check('состояние ожидания: «обдумывает ответ» показано', await pendingVisible);

  const replyText = await page
    .locator('div[class*="character"] div[class*="bubble"]')
    .last()
    .textContent();
  check(
    'ответ совпадает с записанной репликой целиком',
    (replyText ?? '').trim() === expectedReply.trim(),
    `${(replyText ?? '').length} зн. из ${expectedReply.length}`,
  );

  const stateAfter = await api(`/api/state/${SLUG}`);
  check(
    'тёплая реплика подняла тон настроения',
    stateAfter.body.mood.valence > stateBefore.body.mood.valence,
    `${stateBefore.body.mood.valence} → ${stateAfter.body.mood.valence}`,
  );
  check(
    'журнал настроения фиксирует причину из разговора',
    stateAfter.body.moodEvents.length > 0 &&
      stateAfter.body.moodEvents[0].source === 'conversation',
    stateAfter.body.moodEvents[0]?.title,
  );
  check(
    'прочитанные сигналы показаны пользователю',
    (await page.locator('text=/Прочитано в вашей реплике/').count()) > 0,
  );

  // --- 7. Память о собеседнике ---
  await send(page, 'Меня зовут Ирина, я живу в Самаре и люблю ходить в походы.');
  const stateWithMemory = await api(`/api/state/${SLUG}`);
  check(
    'память: сведения о собеседнике сохранены',
    stateWithMemory.body.memory.facts >= 2,
    `фактов ${stateWithMemory.body.memory.facts}`,
  );

  // --- 8. История переживает перезагрузку ---
  await page.reload({ waitUntil: 'networkidle' });
  const bubblesAfterReload = await page.locator('div[class*="bubble"]').count();
  check(
    'история: переписка восстановилась после перезагрузки',
    bubblesAfterReload >= 5,
    `пузырей ${bubblesAfterReload}`,
  );

  // --- 9. История персонажа развивается МЕЖДУ разговорами ---
  // Копим реплики в текущей встрече, затем закрываем её кнопкой «Начать заново»:
  // развитие истории срабатывает на новой встрече, а не на каждом сообщении.
  for (let index = 0; index < 3; index += 1) {
    await send(page, `Расскажи, как дела на объекте. Вопрос ${index + 1}`);
  }

  const storiesInSession = (await api(`/api/state/${SLUG}`)).body.stories;
  check(
    'истории: внутри одного разговора линия не скачет',
    storiesInSession.every((arc) => arc.stage === 'seed'),
    storiesInSession.map((arc) => `${arc.title}=${arc.stage}`).join(', '),
  );

  await page.getByRole('button', { name: 'Начать заново' }).click();
  await page.waitForTimeout(800);
  await send(page, 'Привет снова. Что у тебя произошло, пока меня не было?');

  const stateStories = await api(`/api/state/${SLUG}`);
  const advanced = stateStories.body.stories.filter((arc) => arc.stage !== 'seed');
  check(
    'истории: на новой встрече линия продвинулась',
    advanced.length > 0,
    `продвинулось ${advanced.length}`,
  );
  const eventMarks = await page.locator('[class*="event"]').count();
  check('истории: отметка о развитии видна в ленте', eventMarks > 0, `${eventMarks} отметок`);

  // --- 10. Обратная связь меняет стиль ---
  const paramsBefore = (await api(`/api/state/${SLUG}`)).body.params;
  await page.getByRole('button', { name: 'короче' }).click();
  await page.waitForTimeout(500);
  const paramsAfterShort = (await api(`/api/state/${SLUG}`)).body.params;
  check(
    'обратная связь: «короче» уменьшает длину ответа',
    paramsAfterShort.verbosity < paramsBefore.verbosity,
    `${paramsBefore.verbosity.toFixed(2)} → ${paramsAfterShort.verbosity.toFixed(2)}`,
  );
  check(
    'обратная связь: характер при этом не тронут',
    paramsAfterShort.initiative === paramsBefore.initiative &&
      paramsAfterShort.warmth === paramsBefore.warmth,
  );

  await page.getByRole('button', { name: 'реже сам' }).click();
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'теплее' }).click();
  await page.waitForTimeout(300);

  const adaptation = (await api(`/api/state/${SLUG}`)).body.adaptation;
  check(
    'журнал адаптации фиксирует каждый сигнал',
    adaptation.length >= 3,
    `${adaptation.length} записей`,
  );

  for (let index = 0; index < 12; index += 1) {
    await page.getByRole('button', { name: 'короче' }).click();
    await page.waitForTimeout(60);
  }
  const paramsClamped = (await api(`/api/state/${SLUG}`)).body.params;
  check(
    'адаптация упирается в границу и не обнуляет стиль',
    paramsClamped.verbosity > 0.05,
    `длина ${paramsClamped.verbosity.toFixed(2)}`,
  );

  // --- 11. Сброс адаптации ---
  await page.getByRole('button', { name: 'стиль' }).click();
  await page.waitForTimeout(500);
  const paramsReset = (await api(`/api/state/${SLUG}`)).body.params;
  check(
    'сброс возвращает значения из карточки',
    Math.abs(paramsReset.verbosity - 0.5) < 0.01 && Math.abs(paramsReset.initiative - 0.55) < 0.01,
    `длина ${paramsReset.verbosity}, инициатива ${paramsReset.initiative}`,
  );

  // --- 12. Ошибки ---
  const badRequest = await page.evaluate(async (slug) => {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ personaSlug: slug, message: '   ' }),
    });
    return { status: response.status, body: await response.json() };
  }, SLUG);
  check(
    'ошибка: пустое сообщение даёт 400',
    badRequest.status === 400,
    String(badRequest.body?.error),
  );

  const missingPersona = await page.evaluate(async () => {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ personaSlug: 'kogo-net-takogo', message: 'привет' }),
    });
    return { status: response.status };
  });
  check(
    'ошибка: неизвестный персонаж даёт 404',
    missingPersona.status === 404,
    `${missingPersona.status}`,
  );

  // --- 13. Адаптивная вёрстка ---
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  const narrowOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  check('узкий экран 390px: переполнения нет', narrowOverflow <= 1, `${narrowOverflow} px`);
  check('узкий экран 390px: поле ввода доступно', await page.locator('textarea').isVisible());
  check('узкий экран 390px: портрет виден', await page.locator('[data-part="mouth"]').isVisible());
  check(
    'узкий экран 390px: панель состояния доступна',
    await page.getByRole('button', { name: 'короче' }).isVisible(),
  );

  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.waitForTimeout(300);
  const wideOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  check('широкий экран 1920px: переполнения нет', wideOverflow <= 1, `${wideOverflow} px`);

  // --- 14. Консоль ---
  const appErrors = consoleErrors.filter((text) => !/Failed to load resource/.test(text));
  const resourceErrors = consoleErrors.filter((text) => /Failed to load resource/.test(text));
  check('консоль без ошибок приложения', appErrors.length === 0, appErrors.slice(0, 3).join(' | '));
  check(
    'ресурсные ошибки — только намеренные пробы 400/404',
    resourceErrors.length === 2 && resourceErrors.every((text) => /status of 40[04]/.test(text)),
    `${resourceErrors.length} шт`,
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
