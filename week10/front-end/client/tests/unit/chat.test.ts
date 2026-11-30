import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatSession } from '../../src/core/ChatSession';
import type { ChatApi } from '../../src/core/chatApi';
import { emptyRoom, finishSync, mergeConfirmed, mergeMessages } from '../../src/core/messageState';
import { decodeEvent } from '../../src/core/protocol';
import { WebSocketClient } from '../../src/core/WebSocketClient';
import type { ChatMessage, ClientWsEvent, ServerWsEvent } from '../../src/types/chat';

function message(id: number, roomId = 'alpha', clientMessageId = 'message-' + id): ChatMessage {
  return { id, roomId, clientMessageId, displayName: 'An', contentHtml: '<p>Tin nhắn</p>', createdAt: '2026-01-01T10:00:00Z' };
}

class TestSocket extends EventTarget {
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static sockets: TestSocket[] = [];
  readyState = 0;
  sent: ClientWsEvent[] = [];

  constructor() {
    super();
    TestSocket.sockets.push(this);
  }

  send(data: string) {
    this.sent.push(JSON.parse(data) as ClientWsEvent);
  }

  open() {
    this.readyState = TestSocket.OPEN;
    this.dispatchEvent(new Event('open'));
  }

  close() {
    this.readyState = 3;
    this.dispatchEvent(new Event('close'));
  }

  receive(event: ServerWsEvent) {
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(event) }));
  }

  static latest() {
    const socket = this.sockets.at(-1);
    if (!socket) throw new Error('WebSocket chưa được tạo');
    return socket;
  }
}

const alpha = { id: 'alpha', name: 'Alpha' };
const beta = { id: 'beta', name: 'Beta' };
const network = { onLine: true };
let session: ChatSession | undefined;
let target: EventTarget;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
}

async function start(history: ChatApi['history'] = async () => []) {
  const api = { rooms: async () => [alpha, beta], history: vi.fn(history) };
  session = new ChatSession(api, new WebSocketClient(new URL('ws://test.invalid/ws')));
  session.start();
  await flush();
  const socket = TestSocket.latest();
  socket.open();
  await flush();
  return { chat: session, socket, api };
}

beforeEach(() => {
  vi.useFakeTimers();
  TestSocket.sockets = [];
  network.onLine = true;
  target = new EventTarget();
  vi.stubGlobal('window', target);
  vi.stubGlobal('navigator', network);
  vi.stubGlobal('WebSocket', TestSocket);
});

