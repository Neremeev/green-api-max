import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRouter, deferred, incomingNotification, json, noContent, stubFetch } from '../test-utils/mockApi';
import type { Contact } from '../types';
import { useChatStore } from './chatStore';

const CREDS = { idInstance: '1101000000', apiTokenInstance: 'token' };
const PHONE = '79000000001';
const PHONE_CHAT = `${PHONE}@c.us`;
const SERVER_CHAT = '10000001';

const emptySession = {
  credentials: null,
  instanceState: null,
  contacts: [],
  activeChatId: null,
  connectionError: null,
  settingsNotices: [],
  isFixingSettings: false,
  settingsError: null,
};

/** Так выглядит новый инстанс MAX: уведомления выключены (значения из настоящего ответа getSettings). */
const FRESH_INSTANCE_SETTINGS = { webhookUrl: '', incomingWebhook: 'no', outgoingWebhook: 'no', stateWebhook: 'no' };

/** Чат, который создан по номеру и привязан к серверному id. */
const phoneContact: Contact = { chatId: SERVER_CHAT, chatIds: [SERVER_CHAT, PHONE_CHAT], phone: PHONE, messages: [] };

const messagesOf = (chatId: string) =>
  useChatStore
    .getState()
    .contacts.find((c) => c.chatId === chatId)
    ?.messages.map((m) => [m.text, m.status]);

beforeEach(() => {
  useChatStore.setState({ ...emptySession });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('гонки: сообщения не теряются', () => {
  it('входящее, пришедшее во время long poll, не затирает отправленное сообщение', async () => {
    const poll = deferred<Response>();
    stubFetch(apiRouter({ receiveNotification: () => poll.promise }));
    useChatStore.setState({ credentials: CREDS, contacts: [phoneContact] });

    const receiving = useChatStore.getState().receiveNotification(); // long poll ушёл и ждёт
    await useChatStore.getState().sendMessage(SERVER_CHAT, 'Привет'); // пользователь отправил сообщение

    poll.resolve(json(incomingNotification(SERVER_CHAT, 'Ответ')));
    await receiving;

    expect(messagesOf(SERVER_CHAT)).toEqual([
      ['Привет', 'sent'],
      ['Ответ', 'sent'],
    ]);
  });

  it('ответ сервера на отправку не затирает входящее, пришедшее раньше', async () => {
    const send = deferred<Response>();
    let queue: Response = noContent();
    stubFetch(
      apiRouter({
        sendMessage: () => send.promise,
        receiveNotification: () => queue,
      }),
    );
    useChatStore.setState({ credentials: CREDS, contacts: [phoneContact] });

    const sending = useChatStore.getState().sendMessage(SERVER_CHAT, 'Привет');
    queue = json(incomingNotification(SERVER_CHAT, 'Ответ')); // ответ получателя пришёл первым
    await useChatStore.getState().receiveNotification();
    expect(messagesOf(SERVER_CHAT)).toEqual([
      ['Привет', 'pending'],
      ['Ответ', 'sent'],
    ]);

    send.resolve(json({ idMessage: 'own-1' }));
    await sending;

    expect(messagesOf(SERVER_CHAT)).toEqual([
      ['Привет', 'sent'],
      ['Ответ', 'sent'],
    ]);
  });

  it('два сообщения подряд: оба получают свой статус', async () => {
    const first = deferred<Response>();
    const second = deferred<Response>();
    let calls = 0;
    stubFetch(apiRouter({ sendMessage: () => (++calls === 1 ? first.promise : second.promise) }));
    useChatStore.setState({ credentials: CREDS, contacts: [phoneContact] });

    const sendingFirst = useChatStore.getState().sendMessage(SERVER_CHAT, 'Раз');
    const sendingSecond = useChatStore.getState().sendMessage(SERVER_CHAT, 'Два');
    first.resolve(json({ idMessage: 'a' }));
    await sendingFirst;

    expect(messagesOf(SERVER_CHAT)).toEqual([
      ['Раз', 'sent'],
      ['Два', 'pending'],
    ]);

    second.resolve(json({ idMessage: 'b' }));
    await sendingSecond;

    expect(messagesOf(SERVER_CHAT)).toEqual([
      ['Раз', 'sent'],
      ['Два', 'sent'],
    ]);
  });

  it('уведомление о нашем же сообщении из API не дублирует его', async () => {
    let queue: Response = noContent();
    stubFetch(apiRouter({ receiveNotification: () => queue }));
    useChatStore.setState({ credentials: CREDS, contacts: [phoneContact] });

    const sending = useChatStore.getState().sendMessage(SERVER_CHAT, 'Привет');
    queue = json({
      receiptId: 7,
      body: {
        typeWebhook: 'outgoingAPIMessageReceived',
        idMessage: 'sent-1',
        timestamp: 1763115112,
        senderData: { chatId: SERVER_CHAT },
        messageData: { typeMessage: 'textMessage', textMessageData: { textMessage: 'Привет' } },
      },
    });
    await useChatStore.getState().receiveNotification();
    await sending;

    expect(messagesOf(SERVER_CHAT)).toEqual([['Привет', 'sent']]);
  });
});

describe('connect и disconnect', () => {
  it('подключается и запоминает состояние инстанса', async () => {
    stubFetch(apiRouter());

    await expect(useChatStore.getState().connect(CREDS)).resolves.toEqual({ ok: true });
    expect(useChatStore.getState()).toMatchObject({ credentials: CREDS, instanceState: 'authorized', connectionError: null });
  });

  it('неверный токен — ошибка в форме, подключения нет', async () => {
    stubFetch(apiRouter({ getStateInstance: () => json('Unauthorized', 401) }));

    const result = await useChatStore.getState().connect(CREDS);

    expect(result).toEqual({ ok: false, error: 'Неверный apiTokenInstance. Проверьте токен в кабинете GREEN-API.' });
    expect(useChatStore.getState()).toMatchObject({ credentials: null, instanceState: null });
  });

  it('сеть недоступна — подключается, проблему показывает баннером', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));

    await expect(useChatStore.getState().connect(CREDS)).resolves.toEqual({ ok: true });
    expect(useChatStore.getState()).toMatchObject({
      credentials: CREDS,
      connectionError: 'Нет связи с GREEN-API. Проверьте подключение к интернету.',
    });
  });

  it('выход очищает учётные данные, чаты и ошибки', async () => {
    stubFetch(apiRouter());
    await useChatStore.getState().connect(CREDS);
    await useChatStore.getState().createChat(PHONE);
    useChatStore.getState().setConnectionError('Что-то не так');

    useChatStore.getState().disconnect();

    expect(useChatStore.getState()).toMatchObject(emptySession);
  });

  it('setConnectionError не пишет одно и то же дважды', () => {
    const listener = vi.fn();
    const unsubscribe = useChatStore.subscribe(listener);

    useChatStore.getState().setConnectionError('Нет связи');
    useChatStore.getState().setConnectionError('Нет связи');

    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });
});

