import { describe, expect, it } from 'vitest';
import { formatDayLabel, formatListTime, formatPhoneMask, formatTime, highlight, linkify, normalizePhone } from './chatUtils';

describe('normalizePhone', () => {
  it.each([
    ['+7 (927) 979-11-16', '79279791116'],
    ['89279791116', '79279791116'],
    ['9279791116', '79279791116'],
    ['  7 927 979 11 16 ', '79279791116'],
    ['', ''],
  ])('%s → %s', (raw, expected) => {
    expect(normalizePhone(raw)).toBe(expected);
  });
});

describe('formatPhoneMask', () => {
  it('дописывает маску по мере набора', () => {
    expect(formatPhoneMask('')).toBe('+7');
    expect(formatPhoneMask('9')).toBe('+7 (9');
    expect(formatPhoneMask('927')).toBe('+7 (927');
    expect(formatPhoneMask('9279')).toBe('+7 (927) 9');
    expect(formatPhoneMask('79279791')).toBe('+7 (927) 979-1');
    expect(formatPhoneMask('79279791116')).toBe('+7 (927) 979-11-16');
  });

  it('восьмёрку в начале превращает в семёрку', () => {
    expect(formatPhoneMask('89279791116')).toBe('+7 (927) 979-11-16');
  });

  it('не даёт ввести больше десяти цифр после кода страны', () => {
    expect(formatPhoneMask('792797911169999')).toBe('+7 (927) 979-11-16');
  });
});

describe('highlight', () => {
  it('без запроса не делит текст', () => {
    expect(highlight('Привет, Николай', '  ')).toBeNull();
  });

  it('подсвечивает все совпадения без учёта регистра', () => {
    expect(highlight('При привет, ПРИвет', 'привет')).toEqual([
      { text: 'При ', match: false },
      { text: 'привет', match: true },
      { text: ', ', match: false },
      { text: 'ПРИвет', match: true },
    ]);
  });

  it('текст без совпадений остаётся целым', () => {
    expect(highlight('Привет', 'пока')).toEqual([{ text: 'Привет', match: false }]);
  });
});

describe('linkify', () => {
  it('находит адрес и убирает точку в конце предложения', () => {
    expect(linkify('Смотри https://example.com/page. Потом')).toEqual([
      { text: 'Смотри ' },
      { text: 'https://example.com/page', href: 'https://example.com/page' },
      { text: '. Потом' },
    ]);
  });

  it('адрес без схемы открывает по https', () => {
    expect(linkify('www.dns-shop.ru')).toEqual([{ text: 'www.dns-shop.ru', href: 'https://www.dns-shop.ru' }]);
  });

  it('без адресов возвращает исходный текст одним куском', () => {
    expect(linkify('просто текст')).toEqual([{ text: 'просто текст' }]);
  });
});

describe('время в ленте и списке', () => {
  // 17 декабря 2026, 14:10 по местному времени
  const timestamp = new Date(2026, 11, 17, 14, 10).getTime();

  it('formatTime — часы и минуты', () => {
    expect(formatTime(timestamp)).toBe('14:10');
  });

  it('сегодня — время, раньше — день и месяц, прошлый год — с годом', () => {
    const sameDay = new Date(2026, 11, 17, 20, 0).getTime();
    expect(formatListTime(timestamp, sameDay)).toBe('14:10');
    expect(formatListTime(timestamp, new Date(2026, 11, 18).getTime())).toBe('17 дек.');
    expect(formatListTime(timestamp, new Date(2027, 0, 5).getTime())).toBe('17.12.2026');
  });

  it('разделитель дня: Сегодня, Вчера, дата', () => {
    expect(formatDayLabel(timestamp, timestamp)).toBe('Сегодня');
    expect(formatDayLabel(timestamp, new Date(2026, 11, 18, 1).getTime())).toBe('Вчера');
    expect(formatDayLabel(timestamp, new Date(2026, 11, 25).getTime())).toBe('17 декабря');
    expect(formatDayLabel(timestamp, new Date(2027, 0, 5).getTime())).toBe('17 декабря 2026 г.');
  });
});
