import type { KeyboardEvent } from 'react';
import { ArrowDownIcon, ArrowUpIcon, CloseIcon, SearchIcon } from '../icons';

interface Props {
  value: string;
  onChange: (value: string) => void;
  total: number;
  currentIdx: number;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
}

export function MessageSearch({
  value,
  onChange,
  total,
  currentIdx,
  onPrev,
  onNext,
  onClose,
}: Props) {
  const hasQuery = value.trim().length > 0;

  // Enter — к следующему совпадению, Shift+Enter — к предыдущему, Esc — закрыть поиск
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (event.shiftKey) onPrev();
    else onNext();
  };

  return (
    <div className="msg-search">
      <div className="msg-search-box">
        <SearchIcon className="msg-search-icon" size={16} />
        <input
          className="msg-search-input"
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Поиск по сообщениям"
          aria-label="Поиск по сообщениям"
          autoFocus
        />
      </div>

      {hasQuery && (
        <span className="msg-search-count">
          {total > 0 ? `${currentIdx + 1} / ${total}` : '0 / 0'}
        </span>
      )}

      <div className="msg-search-nav">
        <button type="button" className="icon-btn" onClick={onPrev} disabled={total === 0} aria-label="Предыдущее совпадение">
          <ArrowUpIcon size={18} />
        </button>
        <button type="button" className="icon-btn" onClick={onNext} disabled={total === 0} aria-label="Следующее совпадение">
          <ArrowDownIcon size={18} />
        </button>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Закрыть поиск">
          <CloseIcon size={18} />
        </button>
      </div>
    </div>
  );
}
