import { useState } from 'react';
import type { FormEvent } from 'react';
import { SendIcon } from '../icons';

interface Props {
  onSend: (text: string) => void;
}

export function Composer({ onSend }: Props) {
  const [text, setText] = useState('');
  const canSend = text.trim().length > 0;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSend) return;

    onSend(text);
    setText('');
  };

  return (
    <form className="composer" onSubmit={handleSubmit}>
      <input
        className="composer-input"
        type="text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Сообщение"
        aria-label="Сообщение"
        autoComplete="off"
      />
      <button
        type="submit"
        className="composer-send"
        disabled={!canSend}
        aria-label="Отправить сообщение"
        title="Отправить"
      >
        <SendIcon size={18} />
      </button>
    </form>
  );
}
