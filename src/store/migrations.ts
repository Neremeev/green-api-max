import type { Contact, Message } from '../types';
import type { ChatState } from './chatStore';

/** Сообщение и контакт в хранилище до версии 1: чат был привязан к «телефону», а не к chatId. */
interface LegacyMessage extends Message {
  chatId?: string;
}

interface LegacyContact {
  phone?: string;
  name?: string;
  messages?: LegacyMessage[];
}

/** Ключ старого контакта → идентификатор чата GREEN-API. */
function chatIdOf(contact: LegacyContact): string | null {
  const phone = contact.phone ?? '';
  return /^\d{11}$/.test(phone) ? `${phone}@c.us` : phone || null;
}

function toContact(contact: LegacyContact): Contact | null {
  const chatId = chatIdOf(contact);
  if (!chatId) return null;

  return {
    chatId,
    chatIds: [chatId],
    phone: chatId.endsWith('@c.us') ? contact.phone : undefined,
    name: contact.name,
    messages: (contact.messages ?? []).map(({ id, idMessage, text, fromMe, timestamp, status }) => ({
      id,
      idMessage,
      text,
      fromMe,
      timestamp,
      status,
    })),
  };
}

/** Переводит сохранённое в браузере состояние к текущей версии. */
export function migratePersistedState(persisted: unknown, version: number): ChatState {
  const state = (persisted && typeof persisted === 'object' ? persisted : {}) as Partial<ChatState> & {
    activePhone?: string;
  };
  if (version >= 1) return state as ChatState;

  // v0: чат был привязан к «телефону». Одиннадцать цифр — номер, остальное — внутренний id MAX.
  const legacy = Array.isArray(state.contacts) ? (state.contacts as unknown as LegacyContact[]) : [];
  const active = legacy.find((c) => c.phone === state.activePhone);

  // Состояние без действий: они появятся при слиянии с текущим состоянием стора
  const migrated: Partial<ChatState> = {
    credentials: state.credentials ?? null,
    instanceState: null,
    contacts: legacy.map(toContact).filter((c): c is Contact => c !== null),
    activeChatId: active ? chatIdOf(active) : null,
  };
  return migrated as ChatState;
}

/** После перезагрузки отправка уже не идёт — такие сообщения помечаем ошибкой, а не оставляем с часиками. */
export function markInterrupted(contacts: Contact[]): Contact[] {
  return contacts.map((contact) => ({
    ...contact,
    messages: contact.messages.map((m) =>
      m.status === 'pending' ? { ...m, status: 'error', error: 'Отправка прервана — страницу перезагрузили' } : m,
    ),
  }));
}
