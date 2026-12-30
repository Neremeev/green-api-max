import { afterEach, describe, expect, it, vi } from 'vitest';
import { AbortedError, GreenApiClient, GreenApiError } from './greenApi';
import { json, noContent, stubFetch } from '../test-utils/mockApi';

const client = new GreenApiClient({ idInstance: '1101000000', apiTokenInstance: 'token' });
const base = 'https://api.green-api.com/waInstance1101000000';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('GreenApiClient.receiveNotification', () => {
  it('возвращает уведомление, когда оно есть', async () => {
    stubFetch(() => json({ receiptId: 7, body: { typeWebhook: 'incomingMessageReceived' } }));

    await expect(client.receiveNotification()).resolves.toEqual({
      receiptId: 7,
      body: { typeWebhook: 'incomingMessageReceived' },
    });
  });

  it.each([
    ['пустое тело с кодом 200', () => new Response('')],
    ['код 204', () => noContent()],
    ['тело null', () => json(null)],
  ])('пустую очередь понимает как null: %s', async (_name, respond) => {
    stubFetch(respond);

    await expect(client.receiveNotification()).resolves.toBeNull();
  });

  it('ходит в receiveNotification с receiveTimeout', async () => {
    const fetchMock = stubFetch(() => noContent());

    await client.receiveNotification();

    expect(fetchMock).toHaveBeenCalledWith(`${base}/receiveNotification/token?receiveTimeout=5`, expect.any(Object));
  });

  it('ошибку 401 переводит на русский и сохраняет код', async () => {
    stubFetch(() => json('Unauthorized', 401));

    const error = await client.receiveNotification().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(GreenApiError);
    expect(error).toMatchObject({ status: 401, message: 'Неверный apiTokenInstance. Проверьте токен в кабинете GREEN-API.' });
  });

  it('заданный webhook узнаёт по тексту ответа', async () => {
    stubFetch(() =>
      json('Message cannot be received because custom webhook url is set. Go to cabinet, clear webhook url for instance', 400),
    );

    await expect(client.receiveNotification()).rejects.toMatchObject({
      status: 400,
      message: 'В настройках инстанса задан webhook URL. Очистите его в кабинете GREEN-API и подождите около минуты.',
    });
  });

  it('лимит тарифа достаёт из invokeStatus', async () => {
    stubFetch(() =>
      json(
        {
          invokeStatus: {
            method: 'sendMessage',
            used: 100,
            total: 100,
            status: 'QUOTE_EXCEEDED',
            description: 'Monthly quota has been exceeded.',
          },
        },
        466,
      ),
    );

    await expect(client.receiveNotification()).rejects.toMatchObject({ status: 466, message: 'Monthly quota has been exceeded.' });
  });

  it('ответ не-JSON (например, страница 502) даёт ошибку с кодом, а не SyntaxError', async () => {
    stubFetch(() => new Response('<html>Bad Gateway</html>', { status: 502 }));

    await expect(client.receiveNotification()).rejects.toMatchObject({ status: 502, message: 'GREEN-API ответил ошибкой 502.' });
  });

  it('когда сеть недоступна — понятный текст и код 0', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));

    await expect(client.receiveNotification()).rejects.toMatchObject({
      status: 0,
      message: 'Нет связи с GREEN-API. Проверьте подключение к интернету.',
    });
  });

  it('отмена снаружи — не ошибка, а AbortedError', async () => {
    stubFetch(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        }),
    );
    const controller = new AbortController();

    const request = client.receiveNotification(controller.signal);
    controller.abort();

    await expect(request).rejects.toBeInstanceOf(AbortedError);
  });
});

