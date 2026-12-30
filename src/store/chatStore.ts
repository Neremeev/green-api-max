import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { StateStorage } from 'zustand/middleware';
import { GreenApiClient, GreenApiError, toUserMessage } from '../api/greenApi';
import { describeSettings } from '../services/instanceSettings';
import type { SettingsNotice } from '../services/instanceSettings';
import { parseNotification } from '../services/notificationParser';
import type { Contact, Credentials, Message } from '../types';
import { appendMessage, applyChatEvent, patchMessage } from '../utils/contacts';
import { createMessage } from '../utils/message';
import { markInterrupted, migratePersistedState } from './migrations';

export type ActionResult = { ok: true } | { ok: false; error: string };

/**
 * Весь чат — здесь. Правило одно: любое изменение читает состояние через get()
 * прямо перед set(). Запросы к GREEN-API длятся секунды, и за это время лента успевает измениться.
 */
export type ChatState = {
  credentials: Credentials | null;
  /** Состояние инстанса GREEN-API: authorized, notAuthorized, blocked, starting, suspended. */
  instanceState: string | null;
  contacts: Contact[];
  activeChatId: string | null;
  /** Проблема связи или учётных данных — показывается баннером. */
  connectionError: string | null;
  /** Что не так с настройками инстанса — подсказка с кнопкой. */
  settingsNotices: SettingsNotice[];
  /** Кнопку из подсказки уже нажали — ждём GREEN-API. */
  isFixingSettings: boolean;
  /** GREEN-API не смог изменить настройки. */
  settingsError: string | null;

  connect: (credentials: Credentials) => Promise<ActionResult>;
  disconnect: () => void;
  createChat: (phone: string) => Promise<ActionResult>;
  selectChat: (chatId: string) => void;
  sendMessage: (chatId: string, text: string) => Promise<void>;
  retryMessage: (chatId: string, messageId: string) => Promise<void>;
  /** Получает и обрабатывает одно уведомление. true — уведомление было. */
  receiveNotification: (signal?: AbortSignal) => Promise<boolean>;
  setConnectionError: (message: string | null) => void;
  /** Кнопка «Включить уведомления»: меняет настройку инстанса и перечитывает подсказки. */
  fixSettings: (notice: SettingsNotice) => Promise<void>;
};

type SessionState = Pick<
  ChatState,
  'credentials' | 'instanceState' | 'contacts' | 'activeChatId' | 'connectionError' | 'settingsNotices' | 'isFixingSettings' | 'settingsError'
>;

const emptySession = (): SessionState => ({
  credentials: null,
  instanceState: null,
  contacts: [],
  activeChatId: null,
  connectionError: null,
  settingsNotices: [],
  isFixingSettings: false,
  settingsError: null,
});

function memoryStorage(): StateStorage {
  const data: Record<string, string> = {};
  return {
    getItem: (name) => data[name] ?? null,
    setItem: (name, value) => {
      data[name] = value;
    },
    removeItem: (name) => {
      delete data[name];
    },
  };
}

function browserStorage(): StateStorage {
  try {
    return window.localStorage;
  } catch {
    return memoryStorage();
  }
}

