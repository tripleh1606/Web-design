import type { ChatMessage, Room, ServerWsEvent } from '../types/chat';

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function nonempty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function isRoom(value: unknown): value is Room {
  return record(value) && nonempty(value.id) && nonempty(value.name);
}

export function isMessage(value: unknown): value is ChatMessage {
  return record(value)
    && typeof value.id === 'number' && Number.isSafeInteger(value.id) && value.id >= 0
    && nonempty(value.roomId) && nonempty(value.clientMessageId) && nonempty(value.displayName)
    && typeof value.contentHtml === 'string'
    && (value.imageUrl == null || typeof value.imageUrl === 'string')
    && typeof value.createdAt === 'string' && Number.isFinite(Date.parse(value.createdAt));
}

export function decodeEvent(data: unknown): ServerWsEvent | undefined {
  if (typeof data !== 'string') return;
  let value: unknown;
  try {
    value = JSON.parse(data);
  } catch {
    return;
  }
  if (!record(value)) return;
  if (value.type === 'error' && nonempty(value.code) && nonempty(value.message)) {
    return { type: value.type, code: value.code, message: value.message };
  }
  if (!isMessage(value.message)) return;
  if (value.type === 'message:new') return { type: value.type, message: value.message };
  if (value.type === 'ack' && value.clientMessageId === value.message.clientMessageId) {
    return { type: value.type, clientMessageId: value.message.clientMessageId, message: value.message };
  }
}
