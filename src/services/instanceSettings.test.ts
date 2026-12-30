import { describe, expect, it } from 'vitest';
import type { InstanceSettings } from '../api/greenApi';
import { describeSettings } from './instanceSettings';

const ALL_ON: InstanceSettings = { webhookUrl: '', incomingWebhook: 'yes', outgoingWebhook: 'yes', stateWebhook: 'yes' };

/** Так выглядит новый инстанс MAX — значения из настоящего ответа getSettings. */
const FRESH_INSTANCE: InstanceSettings = {
  webhookUrl: '',
  incomingWebhook: 'no',
  outgoingWebhook: 'no',
  stateWebhook: 'no',
};

describe('describeSettings', () => {
  it('настройки не получены — подсказок нет', () => {
    expect(describeSettings(null)).toEqual([]);
  });

  it('всё включено — подсказок нет', () => {
    expect(describeSettings(ALL_ON)).toEqual([]);
  });

  it('новый инстанс: входящие выключены — ошибка с кнопкой', () => {
    expect(describeSettings(FRESH_INSTANCE)).toEqual([
      {
        id: 'incoming',
        level: 'error',
        text: 'В инстансе выключены уведомления о входящих сообщениях — ответы не приходят.',
        fix: { incomingWebhook: 'yes' },
        fixLabel: 'Включить уведомления',
      },
    ]);
  });

  it('входящие включены, статусы выключены — подсказка, не ошибка', () => {
    expect(describeSettings({ ...FRESH_INSTANCE, incomingWebhook: 'yes' })).toEqual([
      expect.objectContaining({ id: 'statuses', level: 'info', fix: { outgoingWebhook: 'yes' } }),
    ]);
  });

  it('задан webhook URL — исправлять можно только в кабинете, кнопки нет', () => {
    const [notice] = describeSettings({ ...ALL_ON, webhookUrl: 'https://example.com/hook' });

    expect(notice).toMatchObject({ id: 'webhookUrl', level: 'error' });
    expect(notice.fix).toBeUndefined();
  });

  it('незнакомые значения не считают ошибкой', () => {
    expect(describeSettings({})).toEqual([]);
    expect(describeSettings({ incomingWebhook: 'maybe' })).toEqual([]);
  });
});
