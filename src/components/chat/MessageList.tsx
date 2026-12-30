import { useEffect, useMemo, useRef } from 'react';
import type { Message } from '../../types';
import { formatDayLabel } from '../../utils/chatUtils';
import { MessageBubble } from '../MessageBubble';

/** Если пользователь дальше этого расстояния от низа, новые сообщения не отрывают его от истории. */
const NEAR_BOTTOM_PX = 80;

type Row = { kind: 'day'; key: string; label: string } | { kind: 'message'; key: string; message: Message };

interface Props {
  messages: Message[];
  query: string;
  currentIdx: number;
  matchIds: string[];
  hasQuery: boolean;
  isSearchOpen: boolean;
  onRetry: (messageId: string) => void;
}

export function MessageList({
  messages,
  query,
  currentIdx,
  matchIds,
  hasQuery,
  isSearchOpen,
  onRetry,
}: Props) {
  const listRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  const rows = useMemo(() => {
    const result: Row[] = [];
    let previousDay = '';

    for (const message of messages) {
      const day = new Date(message.timestamp).toDateString();
      if (day !== previousDay) {
        result.push({ kind: 'day', key: `day-${day}-${message.id}`, label: formatDayLabel(message.timestamp) });
        previousDay = day;
      }
      result.push({ kind: 'message', key: message.id, message });
    }
    return result;
  }, [messages]);

  const handleScroll = () => {
    const el = listRef.current;
    if (el) stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
  };

  // Вниз — при открытии чата, когда пользователь сам у низа или написал сам.
  // Пока открыт поиск, ленту не дёргаем.
  useEffect(() => {
    const el = listRef.current;
    if (!el || isSearchOpen) return;

    const lastIsMine = messages[messages.length - 1]?.fromMe ?? false;
    if (stickToBottom.current || lastIsMine) el.scrollTop = el.scrollHeight;
  }, [messages, isSearchOpen]);

  // Переход к совпадению поиска
  useEffect(() => {
    if (!hasQuery) return;
    const target = matchIds[currentIdx] ? document.getElementById(`msg-${matchIds[currentIdx]}`) : null;
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [currentIdx, matchIds, hasQuery]);

  return (
    <div className="messages" ref={listRef} onScroll={handleScroll}>
      {messages.length === 0 && (
        <div className="messages-empty">Сообщений пока нет. Отправьте первое сообщение.</div>
      )}
      {hasQuery && matchIds.length === 0 && (
        <div className="messages-empty">Сообщений с «{query.trim()}» не найдено</div>
      )}

      {rows.map((row) =>
        row.kind === 'day' ? (
          <div key={row.key} className="day-separator">
            <span>{row.label}</span>
          </div>
        ) : (
          <MessageBubble key={row.key} message={row.message} query={query} onRetry={onRetry} />
        ),
      )}
    </div>
  );
}
