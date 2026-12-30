import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Credentials } from '../types';
import { Modal } from './Modal';

interface Props {
  /** auth — вход, settings — настройки подключённого аккаунта. */
  mode: 'auth' | 'settings';
  idInstance?: string;
  onClose: () => void;
  /** Возвращает текст ошибки или null, если подключение удалось. */
  onConnect: (credentials: Credentials) => Promise<string | null>;
  onDisconnect: () => void;
}

export function CredentialsPanel({ mode, idInstance = '', onClose, onConnect, onDisconnect }: Props) {
  const [fieldId, setFieldId] = useState('');
  const [token, setToken] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);

  if (mode === 'settings') {
    return (
      <Modal title="Настройки" onClose={onClose}>
        <dl className="settings-list">
          <dt>idInstance</dt>
          <dd>{idInstance}</dd>
          <dt>Мессенджер</dt>
          <dd>MAX через GREEN-API</dd>
        </dl>
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Закрыть
          </button>
          <button type="button" className="btn btn-danger" onClick={onDisconnect}>
            Выйти
          </button>
        </div>
        <p className="hint">После выхода учётные данные и история чатов удаляются из этого браузера.</p>
      </Modal>
    );
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    const credentials: Credentials = { idInstance: fieldId.trim(), apiTokenInstance: token.trim() };
    if (!/^\d+$/.test(credentials.idInstance)) {
      setError('idInstance — это число из личного кабинета GREEN-API');
      return;
    }
    if (!credentials.apiTokenInstance) {
      setError('Заполните apiTokenInstance');
      return;
    }

    setIsConnecting(true);
    const message = await onConnect(credentials);
    setIsConnecting(false);
    if (message) setError(message);
  };

  return (
    <Modal title="Вход в GREEN-API" onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <label className="field">
          <span>idInstance</span>
          <input
            type="text"
            inputMode="numeric"
            value={fieldId}
            onChange={(e) => setFieldId(e.target.value)}
            placeholder="1234567890"
            autoComplete="off"
            autoFocus
          />
        </label>

        <label className="field">
          <span>apiTokenInstance</span>
          <input
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="Токен инстанса"
            autoComplete="off"
          />
        </label>

        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}

        <div className="modal-actions">
          <button type="submit" className="btn btn-primary" disabled={isConnecting}>
            {isConnecting ? 'Подключаемся…' : 'Подключиться'}
          </button>
        </div>
      </form>

      <p className="hint">
        Оба значения — в личном кабинете{' '}
        <a href="https://console.green-api.com" target="_blank" rel="noopener noreferrer">
          console.green-api.com
        </a>
        , в карточке инстанса.
      </p>
    </Modal>
  );
}
