import { useState } from 'react';
import { AppBanner } from './components/AppBanner';
import { ChatWindow } from './components/ChatWindow';
import { CredentialsPanel } from './components/CredentialsPanel';
import { EmptyState } from './components/EmptyState';
import { NavRail } from './components/NavRail';
import { NewChatModal } from './components/NewChatModal';
import { Sidebar } from './components/Sidebar';
import { useChat } from './hooks/useChat';
import { useNotificationPolling } from './hooks/useNotificationPolling';
import type { Credentials } from './types';

/** Какое окно открыто поверх чата. */
type Overlay = 'none' | 'auth' | 'settings' | 'newChat';

export default function App() {
  const chat = useChat();
  useNotificationPolling();

  const [overlay, setOverlay] = useState<Overlay>(chat.isConnected ? 'none' : 'auth');

  // Действия возвращают текст ошибки, если что-то не удалось, — тогда окно остаётся открытым
  const handleConnect = async (credentials: Credentials): Promise<string | null> => {
    const result = await chat.connect(credentials);
    if (!result.ok) return result.error;

    setOverlay('newChat');
    return null;
  };

  const handleCreateChat = async (phone: string): Promise<string | null> => {
    const result = await chat.createChat(phone);
    if (!result.ok) return result.error;

    setOverlay('none');
    return null;
  };

  const handleDisconnect = () => {
    chat.disconnect();
    setOverlay('auth');
  };

  const openNewChat = () => setOverlay(chat.isConnected ? 'newChat' : 'auth');

  return (
    <div className="app">
      <NavRail onOpenSettings={() => setOverlay(chat.isConnected ? 'settings' : 'auth')} />
      <Sidebar chat={chat} onNewChat={openNewChat} />

      <main className="chat-area">
        <AppBanner
          connectionError={chat.connectionError}
          instanceState={chat.instanceState}
          notices={chat.settingsNotices}
          isFixing={chat.isFixingSettings}
          settingsError={chat.settingsError}
          onFix={(notice) => {
            chat.fixSettings(notice);
          }}
        />

        {!chat.isConnected ? (
          <EmptyState
            hint="Войдите с учётными данными GREEN-API, чтобы начать общение"
            actionLabel="Войти"
            onAction={() => setOverlay('auth')}
          />
        ) : chat.activeChat ? (
          <ChatWindow key={chat.activeChat.chatId} chat={chat} />
        ) : (
          <EmptyState hint="Создайте чат, чтобы начать общение" actionLabel="Новый чат" onAction={openNewChat} />
        )}
      </main>

      {overlay === 'auth' && (
        <CredentialsPanel
          mode="auth"
          onClose={() => setOverlay('none')}
          onConnect={handleConnect}
          onDisconnect={handleDisconnect}
        />
      )}

      {overlay === 'settings' && (
        <CredentialsPanel
          mode="settings"
          idInstance={chat.idInstance}
          onClose={() => setOverlay('none')}
          onConnect={handleConnect}
          onDisconnect={handleDisconnect}
        />
      )}

      {overlay === 'newChat' && <NewChatModal onClose={() => setOverlay('none')} onCreate={handleCreateChat} />}
    </div>
  );
}
