import { useMemo, useState } from 'react';
import type { Chat } from '../hooks/useChat';
import { formatListTime } from '../utils/chatUtils';
import { contactPreview, contactTitle, sortByActivity } from '../utils/contacts';
import { Avatar } from './Avatar';
import { MessageStatusIcon } from './MessageStatusIcon';
import { PlusIcon } from './icons';

interface Props {
  chat: Chat;
  onNewChat: () => void;
}

export function Sidebar({ chat, onNewChat }: Props) {
  const [query, setQuery] = useState('');

  const visible = useMemo(() => {
    const sorted = sortByActivity(chat.contacts);
    const q = query.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter((contact) =>
      [contact.name, contact.phone, contact.chatId].some((value) => value?.toLowerCase().includes(q)),
    );
  }, [chat.contacts, query]);

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <span className="sidebar-title">Чаты</span>
        <button type="button" className="sidebar-new" onClick={onNewChat} aria-label="Новый чат" title="Новый чат">
          <PlusIcon size={16} />
        </button>
      </div>

      <div className="sidebar-search">
        <input
          className="search-input"
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Найти"
          aria-label="Поиск по чатам"
        />
      </div>

      <ul className="chat-list">
        {chat.contacts.length === 0 && <li className="chat-list-empty">Чатов пока нет</li>}
        {chat.contacts.length > 0 && visible.length === 0 && (
          <li className="chat-list-empty">Ничего не найдено</li>
        )}

        {visible.map((contact) => {
          const last = contact.messages[contact.messages.length - 1];
          return (
            <li key={contact.chatId}>
              <button
                type="button"
                className={`chat-item ${chat.activeChat?.chatId === contact.chatId ? 'active' : ''}`}
                onClick={() => chat.selectChat(contact.chatId)}
              >
                <Avatar id={contact.chatId} />
                <span className="chat-item-info">
                  <span className="chat-item-top">
                    <span className="chat-item-name">{contactTitle(contact)}</span>
                    <span className="chat-item-meta">
                      {last?.fromMe && <MessageStatusIcon status={last.status} />}
                      {last && <span className="chat-item-time">{formatListTime(last.timestamp)}</span>}
                    </span>
                  </span>
                  <span className="chat-item-preview">{contactPreview(contact)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