afterEach(() => {
  session?.stop();
  session = undefined;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('message state and protocol', () => {
  it('deduplicates by server ID and sorts confirmed messages by ID', () => {
    const updated = { ...message(5), contentHtml: '<p>server update</p>' };
    expect(mergeMessages([message(5), message(2)], [message(4), updated, message(4)]))
      .toEqual([message(2), message(4), updated]);
  });

  it('keeps the safe cursor behind a newer realtime frame until REST confirms its range', () => {
    const baseline = finishSync(emptyRoom, [message(104), message(101)]);
    const realtime = mergeConfirmed(baseline, [message(110), message(109)]);
    expect(realtime.safeCursor).toBe(104);
    const recovered = finishSync(realtime, [105, 106, 107, 108, 109].map((id) => message(id)));
    expect(recovered.safeCursor).toBe(109);
    expect(recovered.confirmed.map(({ id }) => id)).toEqual([101, 104, 105, 106, 107, 108, 109, 110]);
  });

  it('ignores malformed frames and mismatched ack identifiers', () => {
    expect(decodeEvent('{broken')).toBeUndefined();
    expect(decodeEvent(new Uint8Array())).toBeUndefined();
    expect(decodeEvent(JSON.stringify({ type: 'ack', clientMessageId: 'other', message: message(2) })))
      .toBeUndefined();
    expect(decodeEvent(JSON.stringify({ type: 'message:new', message: { ...message(2), createdAt: 'bad' } })))
      .toBeUndefined();
  });
});

describe('chat lifecycle', () => {
  it('starts one socket across StrictMode-like setup and stops with no timer or network listeners', async () => {
    const api = { rooms: async () => [alpha, beta], history: async () => [] };
    session = new ChatSession(api, new WebSocketClient(new URL('ws://test.invalid/ws')));
    session.start();
    session.stop();
    session.start();
    await flush();
    expect(TestSocket.sockets).toHaveLength(1);
    const socket = TestSocket.latest();
    socket.open();
    expect(socket.sent).toEqual([{ type: 'room:join', roomId: alpha.id }]);
    session.stop();
    expect(socket.sent.at(-1)).toEqual({ type: 'room:leave', roomId: alpha.id });
    target.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(40_000);
    expect(TestSocket.sockets).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['ack-first', 'broadcast-first'])('reconciles a sending message when %s', async (order) => {
    const { chat, socket } = await start();
    chat.send(alpha.id, 'An', { contentHtml: '<p>Bản tin</p>', imageId: 'attachment' });
    const local = chat.getSnapshot().room.local[0]!;
    expect(local.event.clientMessageId).toMatch(/^[a-f0-9-]{36}$/);
    expect(local.status).toBe('sending');
    expect(socket.sent.at(-1)).toEqual(local.event);
    const confirmed = message(1, alpha.id, local.event.clientMessageId);
    const ack = { type: 'ack', clientMessageId: confirmed.clientMessageId, message: confirmed } as const;
    const broadcast = { type: 'message:new', message: confirmed } as const;
    socket.receive(order === 'ack-first' ? ack : broadcast);
    expect(chat.delivery(confirmed)).toBe(order === 'ack-first' ? 'sent' : 'observed');
    socket.receive(order === 'ack-first' ? broadcast : ack);
    socket.receive(ack);
    socket.receive(broadcast);
    expect(chat.getSnapshot().room.confirmed).toEqual([confirmed]);
    expect(chat.getSnapshot().room.local).toEqual([]);
    expect(chat.delivery(confirmed)).toBe('sent');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('leaves the original room, accepts a late ack there, and ignores unrelated room broadcasts', async () => {
    const { chat, socket } = await start();
    chat.send(alpha.id, 'An', { contentHtml: '<p>Alpha</p>' });
    const original = chat.getSnapshot().room.local[0]!;
    chat.selectRoom(beta.id);
    expect(socket.sent.slice(-2)).toEqual([
      { type: 'room:leave', roomId: alpha.id },
      { type: 'room:join', roomId: beta.id },
    ]);
    const confirmed = message(1, alpha.id, original.event.clientMessageId);
    socket.receive({ type: 'message:new', message: message(2) });
    socket.receive({ type: 'ack', clientMessageId: confirmed.clientMessageId, message: confirmed });
    expect(chat.getSnapshot().room.confirmed).toEqual([]);
    chat.selectRoom(alpha.id);
    expect(chat.getSnapshot().room.confirmed).toEqual([confirmed]);
  });

  it('reconciles an optimistic send confirmed by REST without claiming that an ack arrived', async () => {
    const history: ChatMessage[] = [];
    const { chat } = await start(async () => [...history]);
    chat.send(alpha.id, 'An', { contentHtml: '<p>Đã lưu</p>' });
    const local = chat.getSnapshot().room.local[0]!;
    const confirmed = message(20, alpha.id, local.event.clientMessageId);
    history.push(confirmed);
    chat.retrySync();
    await flush();
    expect(chat.getSnapshot().room.confirmed).toEqual([confirmed]);
    expect(chat.getSnapshot().room.local).toEqual([]);
    expect(chat.delivery(confirmed)).toBe('observed');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('holds the original retry payload after timeout, a server error, and a room switch', async () => {
    const { chat, socket } = await start();
    chat.send(alpha.id, 'Tên ban đầu', { contentHtml: '<p>Gửi lại</p>', imageId: 'img-1' });
    const original = chat.getSnapshot().room.local[0]!.event;
    socket.receive({ type: 'error', code: 'REJECTED', message: 'Thử lại sau.' });
    expect(chat.getSnapshot().socketError).toContain('Thử lại sau.');
    expect(chat.getSnapshot().room.local[0]?.status).toBe('sending');
    await vi.advanceTimersByTimeAsync(8000);
    expect(chat.getSnapshot().room.local[0]?.status).toBe('failed');
    chat.selectRoom(beta.id);
    chat.retry(original.clientMessageId);
    expect(socket.sent.filter(({ type }) => type === 'message:send')).toEqual([original]);
    chat.selectRoom(alpha.id);
    chat.retry(original.clientMessageId);
    expect(socket.sent.filter(({ type }) => type === 'message:send')).toEqual([original, original]);
    expect(chat.getSnapshot().room.local).toHaveLength(1);
  });

  it('keeps a payload that reaches the core just after losing the connection', async () => {
    const { chat, socket } = await start();
    socket.close();
    chat.send(alpha.id, 'An', { contentHtml: '<p>Giữ lại bản tin</p>' });
    expect(chat.getSnapshot().room.local[0]).toMatchObject({
      status: 'failed', event: { contentHtml: '<p>Giữ lại bản tin</p>', roomId: alpha.id },
    });
  });

  it('rejoins the latest room after going offline and ignores a retired socket', async () => {
    const { chat, socket } = await start();
    network.onLine = false;
    target.dispatchEvent(new Event('offline'));
    expect(chat.getSnapshot().status).toBe('disconnected');
    chat.selectRoom(beta.id);
    await vi.advanceTimersByTimeAsync(5000);
    expect(TestSocket.sockets).toHaveLength(1);
    network.onLine = true;
    target.dispatchEvent(new Event('online'));
    const fresh = TestSocket.latest();
    fresh.open();
    socket.receive({ type: 'message:new', message: message(11, beta.id) });
    expect(fresh.sent).toEqual([{ type: 'room:join', roomId: beta.id }]);
    expect(chat.getSnapshot().room.confirmed).toEqual([]);
  });

  it('uses one reconnect timer and doubles the delay until a socket opens', async () => {
    const { chat, socket } = await start();
    socket.close();
    socket.dispatchEvent(new Event('error'));
    expect(chat.getSnapshot().status).toBe('reconnecting');
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(TestSocket.sockets).toHaveLength(2);
    TestSocket.latest().close();
    await vi.advanceTimersByTimeAsync(1999);
    expect(TestSocket.sockets).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(TestSocket.sockets).toHaveLength(3);
    TestSocket.latest().open();
    expect(chat.getSnapshot().canSend).toBe(true);
  });

  it('rejects late history from a room switched away from during the request', async () => {
    const pending = deferred<ChatMessage[]>();
    const { chat, api } = await start((roomId) => roomId === alpha.id
      ? pending.promise : Promise.resolve([message(12, beta.id)]));
    chat.selectRoom(beta.id);
    await flush();
    pending.resolve([message(99)]);
    await flush();
    expect(api.history.mock.calls[0]?.[2].aborted).toBe(true);
    expect(chat.getSnapshot().roomId).toBe(beta.id);
    expect(chat.getSnapshot().room.confirmed).toEqual([message(12, beta.id)]);
  });

  it('retains the REST cursor on failure and merges recovery with concurrent realtime messages', async () => {
    const recovery = deferred<ChatMessage[]>();
    let fail = true;
    const { chat, socket, api } = await start((_roomId, after) => {
      if (after === undefined) return Promise.resolve([message(104)]);
      if (fail) return Promise.reject(new Error('HTTP 503'));
      return recovery.promise;
    });
    socket.close();
    await vi.advanceTimersByTimeAsync(1000);
    const fresh = TestSocket.latest();
    fresh.open();
    fresh.receive({ type: 'message:new', message: message(110) });
    await flush();
    expect(chat.getSnapshot().room.safeCursor).toBe(104);
    expect(chat.getSnapshot().room.error).toBeTruthy();
    fail = false;
    chat.retrySync();
    expect(api.history.mock.lastCall?.[1]).toBe(104);
    recovery.resolve([105, 106, 107, 108, 109, 110].map((id) => message(id)));
    await flush();
    expect(chat.getSnapshot().room.confirmed.map(({ id }) => id)).toEqual([104, 105, 106, 107, 108, 109, 110]);
    expect(chat.getSnapshot().room.safeCursor).toBe(110);
    expect(chat.getSnapshot().room.error).toBeUndefined();
  });
});
