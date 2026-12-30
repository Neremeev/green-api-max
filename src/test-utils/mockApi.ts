import { vi } from 'vitest';
import type { NotificationBody } from '../types';

/** Обещание, которое выполняют вручную, — так тест решает, когда «сервер» ответит. */
export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

export function noContent(): Response {
  return new Response(null, { status: 204 });
}

/** Настройки инстанса, при которых приложению хватает уведомлений. */
export const SETTINGS_ON = { webhookUrl: '', incomingWebhook: 'yes', outgoingWebhook: 'yes', stateWebhook: 'yes' };

export type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;

/** Подменяет fetch: каждый запрос уходит в handler по URL. */
export function stubFetch(handler: Handler) {
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => Promise.resolve(handler(String(input), init ?? {})));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

type Method =
  | 'getStateInstance'
  | 'checkAccount'
  | 'sendMessage'
  | 'receiveNotification'
  | 'deleteNotification'
  | 'getSettings'
  | 'setSettings';

const METHODS: Method[] = [
  'getStateInstance',
  'checkAccount',
  'sendMessage',
  'receiveNotification',
  'deleteNotification',
  'getSettings',
  'setSettings',
];

type Routes = Partial<Record<Method, Handler>>;

/**
 * GREEN-API на ответах: отдельные методы можно заменить.
 * По умолчанию: инстанс авторизован, уведомления включены, номер существует, очередь уведомлений пуста.
 */
export function apiRouter(overrides: Routes = {}): Handler {
  let sent = 0;

  return (url, init) => {
    const route = METHODS.find((method) => url.includes(`/${method}/`));
    const custom = route ? overrides[route] : undefined;
    if (custom) return custom(url, init);

    if (route === 'getStateInstance') return json({ stateInstance: 'authorized' });
    if (route === 'getSettings') return json(SETTINGS_ON);
    if (route === 'setSettings') return json({ saveSettings: true });
    if (route === 'checkAccount') return json({ exist: true, chatId: '10000001' });
    if (route === 'sendMessage') return json({ idMessage: `sent-${++sent}` });
    if (route === 'receiveNotification') return noContent();
    return json({ result: true, reason: '' });
  };
}

/** Уведомление о входящем текстовом сообщении — по форме из документации GREEN-API. */
export function incomingNotification(
  chatId: string,
  text: string,
  sender: Partial<NonNullable<NotificationBody['senderData']>> = {},
): { receiptId: number; body: NotificationBody } {
  return {
    receiptId: 7,
    body: {
      typeWebhook: 'incomingMessageReceived',
      idMessage: `id-${text}`,
      timestamp: 1763115112,
      senderData: { chatId, ...sender },
      messageData: { typeMessage: 'textMessage', textMessageData: { textMessage: text } },
    },
  };
}
