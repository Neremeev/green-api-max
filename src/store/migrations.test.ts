import { describe, expect, it } from 'vitest';
import type { Contact } from '../types';
import { markInterrupted, migratePersistedState } from './migrations';

describe('migratePersistedState', () => {
  it('старый формат (чат по «телефону»): одиннадцать цифр — номер, остальное — внутренний id', () => {
    const legacy = {
      credentials: { idInstance: '1101000000', apiTokenInstance: 'token' },
      isConnected: true,
      activePhone: '196998690',
      contacts: [
        { phone: '79000000001', messages: [{ id: '1', chatId: '79000000001', text: 'Привет', fromMe: false, timestamp: 1, status: 'sent' }] },
        { phone: '196998690', name: 'Николай', messages: [{ id: '2', chatId: '196998690', text: '!', fromMe: true, timestamp: 2, status: 'pending' }] },
        { name: 'битая запись', messages: [] },
      ],
    };

    const state = migratePersistedState(legacy, 0) as unknown as { activeChatId: string | null; contacts: Contact[] };

    expect(state.contacts).toEqual([
      {
        chatId: '79000000001@c.us',
        chatIds: ['79000000001@c.us'],
        phone: '79000000001',
        name: undefined,
        messages: [{ id: '1', idMessage: undefined, text: 'Привет', fromMe: false, timestamp: 1, status: 'sent' }],
      },
      {
        chatId: '196998690',
        chatIds: ['196998690'],
        phone: undefined,
        name: 'Николай',
        messages: [{ id: '2', idMessage: undefined, text: '!', fromMe: true, timestamp: 2, status: 'pending' }],
      },
    ]);
    expect(state.activeChatId).toBe('196998690');
  });

  it('текущую версию отдаёт как есть', () => {
    const current = { credentials: null, instanceState: null, contacts: [], activeChatId: null };

    expect(migratePersistedState(current, 1)).toBe(current);
  });

  it('пустое хранилище не роняет', () => {
    expect(migratePersistedState(undefined, 0)).toMatchObject({ credentials: null, contacts: [], activeChatId: null });
  });
});

describe('markInterrupted', () => {
  it('сообщения с часиками после перезагрузки становятся ошибкой, остальные не трогает', () => {
    const contacts: Contact[] = [
      {
        chatId: 'x',
        chatIds: ['x'],
        messages: [
          { id: 'a', text: 'Жду', fromMe: true, timestamp: 1, status: 'pending' },
          { id: 'b', text: 'Ушло', fromMe: true, timestamp: 2, status: 'sent' },
          { id: 'c', text: 'Ответ', fromMe: false, timestamp: 3, status: 'sent' },
        ],
      },
    ];

    const [contact] = markInterrupted(contacts);

    expect(contact.messages.map((m) => m.status)).toEqual(['error', 'sent', 'sent']);
    expect(contact.messages[0].error).toBe('Отправка прервана — страницу перезагрузили');
    expect(contacts[0].messages[0].status).toBe('pending');
  });
});
