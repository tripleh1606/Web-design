import type { ChatMessage, RichComposerProps, Room, ServerWsEvent } from '../types/chat';
import { chatError, type ChatApi } from './chatApi';
import { emptyRoom, finishSync, mergeConfirmed } from './messageState';
import type { Delivery, LocalMessage, RoomState, SendEvent } from './messageState';
import { WebSocketClient, type ConnectionStatus } from './WebSocketClient';
import { readSession, writeSession } from './sessionStorage';

export interface ChatSnapshot {
  rooms: Room[];
  roomsLoading: boolean;
  roomsError?: string;
  roomId: string;
  room: RoomState;
  status: ConnectionStatus;
  canSend: boolean;
  socketError?: string;
  sendVersion: number;
}

export class ChatSession {
  private state: ChatSnapshot = {
    rooms: [], roomsLoading: true, roomId: '', room: emptyRoom,
    status: 'disconnected', canSend: false, sendVersion: 0,
  };
  private rooms = new Map<string, RoomState>();
  private owned = new Map<string, { roomId: string; delivery: Delivery }>();
  private deadlines = new Map<string, ReturnType<typeof setTimeout>>();
  private listeners = new Set<() => void>();
  private roomsRequest?: AbortController;
  private historyRequest?: AbortController;
  private unsubscribeSocket?: () => void;
  private joinedRoom = '';
  private running = false;

  constructor(private readonly api: ChatApi, private readonly transport: WebSocketClient) {}

  getSnapshot = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  start() {
    if (this.running) return;
    this.running = true;
    this.unsubscribeSocket = this.transport.subscribe((update) => {
      if ('status' in update) this.onStatus(update.status);
      else this.onEvent(update.event);
    });
    this.transport.connect();
    void this.loadRooms();
  }

  stop() {
    this.running = false;
    this.roomsRequest?.abort();
    this.historyRequest?.abort();
    this.unsubscribeSocket?.();
    this.unsubscribeSocket = undefined;
    this.leaveRoom();
    this.transport.disconnect();
    this.failPending();
    this.publish({ status: 'disconnected', canSend: false });
  }

  loadRooms = async () => {
    this.roomsRequest?.abort();
    const request = new AbortController();
    this.roomsRequest = request;
    this.publish({ roomsLoading: true, roomsError: undefined });
    try {
      const rooms = await this.api.rooms(request.signal);
      if (request.signal.aborted) return;
      this.publish({ rooms, roomsLoading: false });
      const preferred = this.state.roomId || readSession('room');
      const selected = rooms.find(({ id }) => id === preferred) ?? rooms[0];
      this.selectRoom(selected?.id ?? '');
    } catch (error) {
      if (request.signal.aborted) return;
      this.publish({
        roomsLoading: false,
        roomsError: chatError(error, 'Không thể tải danh sách phòng. Hãy kiểm tra kết nối rồi thử lại.'),
      });
    } finally {
      if (this.roomsRequest === request) this.roomsRequest = undefined;
    }
  };

  selectRoom = (roomId: string) => {
    if (roomId && !this.state.rooms.some(({ id }) => id === roomId)) return;
    if (roomId === this.state.roomId) return;
    this.historyRequest?.abort();
    this.leaveRoom();
    writeSession('room', roomId);
    this.publish({ roomId, canSend: false, socketError: undefined });
    this.joinAndSync();
  };

  retrySync = () => {
    if (this.joinedRoom || this.state.status !== 'connected') void this.sync(this.state.roomId);
    else this.joinAndSync();
  };

  dismissError = () => this.publish({ socketError: undefined });

  delivery = (message: ChatMessage): Delivery | undefined => {
    const own = this.owned.get(message.clientMessageId);
    return own?.roomId === message.roomId ? own.delivery : undefined;
  };

  send(roomId: string, displayName: string, payload: Parameters<RichComposerProps['onSend']>[0]) {
    const event: SendEvent = {
      type: 'message:send',
      roomId,
      clientMessageId: createMessageId(),
      displayName,
      contentHtml: payload.contentHtml,
      imageId: payload.imageId ?? null,
    };
    const message: LocalMessage = { event, createdAt: new Date().toISOString(), status: 'sending' };
    this.owned.set(event.clientMessageId, { roomId, delivery: 'sending' });
    const room = this.room(roomId);
    this.updateRoom(roomId, { ...room, local: [...room.local, message] });
    this.publish({ sendVersion: this.state.sendVersion + 1 });
    this.transmit(event);
  }

  retry = (clientMessageId: string) => {
    const { roomId, canSend } = this.state;
    if (!canSend) return;
    const failed = this.room(roomId).local.find(({ event, status }) => (
      event.clientMessageId === clientMessageId && status === 'failed'
    ));
    if (!failed) return;
    this.changeDelivery(failed.event, 'sending');
    this.transmit(failed.event);
  };

