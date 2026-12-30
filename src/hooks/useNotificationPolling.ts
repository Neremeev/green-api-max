import { useEffect } from 'react';
import { GreenApiError, toUserMessage } from '../api/greenApi';
import { useChatStore } from '../store/chatStore';

const PAUSE_MS = 1000;
const MAX_PAUSE_MS = 30_000;

/**
 * Long polling по доке GREEN-API: receiveNotification ждёт до 5 секунд,
 * дальше пауза секунда и снова. Вызывается один раз — в App.
 */
export function useNotificationPolling() {
  const credentials = useChatStore((s) => s.credentials);
  const receiveNotification = useChatStore((s) => s.receiveNotification);
  const setConnectionError = useChatStore((s) => s.setConnectionError);

  useEffect(() => {
    if (!credentials) return;

    const controller = new AbortController();
    let pause = PAUSE_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      try {
        await receiveNotification(controller.signal);
        pause = PAUSE_MS;
        setConnectionError(null);
      } catch (error) {
        // Вышли из аккаунта или сменили данные — просто останавливаемся
        if (controller.signal.aborted) return;

        const status = error instanceof GreenApiError ? error.status : 0;
        setConnectionError(toUserMessage(error));
        // Неверные данные сами не исправятся — не долбим сервер, а ждём дольше
        pause = [400, 401, 403].includes(status) ? MAX_PAUSE_MS : Math.min(pause * 2, MAX_PAUSE_MS);
      }
      timer = setTimeout(() => void poll(), pause);
    };

    void poll();
    return () => {
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [credentials, receiveNotification, setConnectionError]);
}