describe('createChat', () => {
  beforeEach(async () => {
    stubFetch(apiRouter());
    await useChatStore.getState().connect(CREDS);
  });

  it('создаёт чат по серверному id и сразу открывает его', async () => {
    await expect(useChatStore.getState().createChat(PHONE)).resolves.toEqual({ ok: true });

    expect(useChatStore.getState().contacts).toEqual([phoneContact]);
    expect(useChatStore.getState().activeChatId).toBe(SERVER_CHAT);
  });

  it('ответ попадает в созданный чат, с каким бы id он ни пришёл', async () => {
    await useChatStore.getState().createChat(PHONE);
    let queue: Response = json(incomingNotification(SERVER_CHAT, 'Раз'));
    stubFetch(apiRouter({ receiveNotification: () => queue }));

    await useChatStore.getState().receiveNotification();
    queue = json(incomingNotification(PHONE_CHAT, 'Два'));
    await useChatStore.getState().receiveNotification();

    expect(useChatStore.getState().contacts).toHaveLength(1);
    expect(messagesOf(SERVER_CHAT)).toEqual([
      ['Раз', 'sent'],
      ['Два', 'sent'],
    ]);
  });

  it('номера нет в мессенджере — ошибка, чат не создаётся', async () => {
    stubFetch(apiRouter({ checkAccount: () => json({ exist: false, chatId: '', fromCache: false }) }));

    const result = await useChatStore.getState().createChat(PHONE);

    expect(result).toEqual({ ok: false, error: 'На этом номере нет аккаунта MAX. Проверьте номер.' });
    expect(useChatStore.getState().contacts).toEqual([]);
  });

  it('проверка номера недоступна — запасной путь: чат по номеру телефона', async () => {
    stubFetch(apiRouter({ checkAccount: () => json({ status: false, reason: 'instance is starting or not authorized' }) }));

    await expect(useChatStore.getState().createChat(PHONE)).resolves.toEqual({ ok: true });

    expect(useChatStore.getState().contacts).toEqual([{ chatId: PHONE_CHAT, chatIds: [PHONE_CHAT], phone: PHONE, messages: [] }]);
  });

  it('повторный ввод того же номера открывает существующий чат', async () => {
    await useChatStore.getState().createChat(PHONE);
    useChatStore.getState().selectChat('другой');
    const before = useChatStore.getState().contacts;

    await useChatStore.getState().createChat(PHONE);

    expect(useChatStore.getState().contacts).toBe(before);
    expect(useChatStore.getState().activeChatId).toBe(SERVER_CHAT);
  });
});

