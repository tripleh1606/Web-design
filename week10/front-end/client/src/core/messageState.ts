import type { ChatMessage, ClientWsEvent } from '../types/chat';

export type SendEvent = Extract<ClientWsEvent, { type: 'message:send' }>;
export type Delivery = 'sending' | 'sent' | 'failed' | 'observed';

export interface LocalMessage {
  event: SendEvent;
  createdAt: string;
  status: 'sending' | 'failed';
}

export interface RoomState {
  confirmed: ChatMessage[];
  local: LocalMessage[];
  safeCursor?: number;
  loading: boolean;
  error?: string;
}

export const emptyRoom: RoomState = { confirmed: [], local: [], loading: false };

export function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const messages = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) messages.set(message.id, message);
  return [...messages.values()].sort((first, second) => first.id - second.id);
}

export function mergeConfirmed(room: RoomState, incoming: ChatMessage[]): RoomState {
  if (!incoming.length) return room;
  const ids = new Set(incoming.map((message) => message.clientMessageId));
  return {
    ...room,
    confirmed: mergeMessages(room.confirmed, incoming),
    local: room.local.filter(({ event }) => !ids.has(event.clientMessageId)),
  };
}

export function finishSync(room: RoomState, history: ChatMessage[]): RoomState {
  const safeCursor = history.reduce<number | undefined>(
    (cursor, message) => Math.max(cursor ?? message.id, message.id), room.safeCursor,
  );
  return { ...mergeConfirmed(room, history), loading: false, error: undefined, safeCursor };
}
