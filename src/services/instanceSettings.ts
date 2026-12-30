import type { InstanceSettings } from '../api/greenApi';

export interface SettingsNotice {
  id: 'webhookUrl' | 'incoming' | 'statuses';
  /** error — без этого ответы не приходят; info — чат работает, но без статусов. */
  level: 'error' | 'info';
  text: string;
  /** Что изменить кнопкой. Нет — исправить можно только в кабинете. */
  fix?: Partial<InstanceSettings>;
  fixLabel?: string;
}

/**
 * Сравнивает настройки инстанса с теми, что нужны приложению.
 * У нового инстанса GREEN-API уведомления выключены — без подсказки чат выглядит «сломанным».
 * Проверяем только явное «no»: незнакомые значения не трогаем, чтобы не пугать ложным предупреждением.
 */
export function describeSettings(settings: InstanceSettings | null): SettingsNotice[] {
  if (!settings) return [];

  const notices: SettingsNotice[] = [];

  if (settings.webhookUrl?.trim()) {
    notices.push({
      id: 'webhookUrl',
      level: 'error',
      text: 'В настройках инстанса задан webhook URL — уведомления уходят на ваш сервер, а не в приложение. Очистите его в кабинете GREEN-API.',
    });
  }

  if (settings.incomingWebhook === 'no') {
    notices.push({
      id: 'incoming',
      level: 'error',
      text: 'В инстансе выключены уведомления о входящих сообщениях — ответы не приходят.',
      fix: { incomingWebhook: 'yes' },
      fixLabel: 'Включить уведомления',
    });
  } else if (settings.outgoingWebhook === 'no') {
    notices.push({
      id: 'statuses',
      level: 'info',
      text: 'В инстансе выключены уведомления о статусах — «доставлено» и «прочитано» не появятся.',
      fix: { outgoingWebhook: 'yes' },
      fixLabel: 'Включить статусы',
    });
  }

  return notices;
}