export const useChatStore = create<ChatState>()(
  persist(
    (set, get) => {
      /** Отправляет своё сообщение и обновляет его статус, когда GREEN-API ответит. */
      const deliver = async (chatId: string, message: Message) => {
        const { credentials, contacts } = get();
        const contact = contacts.find((c) => c.chatId === chatId);
        if (!credentials || !contact) return;

        try {
          const idMessage = await new GreenApiClient(credentials).sendMessage(contact.chatId, message.text);
          // Пока шёл запрос, лента могла измениться — берём её заново
          set({
            contacts: patchMessage(get().contacts, chatId, message.id, (m) => ({
              ...m,
              idMessage,
              status: m.status === 'pending' ? 'sent' : m.status,
            })),
          });
        } catch (error) {
          set({ contacts: patchMessage(get().contacts, chatId, message.id, { status: 'error', error: toUserMessage(error) }) });
        }
      };

      return {
        ...emptySession(),

        connect: async (credentials) => {
          const client = new GreenApiClient(credentials);
          const [state, settings] = await Promise.allSettled([client.getStateInstance(), client.getSettings()]);

          if (state.status === 'rejected') {
            // С неверными данными работать нечем — ошибка остаётся в форме входа.
            if (state.reason instanceof GreenApiError && [400, 401, 403, 404].includes(state.reason.status)) {
              return { ok: false, error: state.reason.message };
            }
            // Сеть или лимит запросов — подключаемся, баннер опроса подскажет, что делать
            set({ ...emptySession(), credentials, connectionError: toUserMessage(state.reason) });
            return { ok: true };
          }

          // У нового инстанса уведомления выключены: без подсказки чат выглядит пустым
          const notices = settings.status === 'fulfilled' ? describeSettings(settings.value) : [];

          set({ ...emptySession(), credentials, instanceState: state.value, settingsNotices: notices });
          return { ok: true };
        },

        disconnect: () => set(emptySession()),

        createChat: async (phone) => {
          const { credentials, contacts } = get();
          if (!credentials) return { ok: false, error: 'Сначала подключитесь к GREEN-API.' };

          const phoneChatId = `${phone}@c.us`;
          const existing = contacts.find((c) => c.phone === phone || c.chatIds.includes(phoneChatId));
          if (existing) {
            set({ activeChatId: existing.chatId });
            return { ok: true };
          }

          // Дока GREEN-API советует сначала получить id чата и отправлять по нему:
          // ответы и статусы приходят с id, который назначил сервер, а не с номером телефона.
          let chatId = phoneChatId;
          try {
            const info = await new GreenApiClient(credentials).checkAccount(phone);
            if (info.state === 'notFound') {
              return { ok: false, error: 'На этом номере нет аккаунта MAX. Проверьте номер.' };
            }
            if (info.state === 'found' && info.chatId) chatId = info.chatId;
          } catch {
            // Проверка недоступна (лимит, сеть) — отправляем по номеру: ответ придёт по любому из двух id
          }

          if (!get().credentials) return { ok: false, error: 'Сначала подключитесь к GREEN-API.' };

          set({
            contacts: [
              ...get().contacts,
              { chatId, chatIds: chatId === phoneChatId ? [chatId] : [chatId, phoneChatId], phone, messages: [] },
            ],
            activeChatId: chatId,
          });
          return { ok: true };
        },

        selectChat: (chatId) => set({ activeChatId: chatId }),

        sendMessage: async (chatId, text) => {
          const body = text.trim();
          if (!body) return;

          const pending = createMessage(body, true, 'pending');
          set({ contacts: appendMessage(get().contacts, chatId, pending) });
          await deliver(chatId, pending);
        },

        retryMessage: async (chatId, messageId) => {
          const message = get().contacts.find((c) => c.chatId === chatId)?.messages.find((m) => m.id === messageId);
          if (!message) return;

          const reset = { ...message, status: 'pending' as const, error: undefined };
          set({ contacts: patchMessage(get().contacts, chatId, messageId, reset) });
          await deliver(chatId, reset);
        },

        receiveNotification: async (signal) => {
          const { credentials } = get();
          if (!credentials) return false;

          const client = new GreenApiClient(credentials);
          const notification = await client.receiveNotification(signal);
          if (!notification || !get().credentials) return false;

          const event = parseNotification(notification.body);
          if (event) {
            set(event.type === 'state' ? { instanceState: event.stateInstance } : { contacts: applyChatEvent(get().contacts, event) });
          }

          // Непонятные уведомления тоже удаляем — иначе застрянут в очереди и затормозят остальные
          await client.deleteNotification(notification.receiptId);
          return true;
        },

        setConnectionError: (message) => {
          if (get().connectionError !== message) set({ connectionError: message });
        },

        fixSettings: async (notice) => {
          const { credentials } = get();
          if (!credentials || !notice.fix) return;

          set({ isFixingSettings: true, settingsError: null });
          const client = new GreenApiClient(credentials);
          try {
            await client.updateSettings(notice.fix);
            set({ settingsNotices: describeSettings(await client.getSettings()) });
          } catch (error) {
            set({ settingsError: toUserMessage(error) });
          } finally {
            set({ isFixingSettings: false });
          }
        },
      };
    },
    {
      name: 'green-api-chat',
      version: 1,
      storage: createJSONStorage(browserStorage),
      partialize: ({ credentials, instanceState, contacts, activeChatId }) => ({
        credentials,
        instanceState,
        contacts,
        activeChatId,
      }),
      migrate: migratePersistedState,
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<ChatState>;
        return {
          ...current,
          ...saved,
          connectionError: null,
          contacts: markInterrupted(saved.contacts ?? []),
        };
      },
    },
  ),
);
