import type { Message } from '../types';
import type { Chat } from '../hooks/useChat';
import { useMessageSearch } from '../hooks/useMessageSearch';
import { ChatHeader } from './chat/ChatHeader';
import { Composer } from './chat/Composer';
import { MessageList } from './chat/MessageList';
import { MessageSearch } from './chat/MessageSearch';

interface Props {
  chat: Chat;
}

const NO_MESSAGES: Message[] = [];

/** Открытый чат: шапка, поиск, лента, поле ввода. */
export function ChatWindow({ chat }: Props) {
  const contact = chat.activeChat;
  const messages = contact?.messages ?? NO_MESSAGES;
  const search = useMessageSearch({ messages });

  if (!contact) return null;

  return (
    <div className="chat-window">
      <ChatHeader contact={contact} onSearchOpen={search.open} />

      {search.isSearchOpen && (
        <MessageSearch
          value={search.query}
          onChange={search.updateQuery}
          total={search.total}
          currentIdx={search.currentIdx}
          onPrev={search.goPrev}
          onNext={search.goNext}
          onClose={search.close}
        />
      )}

      <MessageList
        messages={messages}
        query={search.query}
        currentIdx={search.currentIdx}
        matchIds={search.matchIds}
        hasQuery={search.hasQuery}
        isSearchOpen={search.isSearchOpen}
        onRetry={(messageId) => {
          chat.retryMessage(contact.chatId, messageId);
        }}
      />

      <Composer
        onSend={(text) => {
          chat.sendMessage(contact.chatId, text);
        }}
      />
    </div>
  );
}
