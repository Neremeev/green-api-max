import type { MessageStatus } from '../types';
import { ClockIcon } from './icons';

const TITLES: Record<MessageStatus, string> = {
  pending: 'Отправляется',
  sent: 'Отправлено',
  delivered: 'Доставлено',
  read: 'Прочитано',
  error: 'Ошибка отправки',
};

/** Статус своего сообщения: часики → ✓ → ✓✓ → ✓✓ (прочитано); ✕ — не отправлено. */
export function MessageStatusIcon({ status, title }: { status: MessageStatus; title?: string }) {
  return (
    <span className={`status status-${status}`} title={title ?? TITLES[status]}>
      {status === 'pending' ? <ClockIcon size={12} /> : status === 'error' ? '✕' : status === 'sent' ? '✓' : '✓✓'}
    </span>
  );
}
