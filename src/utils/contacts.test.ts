import { describe, expect, it } from 'vitest';
import type { Contact, Message } from '../types';
import type { ChatEvent } from '../services/notificationParser';
import { applyChatEvent, appendMessage, contactPreview, contactTitle, patchMessage, sortByActivity } from './contacts';
import { createMessage } from './message';

const PHONE = '79000000001';
const PHONE_CHAT = `${PHONE}@c.us`;

type StatusEvent = Extract<ChatEvent, { type: 'status' }>;
type DistributiveOmit<T, K extends keyof T> = T extends unknown ? Omit<T, K> : never;
type StatusPatch = DistributiveOmit<StatusEvent, 'type' | 'idMessage'>;

let clock = 1_700_000_000_000;

function message(text: string, fromMe: boolean, patch: Partial<Message> = {}): Message {
  clock += 1000;
  return { ...createMessage(text, fromMe, 'sent', clock), idMessage: `id-${text}`, ...patch };
}

/** Сообщение-уведомление GREEN-API. */
function incomingEvent(chatId: string, text: string, phone?: string): ChatEvent {
  return { type: 'message', direction: 'incoming', chatId, phone, name: 'Анна', message: message(text, false) };
}

function outgoingApiEvent(chatId: string, text: string): ChatEvent {
  return { type: 'message', direction: 'outgoingApi', chatId, message: message(text, true) };
}

const chatByPhone: Contact = { chatId: PHONE_CHAT, chatIds: [PHONE_CHAT], phone: PHONE, messages: [] };

const texts = (contacts: Contact[]) => contacts.map((c) => c.messages.map((m) => m.text));

describe('applyChatEvent: куда попадает сообщение', () => {
  it('новый собеседник — новый чат с номером и именем', () => {
    const [contact] = applyChatEvent([], incomingEvent('10000000', 'Привет', PHONE));

    expect(contact).toMatchObject({ chatId: '10000000', chatIds: ['10000000'], phone: PHONE, name: 'Анна' });
  });

  it('ответ приходит с внутренним id, а чат создан по номеру — попадает в тот же чат и запоминает второй id', () => {
    const contacts = applyChatEvent([chatByPhone], incomingEvent('10000000', 'Привет', PHONE));

    expect(contacts).toHaveLength(1);
    expect(contacts[0].chatIds).toEqual([PHONE_CHAT, '10000000']);
    expect(texts(contacts)).toEqual([['Привет']]);
    // основному id не меняем: отправлять продолжаем туда, куда отправляли
    expect(contacts[0].chatId).toBe(PHONE_CHAT);
  });

  it('после этого тот же собеседник находится по второму id без номера', () => {
    const contacts = applyChatEvent([chatByPhone], incomingEvent('10000000', 'Раз', PHONE));

    const next = applyChatEvent(contacts, incomingEvent('10000000', 'Два'));

    expect(next).toHaveLength(1);
    expect(texts(next)).toEqual([['Раз', 'Два']]);
  });

  it('чат создаётся и по номеру, и по внутреннему id — оба сразу его находят', () => {
    const contact: Contact = { ...chatByPhone, chatId: '10000000', chatIds: ['10000000', PHONE_CHAT] };

    expect(applyChatEvent([contact], incomingEvent('10000000', 'Раз'))).toHaveLength(1);
    expect(texts(applyChatEvent([contact], incomingEvent(PHONE_CHAT, 'Два')))).toEqual([['Два']]);
  });

  it('исходящее сообщение не подмешивается к чату по номеру отправителя', () => {
    // в исходящем senderPhoneNumber — наш собственный номер, а не собеседника
    const event: ChatEvent = { type: 'message', direction: 'outgoing', chatId: '55500001', phone: PHONE, message: message('Сам себе', true) };

    const contacts = applyChatEvent([chatByPhone], event);

    expect(contacts).toHaveLength(2);
    expect(contacts[1]).toMatchObject({ chatId: '55500001', phone: undefined });
    expect(texts(contacts)).toEqual([[], ['Сам себе']]);
  });

  it('имя дописывается в чат, который создан по номеру', () => {
    const contacts = applyChatEvent([chatByPhone], incomingEvent(PHONE_CHAT, 'Привет', PHONE));

    expect(contacts[0].name).toBe('Анна');
  });

  it('исходный массив не меняется', () => {
    const before = JSON.stringify([chatByPhone]);

    applyChatEvent([chatByPhone], incomingEvent(PHONE_CHAT, 'Привет', PHONE));

    expect(JSON.stringify([chatByPhone])).toBe(before);
  });
});

describe('applyChatEvent: своё сообщение из API', () => {
  it('уведомление о сообщении, которое мы уже отправили, не дублирует его', () => {
    const pending = message('Привет', true, { idMessage: undefined, status: 'pending' });
    const contacts: Contact[] = [{ ...chatByPhone, messages: [pending] }];

    const next = applyChatEvent(contacts, outgoingApiEvent(PHONE_CHAT, 'Привет'));

    expect(texts(next)).toEqual([['Привет']]);
    expect(next[0].messages[0]).toMatchObject({ id: pending.id, idMessage: 'id-Привет', status: 'sent' });
  });

  it('сообщение, отправленное через API не из приложения, показываем', () => {
    const next = applyChatEvent([chatByPhone], outgoingApiEvent(PHONE_CHAT, 'Из Postman'));

    expect(texts(next)).toEqual([['Из Postman']]);
    expect(next[0].messages[0].fromMe).toBe(true);
  });

  it('одно и то же сообщение дважды не добавляется', () => {
    const once = applyChatEvent([chatByPhone], incomingEvent(PHONE_CHAT, 'Привет', PHONE));

    expect(texts(applyChatEvent(once, incomingEvent(PHONE_CHAT, 'Привет', PHONE)))).toEqual([['Привет']]);
  });
});