describe('sendMessage и retryMessage', () => {
  beforeEach(async () => {
    stubFetch(apiRouter());
    await useChatStore.getState().connect(CREDS);
  });

  it('отправляет в chatId, который присылает GREEN-API, без @c.us', async () => {
    let queue: Response = json(incomingNotification('272401907', 'Привет от бота'));
    const fetchMock = stubFetch(apiRouter({ receiveNotification: () => queue }));
    await useChatStore.getState().receiveNotification();
    queue = noContent();

    await useChatStore.getState().sendMessage('272401907', 'Ответ боту');

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.green-api.com/waInstance1101000000/sendMessage/token',
      expect.objectContaining({ body: JSON.stringify({ chatId: '272401907', message: 'Ответ боту' }) }),
    );
    expect(messagesOf('272401907')).toEqual([
      ['Привет от бота', 'sent'],
      ['Ответ боту', 'sent'],
    ]);
  });

  it('пустое сообщение не отправляется', async () => {
    const fetchMock = stubFetch(apiRouter());

    await useChatStore.getState().sendMessage(SERVER_CHAT, '   ');

    expect(fetchMock).not.toHaveBeenCalled();
    expect(useChatStore.getState().contacts).toEqual([]);
  });

  it('ошибка отправки остаётся на сообщении текстом', async () => {
    stubFetch(apiRouter({ sendMessage: () => json('Forbidden', 403) }));
    await useChatStore.getState().createChat(PHONE);

    await useChatStore.getState().sendMessage(SERVER_CHAT, 'Привет');

    expect(useChatStore.getState().contacts[0].messages[0]).toMatchObject({
      text: 'Привет',
      status: 'error',
      error: 'Неверный idInstance. Проверьте номер инстанса в кабинете GREEN-API.',
    });
  });

  it('повтор отправляет сообщение ещё раз', async () => {
    const retryResponse = deferred<Response>();
    let calls = 0;
    const fetchMock = stubFetch(apiRouter({ sendMessage: () => (++calls === 1 ? json('Forbidden', 403) : retryResponse.promise) }));
    await useChatStore.getState().createChat(PHONE);
    await useChatStore.getState().sendMessage(SERVER_CHAT, 'Привет');
    const failedId = useChatStore.getState().contacts[0].messages[0].id;

    const retrying = useChatStore.getState().retryMessage(SERVER_CHAT, failedId);
    expect(messagesOf(SERVER_CHAT)).toEqual([['Привет', 'pending']]);

    retryResponse.resolve(json({ idMessage: 'sent-on-retry' }));
    await retrying;

    const sends = () => fetchMock.mock.calls.filter(([url]) => String(url).includes('/sendMessage/')).length;

    expect(sends()).toBe(2);
    expect(useChatStore.getState().contacts[0].messages[0]).toMatchObject({ id: failedId, idMessage: 'sent-on-retry', status: 'sent' });
  });
});

describe('настройки инстанса', () => {
  it('новый инстанс: после входа подсказка включить уведомления', async () => {
    stubFetch(apiRouter({ getSettings: () => json(FRESH_INSTANCE_SETTINGS) }));

    await useChatStore.getState().connect(CREDS);

    expect(useChatStore.getState().settingsNotices).toEqual([
      expect.objectContaining({ id: 'incoming', level: 'error', fix: { incomingWebhook: 'yes' }, fixLabel: 'Включить уведомления' }),
    ]);
  });

  it('настройки прочитать не удалось — вход работает, подсказок нет', async () => {
    stubFetch(apiRouter({ getSettings: () => json({}, 429) }));

    await expect(useChatStore.getState().connect(CREDS)).resolves.toEqual({ ok: true });

    expect(useChatStore.getState()).toMatchObject({ credentials: CREDS, settingsNotices: [], connectionError: null });
  });

  it('кнопка включает уведомления и перечитывает настройки', async () => {
    const settings = { ...FRESH_INSTANCE_SETTINGS };
    const fetchMock = stubFetch(
      apiRouter({
        getSettings: () => json(settings),
        setSettings: (_url, init) => {
          Object.assign(settings, JSON.parse(String(init.body)));
          return json({ saveSettings: true });
        },
      }),
    );
    await useChatStore.getState().connect(CREDS);
    const notice = useChatStore.getState().settingsNotices[0];

    await useChatStore.getState().fixSettings(notice);

    const setCalls = fetchMock.mock.calls.filter(([url]) => String(url).includes('/setSettings/'));
    expect(setCalls).toHaveLength(1);
    expect(JSON.parse(String(setCalls[0][1]?.body))).toEqual({ incomingWebhook: 'yes' });
    expect(useChatStore.getState()).toMatchObject({
      isFixingSettings: false,
      settingsError: null,
      settingsNotices: [expect.objectContaining({ id: 'statuses', level: 'info', fixLabel: 'Включить статусы' })],
    });
  });

  it('GREEN-API отказал — ошибка показана, подсказка остаётся', async () => {
    stubFetch(apiRouter({ getSettings: () => json(FRESH_INSTANCE_SETTINGS), setSettings: () => json({ saveSettings: false }) }));
    await useChatStore.getState().connect(CREDS);
    const notice = useChatStore.getState().settingsNotices[0];

    await useChatStore.getState().fixSettings(notice);

    expect(useChatStore.getState()).toMatchObject({
      settingsError: 'GREEN-API не сохранил настройки. Попробуйте ещё раз.',
      isFixingSettings: false,
    });
    expect(useChatStore.getState().settingsNotices).toHaveLength(1);
  });

  it('выход очищает подсказки и ошибки настроек', async () => {
    stubFetch(apiRouter({ getSettings: () => json(FRESH_INSTANCE_SETTINGS), setSettings: () => json({ saveSettings: false }) }));
    await useChatStore.getState().connect(CREDS);
    await useChatStore.getState().fixSettings(useChatStore.getState().settingsNotices[0]);

    useChatStore.getState().disconnect();

    expect(useChatStore.getState()).toMatchObject(emptySession);
  });
});

