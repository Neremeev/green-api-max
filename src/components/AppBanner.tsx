interface Props {
  connectionError: string | null;
  instanceState: string | null;
}

/** Что означает состояние инстанса из getStateInstance для пользователя. */
const STATE_MESSAGES: Record<string, string> = {
  notAuthorized: 'Инстанс не авторизован. Отсканируйте QR-код в кабинете GREEN-API — сообщения уйдут после авторизации.',
  blocked: 'Аккаунт заблокирован в мессенджере.',
  starting: 'Инстанс запускается, подождите немного.',
  suspended: 'На аккаунте ограничения: сообщения доставляются только сохранённым контактам.',
  pendingPassword: 'Завершите авторизацию: введите пароль двухфакторной аутентификации в кабинете GREEN-API.',
};

/** Полоса над чатом: проблема связи или состояние инстанса, пока оно не «authorized». */
export function AppBanner({ connectionError, instanceState }: Props) {
  if (connectionError) {
    return (
      <div className="app-banner app-banner-error" role="alert">
        {connectionError}
      </div>
    );
  }

  const warning = instanceState && instanceState !== 'authorized' ? STATE_MESSAGES[instanceState] : undefined;
  if (!warning) return null;

  return (
    <div className="app-banner app-banner-warn" role="status">
      {warning}
    </div>
  );
}
