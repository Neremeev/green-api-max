import type { ReactNode } from 'react';
import type { Message } from '../types';
import { formatTime, highlight, linkify } from '../utils/chatUtils';
import { MessageStatusIcon } from './MessageStatusIcon';

interface Props {
  message: Message;
  query?: string;
  onRetry?: (messageId: string) => void;
}

/** Подсветка совпадений поиска внутри одного куска текста. */
function withHighlight(text: string, query: string): ReactNode {
  const fragments = highlight(text, query);
  if (!fragments) return text;
  return fragments.map((fragment, index) =>
    fragment.match ? <mark key={index}>{fragment.text}</mark> : <span key={index}>{fragment.text}</span>,
  );
}

/** Текст сообщения: адреса — ссылки, совпадения поиска подсвечены. */
function renderText(text: string, query: string): ReactNode {
  const tokens = linkify(text);
  if (tokens.length === 0) return withHighlight(text, query);

  return tokens.map((token, index) =>
    token.href ? (
      <a key={index} href={token.href} target="_blank" rel="noopener noreferrer">
        {withHighlight(token.text, query)}
      </a>
    ) : (
      <span key={index}>{withHighlight(token.text, query)}</span>
    ),
  );
}

export function MessageBubble({ message, query = '', onRetry }: Props) {
  return (
    <div className={message.fromMe ? 'bubble bubble-out' : 'bubble bubble-in'} id={`msg-${message.id}`}>
      <div className="bubble-text">{renderText(message.text, query)}</div>

      <div className="bubble-meta">
        <span className="bubble-time">{formatTime(message.timestamp)}</span>
        {message.fromMe && <MessageStatusIcon status={message.status} title={message.error} />}
      </div>

      {message.fromMe && message.status === 'error' && (
        <div className="bubble-error">
          <span>{message.error ?? 'Не отправлено'}</span>
          {onRetry && (
            <button type="button" className="bubble-retry" onClick={() => onRetry(message.id)}>
              Повторить
            </button>
          )}
        </div>
      )}
    </div>
  );
}
