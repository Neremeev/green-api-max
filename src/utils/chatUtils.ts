const DAY_MS = 86_400_000;

/** Оставляет только цифры и приводит российский номер к виду 7XXXXXXXXXX. */
export function normalizePhone(raw: string): string {
  let phone = raw.replace(/\D/g, '');

  if (phone.startsWith('8') && phone.length === 11) {
    phone = '7' + phone.slice(1);
  }
  if (phone.length === 10) {
    phone = '7' + phone;
  }

  return phone;
}

/** Маска «+7 (900) 123-45-67» для поля ввода — и для показа номера в списке. */
export function formatPhoneMask(value: string): string {
  const digits = value.replace(/\D/g, '');

  let body = digits.startsWith('7') || digits.startsWith('8') ? digits.slice(1) : digits;
  if (body.length > 10) body = body.slice(0, 10);

  const parts: string[] = [];
  if (body.length > 0) parts.push(body.slice(0, 3));
  if (body.length > 3) parts.push(body.slice(3, 6));
  if (body.length > 6) parts.push(body.slice(6, 8));
  if (body.length > 8) parts.push(body.slice(8, 10));

  let result = '+7';
  if (parts[0]) result += ` (${parts[0]}`;
  if (parts[1]) result += `) ${parts[1]}`;
  if (parts[2]) result += `-${parts[2]}`;
  if (parts[3]) result += `-${parts[3]}`;

  return result;
}

function startOfDay(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function isSameDay(a: number, b: number): boolean {
  return startOfDay(a) === startOfDay(b);
}

/** «14:10» — время сообщения в ленте. */
export function formatTime(timestamp: number): string {
  const d = new Date(timestamp);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/** Время последнего сообщения в списке чатов: сегодня — «14:10», иначе «17 дек.». */
export function formatListTime(timestamp: number, now = Date.now()): string {
  if (isSameDay(timestamp, now)) return formatTime(timestamp);

  const d = new Date(timestamp);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return d.toLocaleDateString('ru-RU', sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'numeric', year: 'numeric' });
}

/** Разделитель между днями в ленте: «Сегодня», «Вчера», «17 декабря». */
export function formatDayLabel(timestamp: number, now = Date.now()): string {
  const daysAgo = Math.round((startOfDay(now) - startOfDay(timestamp)) / DAY_MS);
  if (daysAgo === 0) return 'Сегодня';
  if (daysAgo === 1) return 'Вчера';

  const d = new Date(timestamp);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return d.toLocaleDateString('ru-RU', sameYear ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' });
}

export interface TextFragment {
  text: string;
  match: boolean;
}

/** Делит текст на куски «совпало / не совпало» для подсветки поиска. null — запроса нет. */
export function highlight(text: string, query: string): TextFragment[] | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;

  const lower = text.toLowerCase();
  const result: TextFragment[] = [];
  let i = 0;

  while (i < text.length) {
    const idx = lower.indexOf(q, i);
    if (idx === -1) {
      result.push({ text: text.slice(i), match: false });
      break;
    }
    if (idx > i) {
      result.push({ text: text.slice(i, idx), match: false });
    }
    result.push({ text: text.slice(idx, idx + q.length), match: true });
    i = idx + q.length;
  }

  return result.length > 0 ? result : null;
}

export interface TextToken {
  text: string;
  /** Адрес из текста сообщения — показываем ссылкой. */
  href?: string;
}

const URL_PATTERN = /https?:\/\/[^\s<>"']+|www\.[^\s<>"']+/gi;

/** Находит адреса в тексте сообщения. */
export function linkify(text: string): TextToken[] {
  const tokens: TextToken[] = [];
  let cursor = 0;

  for (const match of text.matchAll(URL_PATTERN)) {
    const raw = match[0];
    const url = raw.replace(/[.,;:!?)\]]+$/, '');
    const start = match.index ?? 0;

    if (start > cursor) tokens.push({ text: text.slice(cursor, start) });
    tokens.push({ text: url, href: url.startsWith('www.') ? `https://${url}` : url });
    cursor = start + url.length;
  }
  if (cursor < text.length) tokens.push({ text: text.slice(cursor) });

  return tokens;
}
