import type { ChatEvent } from '../services/notificationParser';
import type { Contact, Message, MessageStatus } from '../types';
import { formatPhoneMask } from './chatUtils';

type MessageEvent = Extract<ChatEvent, { type: 'message' }>;
type StatusEvent = Extract<ChatEvent, { type: 'status' }>;

/** Статус своего сообщения по возрастанию: часики → отправлено → доставлено → прочитано. */
const STATUS_RANK: Record<MessageStatus, number> = {
  pending: 0,
  sent: 1,
  delivered: 2,
  read: 3,
  error: 4,
};

function withMessages(contact: Contact, messages: Message[]): Contact {
  return messages === contact.messages ? contact : { ...contact, messages };
}

function replaceMessage(contact: Contact, messageId: string, update: (message: Message) => Message): Contact {
  const index = contact.messages.findIndex((m) => m.id === messageId);
  if (index === -1) return contact;

  const messages = [...contact.messages];
  messages[index] = update(messages[index]);
  return withMessages(contact, messages);
}

function updateContact(contacts: Contact[], index: number, update: (contact: Contact) => Contact): Contact[] {
  const next = [...contacts];
  next[index] = update(next[index]);
  return next;
}

function isSameMessage(a: Message, b: Message): boolean {
  return a.id === b.id || (a.idMessage !== undefined && a.idMessage === b.idMessage);
}

function contactFrom(event: MessageEvent): Contact {
  return {
    chatId: event.chatId,
    chatIds: [event.chatId],
    phone: event.direction === 'incoming' ? event.phone : undefined,
    name: event.name,
    messages: [event.message],
  };
}

function mergeMessage(contact: Contact, event: MessageEvent): Contact {
  const { message } = event;
  const named = contact.name ? contact : { ...contact, name: event.name };

  // Сообщение уже в ленте — например, своё, которое успело получить idMessage раньше уведомления.
  if (contact.messages.some((m) => isSameMessage(m, message))) return named;

  if (event.direction === 'outgoingApi') {
    // Мы сами отправили это сообщение, и оно уже стоит в ленте с часиками — второго не нужно.
    const twinId = contact.messages.find((m) => m.fromMe && !m.idMessage && m.status === 'pending' && m.text === message.text)?.id;
    if (twinId) {
      return replaceMessage(named, twinId, (m) => ({ ...m, idMessage: message.idMessage, status: 'sent' }));
    }
  }

  return { ...named, messages: [...contact.messages, message] };
}

/** Статус двигается только вперёд: «прочитано» не может снова стать «доставлено». */
function movesForward(current: MessageStatus, next: StatusEvent): boolean {
  if (next.status === 'error') return current !== 'delivered' && current !== 'read';
  return STATUS_RANK[next.status] > STATUS_RANK[current];
}

/** Применяет событие GREEN-API к списку чатов. Не меняет исходный массив. */
export function applyChatEvent(contacts: Contact[], event: ChatEvent): Contact[] {
  if (event.type === 'state') return contacts;

  if (event.type === 'status') {
    let changed = false;
    const next = contacts.map((contact) => {
      const index = contact.messages.findIndex((m) => m.fromMe && m.idMessage === event.idMessage);
      if (index === -1 || !movesForward(contact.messages[index].status, event)) return contact;

      changed = true;
      return replaceMessage(contact, contact.messages[index].id, (m) =>
        event.status === 'error' ? { ...m, status: 'error', error: event.error } : { ...m, status: event.status },
      );
    });
    return changed ? next : contacts;
  }

  const byChatId = contacts.findIndex((c) => c.chatIds.includes(event.chatId));
  if (byChatId !== -1) return updateContact(contacts, byChatId, (c) => mergeMessage(c, event));

  // Ответ пришёл с другим id, чем чат создан у нас, — узнаём собеседника по номеру и запоминаем второй id.
  if (event.direction === 'incoming' && event.phone) {
    const byPhone = contacts.findIndex((c) => c.phone === event.phone);
    if (byPhone !== -1) {
      return updateContact(contacts, byPhone, (c) => mergeMessage({ ...c, chatIds: [...c.chatIds, event.chatId] }, event));
    }
  }

  return [...contacts, contactFrom(event)];
}

/** Ставит своё сообщение в ленту, не дожидаясь ответа сервера. */
export function appendMessage(contacts: Contact[], chatId: string, message: Message): Contact[] {
  const index = contacts.findIndex((c) => c.chatId === chatId);
  if (index === -1) return contacts;
  return updateContact(contacts, index, (c) => withMessages(c, [...c.messages, message]));
}

/** Меняет своё сообщение по локальному id: статус, idMessage, текст ошибки. */
export function patchMessage(
  contacts: Contact[],
  chatId: string,
  messageId: string,
  patch: Partial<Message> | ((message: Message) => Message),
): Contact[] {
  const index = contacts.findIndex((c) => c.chatId === chatId);
  if (index === -1) return contacts;
  return updateContact(contacts, index, (c) =>
    replaceMessage(c, messageId, (m) => (typeof patch === 'function' ? patch(m) : { ...m, ...patch })),
  );
}

function lastActivity(contact: Contact): number {
  return contact.messages[contact.messages.length - 1]?.timestamp ?? 0;
}

/** Чаты по свежести последнего сообщения; без сообщений — в конце, в порядке создания. */
export function sortByActivity(contacts: Contact[]): Contact[] {
  return [...contacts].sort((a, b) => lastActivity(b) - lastActivity(a));
}

/** Имя собеседника, а если его нет — номер или id чата. */
export function contactTitle(contact: Contact): string {
  return contact.name ?? contactPhoneLabel(contact) ?? contact.chatId;
}

export function contactPhoneLabel(contact: Contact): string | undefined {
  return contact.phone ? formatPhoneMask(contact.phone) : undefined;
}

/** Первая строка чата в списке: как в MAX — направление и текст. */
export function contactPreview(contact: Contact): string {
  const last = contact.messages[contact.messages.length - 1];
  if (!last) return 'Нет сообщений';
  return `${last.fromMe ? 'Вы: ' : ''}${last.text.replace(/\s+/g, ' ')}`;
}
