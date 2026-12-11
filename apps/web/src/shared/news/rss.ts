export interface RssItem {
  title: string;
  link: string;
  publishedAt: string;
  sourceTitle: string;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 16)),
    )
    .replace(/&nbsp;/g, ' ')
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/&amp;/g, '&');
}

function clean(text: string): string {
  return decodeEntities(
    text
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim(),
  );
}

function field(block: string, tag: string): string {
  const match = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i').exec(block);
  return match ? clean(match[1] ?? '') : '';
}

/**
 * Минимальный разбор RSS 2.0. Полноценный XML-парсер сюда не просится: нужны
 * только title/link/pubDate у item, а внешний пакет ради трёх регулярок — лишний
 * код в образе и лишняя зависимость в проверке.
 */
export function parseRss(xml: string, sourceTitle: string): RssItem[] {
  const blocks = xml.match(/<item[\s\S]*?<\/item>/gi) ?? [];
  const items: RssItem[] = [];

  for (const block of blocks) {
    const title = field(block, 'title');
    const link = field(block, 'link');
    const rawDate = field(block, 'pubDate') || field(block, 'dc:date') || field(block, 'date');
    if (title.length === 0 || link.length === 0) continue;

    const parsed = Date.parse(rawDate);
    items.push({
      title,
      link,
      publishedAt: Number.isNaN(parsed) ? new Date().toISOString() : new Date(parsed).toISOString(),
      sourceTitle,
    });
  }

  return items;
}

/** Ленты отдают и utf-8, и windows-1251: кодировку берём из объявления в начале документа. */
export function decodeFeed(bytes: Uint8Array, contentType: string | null): string {
  const fromHeader = /charset=([\w-]+)/i.exec(contentType ?? '')?.[1];
  const head = new TextDecoder('windows-1251').decode(bytes.slice(0, 200));
  const fromXml = /encoding=["']?([\w-]+)/i.exec(head)?.[1];
  const label = (fromHeader ?? fromXml ?? 'utf-8').toLowerCase();

  const wanted = label === 'cp1251' || label === 'windows-1251' ? 'windows-1251' : 'utf-8';
  try {
    return new TextDecoder(wanted).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

/** Городские ленты идут вперемешку с федеральной выдачей: отбираем то, где упомянут город или область. */
export function mentionsPlace(text: string, placeNames: readonly string[]): boolean {
  const lower = text.toLowerCase();
  return placeNames.some((name) => name.length > 3 && lower.includes(name.toLowerCase()));
}
