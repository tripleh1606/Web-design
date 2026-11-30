import type { BrowserContext, WebSocketRoute } from '@playwright/test';
import type { ChatMessage, ClientWsEvent, Room, ServerWsEvent } from '../../src/types/chat';

const rooms: Room[] = [{ id: 'alpha', name: 'Thảo luận' }, { id: 'beta', name: 'Phát triển' }];
export type SendEvent = Extract<ClientWsEvent, { type: 'message:send' }>;

export async function attachChatFixture(context: BrowserContext, initial: ChatMessage[] = []) {
  const channels = new Map<WebSocketRoute, string>();
  const messages = [...initial];
  const frames: ClientWsEvent[] = [];
  const historyRequests: { roomId: string; after: number | undefined }[] = [];
  const controls: {
    sockets: number;
    dropNextSend: boolean;
    broadcastFirst: boolean;
    roomsUnavailable: boolean;
    beforeHistory?: (roomId: string, after: number | undefined) => void | Promise<void>;
  } = {
    sockets: 0,
    dropNextSend: false,
    broadcastFirst: false,
    roomsUnavailable: false,
  };
  let nextId = Math.max(0, ...messages.map(({ id }) => id)) + 1;

  function deliver(socket: WebSocketRoute, event: ServerWsEvent) {
    socket.send(JSON.stringify(event));
  }

  function broadcast(message: ChatMessage) {
    for (const [socket, roomId] of channels) {
      if (roomId === message.roomId) deliver(socket, { type: 'message:new', message });
    }
  }

  await context.route('**/api/rooms', (route) => controls.roomsUnavailable
    ? route.fulfill({ status: 503 }) : route.fulfill({ json: rooms }));
  await context.route('**/api/rooms/*/messages*', async (route) => {
    const url = new URL(route.request().url());
    const roomId = decodeURIComponent(url.pathname.split('/').at(-2) ?? '');
    const cursor = url.searchParams.get('after');
    const after = cursor === null ? undefined : Number(cursor);
    historyRequests.push({ roomId, after });
    await controls.beforeHistory?.(roomId, after);
    await route.fulfill({
      json: messages.filter((message) => message.roomId === roomId
        && (after === undefined || message.id > after)),
    });
  });
  await context.routeWebSocket('**/ws', (socket) => {
    controls.sockets++;
    channels.set(socket, '');
    socket.onClose(() => { channels.delete(socket); });
    socket.onMessage((raw) => {
      if (typeof raw !== 'string') return;
      const event = JSON.parse(raw) as ClientWsEvent;
      frames.push(event);
      switch (event.type) {
        case 'room:join':
          channels.set(socket, event.roomId);
          break;
        case 'room:leave':
          channels.set(socket, '');
          break;
        case 'message:send': {
          if (channels.get(socket) !== event.roomId) throw new Error('Message sent outside the joined room');
          if (controls.dropNextSend) {
            controls.dropNextSend = false;
            break;
          }
          const existing = messages.find(({ clientMessageId }) => clientMessageId === event.clientMessageId);
          const message = existing ?? {
            id: nextId++,
            roomId: event.roomId,
            displayName: event.displayName,
            clientMessageId: event.clientMessageId,
            contentHtml: event.contentHtml,
            createdAt: new Date().toISOString(),
          };
          if (!existing) messages.push(message);
          const ack = { type: 'ack', clientMessageId: event.clientMessageId, message } as const;
          if (controls.broadcastFirst) broadcast(message);
          deliver(socket, ack);
          if (!controls.broadcastFirst) broadcast(message);
          break;
        }
      }
    });
  });

  return {
    controls, frames, historyRequests, messages, broadcast,
    sendToAll(event: ServerWsEvent) {
      for (const socket of channels.keys()) deliver(socket, event);
    },
    closeConnections() {
      for (const socket of channels.keys()) socket.close();
      channels.clear();
    },
  };
}

export function fixtureMessage(id: number, text: string, roomId = 'alpha'): ChatMessage {
  return {
    id, roomId, clientMessageId: 'fixture-' + id, displayName: 'Hà Phương',
    contentHtml: '<p>' + text + '</p>', createdAt: '2026-11-28T10:30:00Z',
  };
}
