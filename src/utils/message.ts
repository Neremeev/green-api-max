import type { Message, MessageStatus } from '../types';

let counter = 0;

/** Сообщение, которое создали мы, — пока без idMessage, он придёт от GREEN-API. */
export function createMessage(text: string, fromMe: boolean, status: MessageStatus, timestamp = Date.now()): Message {
  counter += 1;
  return {
    id: `local-${timestamp}-${counter}-${Math.random().toString(36).slice(2, 8)}`,
    text,
    fromMe,
    timestamp,
    status,
  };
}