describe('GreenApiClient.sendMessage', () => {
  it('отправляет chatId и текст, возвращает idMessage', async () => {
    const fetchMock = stubFetch(() => json({ idMessage: '1763115112345' }));

    await expect(client.sendMessage('10000000', 'Привет')).resolves.toBe('1763115112345');

    expect(fetchMock).toHaveBeenCalledWith(
      `${base}/sendMessage/token`,
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ chatId: '10000000', message: 'Привет' }) }),
    );
  });

  it('ответ без idMessage — ошибка', async () => {
    stubFetch(() => json({}));

    await expect(client.sendMessage('10000000', 'Привет')).rejects.toBeInstanceOf(GreenApiError);
  });

  it('когда GREEN-API не отвечает слишком долго, запрос обрывается по таймауту', async () => {
    vi.useFakeTimers();
    try {
      stubFetch((_url, init) => new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))));

      const request = client.sendMessage('10000000', 'Привет').catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(30_000);

      await expect(request).resolves.toMatchObject({ status: 0, message: 'GREEN-API не отвечает. Попробуйте ещё раз.' });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('GreenApiClient.getStateInstance и checkAccount', () => {
  it('возвращает состояние инстанса', async () => {
    stubFetch((url) => (url.includes('/getStateInstance/') ? json({ stateInstance: 'notAuthorized' }) : noContent()));

    await expect(client.getStateInstance()).resolves.toBe('notAuthorized');
  });

  it('неверный idInstance — ошибка 403 на русском', async () => {
    stubFetch(() => json('Forbidden', 403));

    await expect(client.getStateInstance()).rejects.toMatchObject({
      status: 403,
      message: 'Неверный idInstance. Проверьте номер инстанса в кабинете GREEN-API.',
    });
  });

  it('checkAccount: номер передаётся числом, ответ — found и chatId', async () => {
    const fetchMock = stubFetch(() => json({ exist: true, chatId: '10000000', fromCache: true }));

    await expect(client.checkAccount('79991234567')).resolves.toEqual({ state: 'found', chatId: '10000000' });
    expect(fetchMock).toHaveBeenCalledWith(
      `${base}/checkAccount/token`,
      expect.objectContaining({ body: JSON.stringify({ phoneNumber: 79991234567 }) }),
    );
  });

  it('checkAccount: номера нет в мессенджере', async () => {
    stubFetch(() => json({ exist: false, chatId: '', fromCache: false }));

    await expect(client.checkAccount('79991234567')).resolves.toEqual({ state: 'notFound' });
  });

  it('checkAccount: проверить не удалось — GREEN-API отвечает 200 с status: false', async () => {
    stubFetch(() => json({ status: false, reason: 'instance is starting or not authorized' }));

    await expect(client.checkAccount('79991234567')).resolves.toEqual({
      state: 'unavailable',
      reason: 'instance is starting or not authorized',
    });
  });
});

describe('GreenApiClient.getSettings и updateSettings', () => {
  it('читает настройки инстанса', async () => {
    const fetchMock = stubFetch(() => json({ webhookUrl: '', incomingWebhook: 'no' }));

    await expect(client.getSettings()).resolves.toEqual({ webhookUrl: '', incomingWebhook: 'no' });
    expect(fetchMock).toHaveBeenCalledWith(`${base}/getSettings/token`, expect.any(Object));
  });

  it('отправляет только перечисленные настройки', async () => {
    const fetchMock = stubFetch(() => json({ saveSettings: true }));

    await client.updateSettings({ incomingWebhook: 'yes' });

    expect(fetchMock).toHaveBeenCalledWith(
      `${base}/setSettings/token`,
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ incomingWebhook: 'yes' }) }),
    );
  });

  it('GREEN-API не сохранил настройки — ошибка', async () => {
    stubFetch(() => json({ saveSettings: false }));

    await expect(client.updateSettings({ incomingWebhook: 'yes' })).rejects.toMatchObject({
      message: 'GREEN-API не сохранил настройки. Попробуйте ещё раз.',
    });
  });
});

describe('GreenApiClient.deleteNotification', () => {
  it('ходит методом DELETE по адресу с receiptId', async () => {
    const fetchMock = stubFetch(() => json({ result: true, reason: '' }));

    await client.deleteNotification(1234567);

    expect(fetchMock).toHaveBeenCalledWith(`${base}/deleteNotification/token/1234567`, expect.objectContaining({ method: 'DELETE' }));
  });
});