describe('applyChatEvent: статусы доставки', () => {
  const own = message('Привет', true);
  const withOwn: Contact[] = [{ ...chatByPhone, messages: [own] }];
  const status = (idMessage: string, event: StatusPatch) => applyChatEvent(withOwn, { type: 'status', idMessage, ...event });

  it('доставлено, затем прочитано', () => {
    const delivered = status('id-Привет', { status: 'delivered' });
    const read = applyChatEvent(delivered, { type: 'status', idMessage: 'id-Привет', status: 'read' });

    expect(delivered[0].messages[0].status).toBe('delivered');
    expect(read[0].messages[0].status).toBe('read');
  });

  it('статус двигается только вперёд: прочитанное не становится доставленным', () => {
    const read = applyChatEvent(withOwn, { type: 'status', idMessage: 'id-Привет', status: 'read' });
    const back = applyChatEvent(read, { type: 'status', idMessage: 'id-Привет', status: 'delivered' });

    expect(back[0].messages[0].status).toBe('read');
    expect(back).toBe(read); // ничего не изменилось — тот же массив
  });

  it('сбой доставки превращает сообщение в ошибку с текстом', () => {
    const next = status('id-Привет', { status: 'error', error: 'Сообщение не доставлено: failed' });

    expect(next[0].messages[0]).toMatchObject({ status: 'error', error: 'Сообщение не доставлено: failed' });
  });

  it('чужому сообщению статус не ставится', () => {
    const contacts: Contact[] = [{ ...chatByPhone, messages: [message('Привет', false)] }];
    const event: ChatEvent = { type: 'status', idMessage: 'id-Привет', status: 'read' };

    expect(applyChatEvent(contacts, event)).toBe(contacts);
  });
});

describe('appendMessage и patchMessage', () => {
  it('добавляют и меняют своё сообщение по локальному id', () => {
    const pending = message('Привет', true, { idMessage: undefined, status: 'pending' });
    const withPending = appendMessage([chatByPhone], PHONE_CHAT, pending);
    const sent = patchMessage(withPending, PHONE_CHAT, pending.id, { status: 'sent', idMessage: 'id-Привет' });

    expect(withPending[0].messages).toHaveLength(1);
    expect(sent[0].messages[0]).toMatchObject({ status: 'sent', idMessage: 'id-Привет' });
    expect(withPending[0].messages[0].status).toBe('pending'); // старое состояние не тронуто
  });

  it('patch может быть функцией: снимает ошибку при повторе', () => {
    const failed = message('Привет', true, { status: 'error', error: 'Сеть' });
    const next = patchMessage([{ ...chatByPhone, messages: [failed] }], PHONE_CHAT, failed.id, (m) => ({
      ...m,
      status: 'pending',
      error: undefined,
    }));

    expect(next[0].messages[0]).toMatchObject({ status: 'pending', error: undefined });
  });

  it('в неизвестный чат ничего не пишут', () => {
    const contacts: Contact[] = [chatByPhone];

    expect(appendMessage(contacts, 'нет-такого', message('Привет', true))).toBe(contacts);
    expect(patchMessage(contacts, 'нет-такого', 'x', { status: 'read' })).toBe(contacts);
  });
});

describe('список чатов', () => {
  const at = (minutes: number) => new Date(2026, 11, 17, 14, minutes).getTime();

  it('по свежести последнего сообщения, без сообщений — в конце', () => {
    const anna: Contact = { chatId: 'a', chatIds: ['a'], messages: [{ ...message('1', false), timestamp: at(10) }] };
    const boris: Contact = { chatId: 'b', chatIds: ['b'], messages: [{ ...message('2', false), timestamp: at(20) }] };
    const empty: Contact = { chatId: 'c', chatIds: ['c'], messages: [] };

    expect(sortByActivity([anna, empty, boris]).map((c) => c.chatId)).toEqual(['b', 'a', 'c']);
  });

  it('заголовок: имя, иначе номер, иначе id чата', () => {
    expect(contactTitle({ chatId: 'x', chatIds: ['x'], name: 'Анна', phone: PHONE, messages: [] })).toBe('Анна');
    expect(contactTitle({ ...chatByPhone })).toBe('+7 (900) 000-00-01');
    expect(contactTitle({ chatId: '272401907', chatIds: ['272401907'], messages: [] })).toBe('272401907');
  });

  it('превью: для своего сообщения с «Вы:», многострочное — в одну строку', () => {
    expect(contactPreview({ ...chatByPhone })).toBe('Нет сообщений');
    expect(contactPreview({ ...chatByPhone, messages: [message('Раз\nДва  три', true)] })).toBe('Вы: Раз Два три');
    expect(contactPreview({ ...chatByPhone, messages: [message('Привет', false)] })).toBe('Привет');
  });
});