describe('receiveNotification', () => {
  beforeEach(async () => {
    stubFetch(apiRouter());
    await useChatStore.getState().connect(CREDS);
  });

  it('пустая очередь — false, ничего не меняется', async () => {
    const fetchMock = stubFetch(apiRouter());

    await expect(useChatStore.getState().receiveNotification()).resolves.toBe(false);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(useChatStore.getState().contacts).toEqual([]);
  });

  it('применяет уведомление и удаляет его из очереди', async () => {
    const fetchMock = stubFetch(apiRouter({ receiveNotification: () => json(incomingNotification(SERVER_CHAT, 'Привет', { senderPhoneNumber: Number(PHONE) })) }));

    await expect(useChatStore.getState().receiveNotification()).resolves.toBe(true);

    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://api.green-api.com/waInstance1101000000/deleteNotification/token/7',
      expect.objectContaining({ method: 'DELETE' }),
    );
    expect(useChatStore.getState().contacts).toHaveLength(1);
  });

  it('статус доставки доходит до своего сообщения', async () => {
    await useChatStore.getState().createChat(PHONE);
    await useChatStore.getState().sendMessage(SERVER_CHAT, 'Привет');
    const idMessage = useChatStore.getState().contacts[0].messages[0].idMessage;

    stubFetch(apiRouter({ receiveNotification: () => json({ receiptId: 8, body: { typeWebhook: 'outgoingMessageStatus', chatId: SERVER_CHAT, idMessage, status: 'read' } }) }));
    await useChatStore.getState().receiveNotification();

    expect(messagesOf(SERVER_CHAT)).toEqual([['Привет', 'read']]);
  });

  it('смена состояния инстанса обновляет баннер', async () => {
    stubFetch(apiRouter({ receiveNotification: () => json({ receiptId: 9, body: { typeWebhook: 'stateInstanceChanged', stateInstance: 'notAuthorized' } }) }));

    await useChatStore.getState().receiveNotification();

    expect(useChatStore.getState().instanceState).toBe('notAuthorized');
    expect(useChatStore.getState().contacts).toEqual([]);
  });

  it('непонятное уведомление тоже удаляется из очереди', async () => {
    const fetchMock = stubFetch(apiRouter({ receiveNotification: () => json({ receiptId: 10, body: { typeWebhook: 'incomingCall' } }) }));

    await expect(useChatStore.getState().receiveNotification()).resolves.toBe(true);

    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://api.green-api.com/waInstance1101000000/deleteNotification/token/10',
      expect.any(Object),
    );
  });

  it('после выхода ничего не применяет', async () => {
    const poll = deferred<Response>();
    stubFetch(apiRouter({ receiveNotification: () => poll.promise }));

    const receiving = useChatStore.getState().receiveNotification();
    useChatStore.getState().disconnect();
    poll.resolve(json(incomingNotification(SERVER_CHAT, 'Привет')));

    await expect(receiving).resolves.toBe(false);
    expect(useChatStore.getState().contacts).toEqual([]);
  });

  it('ошибка GREEN-API всплывает к опросу', async () => {
    stubFetch(apiRouter({ receiveNotification: () => json('Unauthorized', 401) }));

    await expect(useChatStore.getState().receiveNotification()).rejects.toMatchObject({ status: 401 });
  });
});
