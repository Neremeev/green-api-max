import type { Message, NotificationBody } from '../types';
import { normalizePhone } from '../utils/chatUtils';
import { createMessage } from '../utils/message';

/** Откуда сообщение: получили, отправили с телефона, отправили через API (в том числе мы). */
export type MessageDirection = 'incoming' | 'outgoing' | 'outgoingApi';

export type ChatEvent =
  | { type: 'message'; direction: MessageDirection; chatId: string; phone?: string; name?: string; message: Message }
  | { type: 'status'; idMessage: string; status: 'delivered' | 'read' }
  | { type: 'status'; idMessage: string; status: 'error'; error: string }
  | { type: 'state'; stateInstance: string };

const DIRECTION_BY_WEBHOOK: Record<string, MessageDirection> = {
  incomingMessageReceived: 'incoming',
  outgoingMessageReceived: 'outgoing',
  outgoingAPIMessageReceived: 'outgoingApi', // так тип называется у MAX
  outgoingAPIMessage: 'outgoingApi', // а так — у WhatsApp
};

/** Что показать вместо сообщения, которое не является текстом. */
const PLACEHOLDER: Record<string, string> = {
  imageMessage: '[Фото]',
  videoMessage: '[Видео]',
  ptvMessage: '[Видеосообщение]',
  documentMessage: '[Документ]',
  audioMessage: '[Аудиосообщение]',
  voiceMessage: '[Голосовое сообщение]',
  stickerMessage: '[Стикер]',
  locationMessage: '[Геолокация]',
  contactMessage: '[Контакт]',
  pollMessage: '[Опрос]',
  reactionMessage: '[Реакция]',
};

function nonEmpty(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function extractText(body: NotificationBody): string | undefined {
  const data = body.messageData;
  return (
    nonEmpty(data?.textMessageData?.textMessage) ??
    nonEmpty(data?.extendedTextMessageData?.text) ??
    nonEmpty(data?.buttonsMessage?.contentText)
  );
}

/** Номер отправителя — только для личных чатов: в группе senderPhoneNumber принадлежит участнику, а не чату. */
function senderPhone(body: NotificationBody): string | undefined {
  const chatId = body.senderData?.chatId ?? '';
  if (chatId.startsWith('-') || chatId.endsWith('@g.us')) return undefined;

  const phone = normalizePhone(String(body.senderData?.senderPhoneNumber ?? ''));
  return /^\d{10,12}$/.test(phone) ? phone : undefined;
}

function parseMessage(body: NotificationBody, direction: MessageDirection): ChatEvent | null {
  const chatId = body.senderData?.chatId;
  if (!chatId) return null;

  const text = extractText(body) ?? PLACEHOLDER[body.messageData?.typeMessage ?? ''];
  if (!text) return null;

  const sender = body.senderData;
  const timestamp = (body.timestamp ?? Math.floor(Date.now() / 1000)) * 1000;

  return {
    type: 'message',
    direction,
    chatId,
    phone: direction === 'incoming' ? senderPhone(body) : undefined,
    name: nonEmpty(sender?.chatName) ?? nonEmpty(sender?.senderContactName),
    message: { ...createMessage(text, direction !== 'incoming', 'sent', timestamp), idMessage: body.idMessage },
  };
}

function parseStatus(body: NotificationBody): ChatEvent | null {
  if (!body.idMessage) return null;

  if (body.status === 'delivered' || body.status === 'read') {
    return { type: 'status', idMessage: body.idMessage, status: body.status };
  }
  // GREEN-API принимает сообщение в очередь с кодом 200, а сбой присылает позже вот таким уведомлением
  if (body.status === 'failed' || body.status === 'suspended') {
    const reason = nonEmpty(body.description);
    return {
      type: 'status',
      idMessage: body.idMessage,
      status: 'error',
      error: reason ? `Сообщение не доставлено: ${reason}` : 'Сообщение не доставлено.',
    };
  }
  return null;
}

/** Превращает уведомление GREEN-API в событие для чата или в null, если оно вне задачи. */
export function parseNotification(body: NotificationBody): ChatEvent | null {
  if (body.typeWebhook === 'outgoingMessageStatus') return parseStatus(body);
  if (body.typeWebhook === 'stateInstanceChanged') {
    return body.stateInstance ? { type: 'state', stateInstance: body.stateInstance } : null;
  }

  const direction = DIRECTION_BY_WEBHOOK[body.typeWebhook];
  return direction ? parseMessage(body, direction) : null;
}
