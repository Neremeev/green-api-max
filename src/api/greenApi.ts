import type { Credentials, Notification } from '../types';

const API_BASE = 'https://api.green-api.com';
const REQUEST_TIMEOUT_MS = 30_000;
/** receiveTimeout в запросе — 5 секунд, плюс запас на сеть. */
const POLL_TIMEOUT_MS = 15_000;

/** Ошибка GREEN-API: status — HTTP-код (0 — сеть), message — текст для пользователя. */
export class GreenApiError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
    this.name = 'GreenApiError';
  }
}

/** Запрос отменён нами — вышли из аккаунта. Это не ошибка, показывать её не нужно. */
export class AbortedError extends Error {
  constructor() {
    super('Запрос отменён');
    this.name = 'AbortError';
  }
}

/**
 * Результат проверки номера:
 * found — аккаунт есть (и известен id чата), notFound — аккаунта нет,
 * unavailable — проверить не удалось: инстанс не готов, лимит проверок.
 */
export type CheckAccountResult =
  | { state: 'found'; chatId: string | null }
  | { state: 'notFound' }
  | { state: 'unavailable'; reason: string };

/** Настройки инстанса, от которых зависит, приходят ли уведомления в приложение. */
export interface InstanceSettings {
  /** Адрес вебхука. Для получения по HTTP API должен быть пустым. */
  webhookUrl?: string;
  /** Уведомления о входящих сообщениях: yes / no. У нового инстанса выключены. */
  incomingWebhook?: string;
  /** Уведомления о статусах отправки: delivered, read, failed. */
  outgoingWebhook?: string;
  /** Уведомления о смене состояния авторизации инстанса. */
  stateWebhook?: string;
}

/** Известные ответы GREEN-API на английском — и их русский перевод. */
const KNOWN_ERRORS: ReadonlyArray<readonly [RegExp, string]> = [
  [/custom webhook url is set/i, 'В настройках инстанса задан webhook URL. Очистите его в кабинете GREEN-API и подождите около минуты.'],
  [/not authorized/i, 'Инстанс не авторизован. Отсканируйте QR-код в кабинете GREEN-API.'],
  [/starting process/i, 'Инстанс запускается. Повторите через несколько секунд.'],
  [/account is expired/i, 'Срок действия инстанса истёк. Продлите его в кабинете GREEN-API.'],
  [/instance is deleted/i, 'Инстанс удалён. Проверьте idInstance.'],
  [/account is suspended/i, 'На аккаунте ограничения: отправка только сохранённым контактам.'],
  [/contact info limit/i, 'Слишком много проверок номеров. Попробуйте позже.'],
];

function descriptionOf(value: unknown): string | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { description } = value as { description?: unknown };
  return typeof description === 'string' && description.trim() ? description.trim() : undefined;
}

