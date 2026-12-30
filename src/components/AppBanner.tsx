import type { SettingsNotice } from '../services/instanceSettings';

interface Props {
  connectionError: string | null;
  instanceState: string | null;
  /** Настройки инстанса, которых не хватает, — с кнопкой, если их можно включить отсюда. */
  notices: SettingsNotice[];
  isFixing: boolean;
  settingsError: string | null;
  onFix: (notice: SettingsNotice) => void;
}

/** Что означает состояние инстанса из getStateInstance для пользователя. */
const STATE_MESSAGES: Record<string, string> = {
  notAuthorized: 'Инстанс не авторизован. Отсканируйте QR-код в кабинете GREEN-API — сообщения уйдут после авторизации.',
  blocked: 'Аккаунт заблокирован в мессенджере.',
  starting: 'Инстанс запускается, подождите немного.',
  suspended: 'На аккаунте ограничения: сообщения доставляются только сохранённым контактам.',
  pendingPassword: 'Завершите авторизацию: введите пароль двухфакторной аутентификации в кабинете GREEN-API.',
};

const CONSOLE_URL = 'https://console.green-api.com';

/** Полосы над чатом: проблемы связи, настройки инстанса, состояние инстанса. */
export function AppBanner({ connectionError, instanceState, notices, isFixing, settingsError, onFix }: Props) {
  const stateWarning = instanceState && instanceState !== 'authorized' ? STATE_MESSAGES[instanceState] : undefined;

  return (
    <>
      {connectionError && (
        <div className="app-banner app-banner-error" role="alert">
          {connectionError}
        </div>
      )}

      {notices.map((notice) => (
        <div key={notice.id} className={`app-banner app-banner-${notice.level}`} role={notice.level === 'error' ? 'alert' : 'status'}>
          <span className="app-banner-text">{notice.text}</span>
          {notice.fix ? (
            <button
              type="button"
              className="banner-action"
              onClick={() => onFix(notice)}
              disabled={isFixing}
            >
              {isFixing ? 'Сохраняем…' : notice.fixLabel}
            </button>
          ) : (
            <a className="banner-action" href={CONSOLE_URL} target="_blank" rel="noopener noreferrer">
              Открыть кабинет
            </a>
          )}
        </div>
      ))}

      {settingsError && (
        <div className="app-banner app-banner-error" role="alert">
          {settingsError}
        </div>
      )}

      {stateWarning && (
        <div className="app-banner app-banner-warn" role="status">
          {stateWarning}
        </div>
      )}
    </>
  );
}
