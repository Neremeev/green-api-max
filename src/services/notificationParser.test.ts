import { describe, expect, it } from 'vitest';
import type { NotificationBody } from '../types';
import { parseNotification } from './notificationParser';

/** Пример входящего уведомления из документации GREEN-API для MAX. */
const DOCS_EXAMPLE: NotificationBody = {
  typeWebhook: 'incomingMessageReceived',
  timestamp: 1763115112,
  idMessage: '126543123451133331119',
  senderData: {
    chatId: '10000000',
    chatName: 'Ходабрыш Пробешёлов',
    chatType: 'user',
    sender: '10000000',
    senderContactName: 'Ходабрыш Пробешёлов',
    senderPhoneNumber: 79876543210,
  },
  messageData: { typeMessage: 'textMessage', textMessageData: { textMessage: 'Привет от Green-API!' } },
};

function patched(patches: { senderData?: Partial<NotificationBody['senderData']>; messageData?: NotificationBody['messageData'] }): NotificationBody {
  return { ...DOCS_EXAMPLE, ...patches, senderData: { ...DOCS_EXAMPLE.senderData, ...patches.senderData } };
}

describe('parseNotification: сообщения', () => {
  it('входящее сообщение — по примеру из документации', () => {
    const event = parseNotification(DOCS_EXAMPLE);

    expect(event).toEqual({
      type: 'message',
      direction: 'incoming',
      chatId: '10000000',
      phone: '79876543210',
      name: 'Ходабрыш Пробешёлов',
      message: {
        id: expect.any(String),
        idMessage: '126543123451133331119',
        text: 'Привет от Green-API!',
        fromMe: false,
        timestamp: 1763115112000,
        status: 'sent',
      },
    });
  });

  it('использует внутренний id чата как есть — не выдумывает из него телефон', () => {
    const event = parseNotification(patched({ senderData: { chatId: '196998690@c.us', senderPhoneNumber: undefined } }));

    expect(event).toMatchObject({ type: 'message', chatId: '196998690@c.us', phone: undefined });
  });

  it('сообщение с телефона — наше, номер отправителя не считается собеседником', () => {
    const event = parseNotification({ ...DOCS_EXAMPLE, typeWebhook: 'outgoingMessageReceived' });

    expect(event).toMatchObject({ type: 'message', direction: 'outgoing', message: { fromMe: true }, phone: undefined });
  });

  it.each(['outgoingAPIMessageReceived', 'outgoingAPIMessage'])('сообщение через API (%s) — наше', (typeWebhook) => {
    const event = parseNotification({ ...DOCS_EXAMPLE, typeWebhook });

    expect(event).toMatchObject({ type: 'message', direction: 'outgoingApi', message: { fromMe: true } });
  });

  it('сообщение с URL: берёт текст из extendedTextMessageData', () => {
    const event = parseNotification(
      patched({ messageData: { typeMessage: 'extendedTextMessage', extendedTextMessageData: { text: 'Смотри https://example.com' } } }),
    );

    expect(event).toMatchObject({ type: 'message', message: { text: 'Смотри https://example.com' } });
  });

  it.each([
    ['stickerMessage', '[Стикер]'],
    ['imageMessage', '[Фото]'],
    ['audioMessage', '[Аудиосообщение]'],
    ['pollMessage', '[Опрос]'],
  ])('не-текст (%s) показывает заглушкой', (typeMessage, placeholder) => {
    const event = parseNotification(patched({ messageData: { typeMessage } }));

    expect(event).toMatchObject({ type: 'message', message: { text: placeholder } });
  });

  it('неизвестный тип без текста пропускает', () => {
    expect(parseNotification(patched({ messageData: { typeMessage: 'hologramMessage' } }))).toBeNull();
  });

  it('без chatId пропускает', () => {
    expect(parseNotification({ ...DOCS_EXAMPLE, senderData: undefined })).toBeNull();
  });

  it('в группе номер отправителя не становится номером чата', () => {
    const event = parseNotification(patched({ senderData: { chatId: '-10000000000000', chatType: 'group' } }));

    expect(event).toMatchObject({ type: 'message', chatId: '-10000000000000', phone: undefined });
  });

  it('принимает номер отправителя строкой и приводит 8 к 7', () => {
    const event = parseNotification(patched({ senderData: { senderPhoneNumber: '89876543210' } }));

    expect(event).toMatchObject({ phone: '79876543210' });
  });
});

describe('parseNotification: статусы и состояние', () => {
  it('доставлено и прочитано', () => {
    const delivered = parseNotification({ typeWebhook: 'outgoingMessageStatus', chatId: '10000000', idMessage: '115054415', status: 'delivered' });
    const read = parseNotification({ typeWebhook: 'outgoingMessageStatus', idMessage: '115054415', status: 'read' });

    expect(delivered).toEqual({ type: 'status', idMessage: '115054415', status: 'delivered' });
    expect(read).toEqual({ type: 'status', idMessage: '115054415', status: 'read' });
  });

  it('сбой доставки — ошибка с пояснением GREEN-API', () => {
    const event = parseNotification({
      typeWebhook: 'outgoingMessageStatus',
      idMessage: '115054415',
      status: 'suspended',
      suspendedType: 'shadow',
      description: 'Instance is suspended, sending to a new chat is not allowed',
    } as NotificationBody);

    expect(event).toEqual({
      type: 'status',
      idMessage: '115054415',
      status: 'error',
      error: 'Сообщение не доставлено: Instance is suspended, sending to a new chat is not allowed',
    });
  });

  it('сбой без пояснения — короткая ошибка', () => {
    expect(parseNotification({ typeWebhook: 'outgoingMessageStatus', idMessage: '1', status: 'failed' })).toEqual({
      type: 'status',
      idMessage: '1',
      status: 'error',
      error: 'Сообщение не доставлено.',
    });
  });

  it('неизвестный статус и статус без idMessage пропускает', () => {
    expect(parseNotification({ typeWebhook: 'outgoingMessageStatus', idMessage: '1', status: 'queued' })).toBeNull();
    expect(parseNotification({ typeWebhook: 'outgoingMessageStatus', status: 'read' })).toBeNull();
  });

  it('смена состояния инстанса', () => {
    expect(parseNotification({ typeWebhook: 'stateInstanceChanged', stateInstance: 'notAuthorized' })).toEqual({
      type: 'state',
      stateInstance: 'notAuthorized',
    });
  });

  it.each(['incomingCall', 'quotaExceeded', 'outgoingStoryStatus', ''])('сервисное уведомление %s пропускает', (typeWebhook) => {
    expect(parseNotification({ typeWebhook })).toBeNull();
  });
});
