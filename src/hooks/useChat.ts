import { useChatStore } from '../store/chatStore';
import type { Contact } from '../types';

/** Всё, что нужно экрану: состояние чата и действия с ним. */
export type Chat = ReturnType<typeof useChat>;

/**
 * Опрос GREEN-API живёт отдельно — в useNotificationPolling: он вызывается один раз, в App.
 */
export function useChat() {
  const credentials = useChatStore((s) => s.credentials);
  const instanceState = useChatStore((s) => s.instanceState);
  const contacts = useChatStore((s) => s.contacts);
  const activeChatId = useChatStore((s) => s.activeChatId);
  const connectionError = useChatStore((s) => s.connectionError);
  const settingsNotices = useChatStore((s) => s.settingsNotices);
  const isFixingSettings = useChatStore((s) => s.isFixingSettings);
  const settingsError = useChatStore((s) => s.settingsError);
  const connect = useChatStore((s) => s.connect);
  const disconnect = useChatStore((s) => s.disconnect);
  const createChat = useChatStore((s) => s.createChat);
  const selectChat = useChatStore((s) => s.selectChat);
  const sendMessage = useChatStore((s) => s.sendMessage);
  const retryMessage = useChatStore((s) => s.retryMessage);
  const fixSettings = useChatStore((s) => s.fixSettings);

  const activeChat: Contact | null = contacts.find((c) => c.chatId === activeChatId) ?? null;

  return {
    isConnected: credentials !== null,
    idInstance: credentials?.idInstance ?? '',
    instanceState,
    contacts,
    activeChat,
    connectionError,
    settingsNotices,
    isFixingSettings,
    settingsError,
    connect,
    disconnect,
    createChat,
    selectChat,
    sendMessage,
    retryMessage,
    fixSettings,
  };
}