  private transmit(event: SendEvent) {
    if (this.joinedRoom !== event.roomId || !this.transport.send(event)) {
      this.changeDelivery(event, 'failed');
      return;
    }
    this.clearDeadline(event.clientMessageId);
    this.deadlines.set(event.clientMessageId, setTimeout(() => {
      this.changeDelivery(event, 'failed');
    }, 8000));
  }

  private changeDelivery(event: SendEvent, status: LocalMessage['status']) {
    const room = this.room(event.roomId);
    if (!room.local.some((message) => message.event.clientMessageId === event.clientMessageId)) return;
    this.clearDeadline(event.clientMessageId);
    this.owned.set(event.clientMessageId, { roomId: event.roomId, delivery: status });
    this.updateRoom(event.roomId, {
      ...room,
      local: room.local.map((message) => (
        message.event.clientMessageId === event.clientMessageId ? { ...message, status } : message
      )),
    });
  }

  private failPending() {
    for (const [roomId, room] of this.rooms) {
      if (!room.local.some(({ status }) => status === 'sending')) continue;
      const local = room.local.map((message): LocalMessage => {
        this.clearDeadline(message.event.clientMessageId);
        this.owned.set(message.event.clientMessageId, { roomId, delivery: 'failed' });
        return { ...message, status: 'failed' };
      });
      this.updateRoom(roomId, { ...room, local });
    }
  }

  private clearDeadline(id: string) {
    clearTimeout(this.deadlines.get(id));
    this.deadlines.delete(id);
  }

  private onStatus(status: ConnectionStatus) {
    if (status !== 'connected') {
      this.joinedRoom = '';
      this.publish({ status, canSend: false });
      this.failPending();
      return;
    }
    this.publish({ status, socketError: undefined });
    this.joinAndSync();
  }

  private leaveRoom() {
    const roomId = this.joinedRoom;
    this.joinedRoom = '';
    if (roomId) this.transport.send({ type: 'room:leave', roomId });
  }

  private joinAndSync() {
    const { roomId, status } = this.state;
    if (!roomId) return;
    const after = this.room(roomId).safeCursor;
    if (status === 'connected' && this.joinedRoom !== roomId
      && this.transport.send({ type: 'room:join', roomId })) {
      this.joinedRoom = roomId;
      this.publish({ canSend: true });
    }
    void this.sync(roomId, after);
  }

  private async sync(roomId: string, after = this.room(roomId).safeCursor) {
    if (!roomId) return;
    this.historyRequest?.abort();
    const request = new AbortController();
    this.historyRequest = request;
    this.updateRoom(roomId, { ...this.room(roomId), loading: true, error: undefined });
    try {
      const history = await this.api.history(roomId, after, request.signal);
      if (request.signal.aborted || roomId !== this.state.roomId) return;
      for (const message of history) this.observe(message, 'observed');
      this.updateRoom(roomId, finishSync(this.room(roomId), history));
    } catch (error) {
      if (request.signal.aborted || roomId !== this.state.roomId) return;
      this.updateRoom(roomId, {
        ...this.room(roomId), loading: false,
        error: chatError(error, 'Chưa đồng bộ được tin nhắn. Hãy thử lại.'),
      });
    } finally {
      if (this.historyRequest === request) this.historyRequest = undefined;
    }
  }

  private onEvent(event: ServerWsEvent) {
    if (event.type === 'error') {
      this.publish({ socketError: 'Máy chủ báo lỗi. ' + event.message });
      return;
    }
    const { message } = event;
    if (event.type === 'ack') {
      const own = this.owned.get(event.clientMessageId);
      if (own?.roomId !== message.roomId) return;
    } else if (message.roomId !== this.joinedRoom) return;
    this.observe(message, event.type === 'ack' ? 'sent' : 'observed');
    this.updateRoom(message.roomId, mergeConfirmed(this.room(message.roomId), [message]));
  }

  private observe(message: ChatMessage, delivery: 'sent' | 'observed') {
    const own = this.owned.get(message.clientMessageId);
    if (!own || own.roomId !== message.roomId || own.delivery === 'sent') return;
    this.clearDeadline(message.clientMessageId);
    own.delivery = delivery;
  }

  private room(roomId: string) {
    return this.rooms.get(roomId) ?? emptyRoom;
  }

  private updateRoom(roomId: string, state: RoomState) {
    this.rooms.set(roomId, state);
    if (roomId === this.state.roomId) this.publish({});
  }

  private publish(patch: Partial<ChatSnapshot>) {
    this.state = { ...this.state, ...patch };
    this.state.room = this.room(this.state.roomId);
    for (const listener of this.listeners) listener();
  }
}

function createMessageId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // randomUUID requires a secure context. getRandomValues also works on local HTTP.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
