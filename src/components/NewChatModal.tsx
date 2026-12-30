import { useState } from 'react';
import type { FormEvent } from 'react';
import { formatPhoneMask, normalizePhone } from '../utils/chatUtils';
import { Modal } from './Modal';

interface Props {
  onClose: () => void;
  /** Возвращает текст ошибки или null, если чат создан. */
  onCreate: (phone: string) => Promise<string | null>;
}

export function NewChatModal({ onClose, onCreate }: Props) {
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    const normalized = normalizePhone(phone);
    if (normalized.length !== 11) {
      setError('Введите номер телефона в формате 7XXXXXXXXXX');
      return;
    }

    setIsCreating(true);
    const message = await onCreate(normalized);
    setIsCreating(false);
    if (message) setError(message);
  };

  return (
    <Modal title="Новый чат" onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <label className="field">
          <span>Номер телефона получателя</span>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(formatPhoneMask(e.target.value))}
            placeholder="+7 (900) 123-45-67"
            autoComplete="off"
            autoFocus
          />
        </label>

        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Отмена
          </button>
          <button type="submit" className="btn btn-primary" disabled={isCreating}>
            {isCreating ? 'Создаём…' : 'Создать чат'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
