/** Учётные данные инстанса из личного кабинета GREEN-API. */
export interface Credentials {
  idInstance: string;
  apiTokenInstance: string;
}

/** Статус своего сообщения: от «отправляется» до «прочитано» или «ошибка». */
export type MessageStatus = 'pending' | 'sent' | 'delivered' | 'read' | 'error';

export interface Message {
  /** Локальный id: ключ списка и поиск сообщения, пока не пришёл ответ сервера. */
  id: string;
  /** id, который вернул GREEN-API. По нему приходит статус доставки. */
  idMessage?: string;
  text: string;
  fromMe: boolean;
  timestamp: number;
  status: MessageStatus;
  /** Текст ошибки отправки, если status === 'error'. */
  error?: string;
}

export interface Contact {
  /** Идентификатор чата GREEN-API — по нему отправляем сообщения. */
  chatId: string;
  /**
   * Все идентификаторы этого чата. В MAX один собеседник может приходить
   * и по номеру телефона (`79991234567@c.us`), и по внутреннему id (`10000000`).
   */
  chatIds: string[];
  /** Номер телефона собеседника, если известен. */
  phone?: string;
  name?: string;
  messages: Message[];
}

/** Тело уведомления из очереди GREEN-API. Заполнены не все поля — зависит от typeWebhook. */
export interface NotificationBody {
  typeWebhook: string;
  timestamp?: number;
  idMessage?: string;
  /** Только у статуса отправки: чат, в котором лежит сообщение. */
  chatId?: string;
  /** Только у статуса отправки: delivered, read, failed, suspended. */
  status?: string;
  /** Только у статуса отправки: пояснение от GREEN-API. */
  description?: string;
  /** Только у уведомления о смене состояния инстанса. */
  stateInstance?: string;
  senderData?: {
    chatId?: string;
    chatName?: string;
    chatType?: string;
    sender?: string;
    senderContactName?: string;
    senderName?: string;
    senderPhoneNumber?: number | string;
  };
  messageData?: {
    typeMessage?: string;
    textMessageData?: { textMessage?: string };
    extendedTextMessageData?: { text?: string };
    buttonsMessage?: { contentText?: string };
  };
}

export interface Notification {
  receiptId: number;
  body: NotificationBody;
}