/** Достаёт из тела ошибки GREEN-API то, что можно показать человеку. */
function pickDetail(data: unknown): string | undefined {
  if (typeof data === 'string') return data.trim() || undefined;
  if (!data || typeof data !== 'object') return undefined;

  const body = data as Record<string, unknown>;
  const quota = body.invokeStatus;
  if (quota && typeof quota === 'object') {
    const detail = descriptionOf(quota) ?? descriptionOf((quota as Record<string, unknown>).correspondentsStatus);
    if (detail) return detail;
  }

  for (const key of ['reason', 'sendError', 'message', 'error', 'description']) {
    const value = body[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

function describe(status: number, detail?: string): string {
  const known = detail ? KNOWN_ERRORS.find(([pattern]) => pattern.test(detail))?.[1] : undefined;
  if (known) return known;

  switch (status) {
    case 401:
      return 'Неверный apiTokenInstance. Проверьте токен в кабинете GREEN-API.';
    case 403:
      return 'Неверный idInstance. Проверьте номер инстанса в кабинете GREEN-API.';
    case 429:
      return 'Слишком много запросов. Подождите немного и повторите.';
    case 466:
      return detail ?? 'Исчерпан лимит тарифа GREEN-API.';
    default:
      return detail ?? `GREEN-API ответил ошибкой ${status}.`;
  }
}

/** Любую ошибку превращает в строку, которую можно показать пользователю. */
export function toUserMessage(error: unknown): string {
  if (error instanceof GreenApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return 'Неизвестная ошибка.';
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

const JSON_HEADERS = { 'Content-Type': 'application/json' };

export class GreenApiClient {
  constructor(private readonly credentials: Credentials) {}

  /** Состояние инстанса: authorized, notAuthorized, blocked, starting, suspended, pendingPassword. */
  async getStateInstance(): Promise<string> {
    const data = await this.request<{ stateInstance?: string }>(this.url('getStateInstance'));
    return data?.stateInstance ?? 'authorized';
  }

  /** Проверяет, есть ли аккаунт мессенджера на номере, и возвращает id этого чата. */
  async checkAccount(phone: string): Promise<CheckAccountResult> {
    const data = await this.request<{ exist?: boolean; chatId?: string; status?: boolean; reason?: string }>(
      this.url('checkAccount'),
      {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ phoneNumber: Number(phone) }),
      },
    );

    // Когда проверить не получается, GREEN-API отвечает 200 с status: false
    if (!data || data.status === false) {
      return { state: 'unavailable', reason: data?.reason ?? 'Не удалось проверить номер' };
    }
    if (data.exist === true) return { state: 'found', chatId: data.chatId || null };
    return { state: 'notFound' };
  }

  /** Отправляет текст и возвращает idMessage — по нему придёт статус доставки. */
  async sendMessage(chatId: string, message: string): Promise<string> {
    const data = await this.request<{ idMessage?: string }>(this.url('sendMessage'), {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ chatId, message }),
    });
    if (!data?.idMessage) {
      throw new GreenApiError('GREEN-API не вернул id сообщения. Повторите отправку.');
    }
    return data.idMessage;
  }

  /** Настройки инстанса: по ним видно, включены ли уведомления. */
  async getSettings(): Promise<InstanceSettings | null> {
    return this.request<InstanceSettings>(this.url('getSettings'));
  }

  /** Меняет только перечисленные настройки — остальные GREEN-API не трогает. */
  async updateSettings(patch: Partial<InstanceSettings>): Promise<void> {
    const data = await this.request<{ saveSettings?: boolean }>(this.url('setSettings'), {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify(patch),
    });
    if (data?.saveSettings === false) {
      throw new GreenApiError('GREEN-API не сохранил настройки. Попробуйте ещё раз.');
    }
  }

  /** Ждёт одно уведомление из очереди. null — очередь пуста. */
  async receiveNotification(signal?: AbortSignal): Promise<Notification | null> {
    return this.request<Notification>(this.url('receiveNotification', '?receiveTimeout=5'), {}, POLL_TIMEOUT_MS, signal);
  }

  /** Подтверждает обработку: после этого уведомление удалится из очереди. */
  async deleteNotification(receiptId: number): Promise<void> {
    await this.request(this.url('deleteNotification', `/${receiptId}`), { method: 'DELETE' });
  }

  private url(method: string, suffix = ''): string {
    const { idInstance, apiTokenInstance } = this.credentials;
    return `${API_BASE}/waInstance${encodeURIComponent(idInstance)}/${method}/${encodeURIComponent(apiTokenInstance)}${suffix}`;
  }

  /**
   * Единая точка запросов: таймаут, отмена, пустой ответ и понятные ошибки.
   * Возвращает null, если тело ответа пустое (так GREEN-API отвечает на долгий опрос без уведомлений).
   */
  private async request<T>(
    url: string,
    init: RequestInit = {},
    timeoutMs = REQUEST_TIMEOUT_MS,
    signal?: AbortSignal,
  ): Promise<T | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort);

    let response: Response;
    let body: string;
    try {
      response = await fetch(url, { ...init, signal: controller.signal });
      body = await response.text();
    } catch {
      if (signal?.aborted) throw new AbortedError();
      if (controller.signal.aborted) throw new GreenApiError('GREEN-API не отвечает. Попробуйте ещё раз.');
      throw new GreenApiError('Нет связи с GREEN-API. Проверьте подключение к интернету.');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }

    if (!response.ok) {
      throw new GreenApiError(describe(response.status, pickDetail(parseJson(body))), response.status);
    }
    if (response.status === 204 || !body.trim()) return null;

    const data: unknown = parseJson(body);
    if (data === undefined) {
      throw new GreenApiError(`GREEN-API вернул неожиданный ответ (HTTP ${response.status}).`, response.status);
    }
    return data as T;
  }
}
