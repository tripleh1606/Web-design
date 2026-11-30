import type { ClientWsEvent, ServerWsEvent } from '../types/chat';
import { decodeEvent } from './protocol';

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

type Update =
  | { status: ConnectionStatus }
  | { event: ServerWsEvent };

export class WebSocketClient {
  private socket?: WebSocket;
  private detachSocket?: () => void;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private running = false;
  private generation = 0;
  private attempts = 0;
  private status: ConnectionStatus = 'disconnected';
  private listeners = new Set<(update: Update) => void>();

  constructor(private readonly url: URL) {}

  subscribe(listener: (update: Update) => void) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  connect() {
    if (this.running) return;
    this.running = true;
    const generation = ++this.generation;
    window.addEventListener('online', this.online);
    window.addEventListener('offline', this.offline);
    // StrictMode can retire this setup before an actual connection is opened.
    queueMicrotask(() => {
      if (this.running && this.generation === generation) this.open();
    });
  }

  disconnect() {
    this.running = false;
    ++this.generation;
    this.attempts = 0;
    window.removeEventListener('online', this.online);
    window.removeEventListener('offline', this.offline);
    this.clearReconnect();
    this.releaseSocket();
    this.setStatus('disconnected');
  }

  send(event: ClientWsEvent): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    try {
      this.socket.send(JSON.stringify(event));
      return true;
    } catch {
      this.releaseSocket();
      this.scheduleReconnect();
      return false;
    }
  }

  private setStatus(status: ConnectionStatus) {
    if (this.status === status) return;
    this.status = status;
    for (const listener of this.listeners) listener({ status });
  }

  private open() {
    if (!this.running || this.socket || navigator.onLine === false) return;
    this.setStatus(this.attempts ? 'reconnecting' : 'connecting');

    let socket: WebSocket;
    try {
      socket = new WebSocket(this.url);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;

    const opened = () => {
      if (this.socket !== socket) return;
      clearTimeout(handshake);
      this.attempts = 0;
      this.setStatus('connected');
    };
    const message = (incoming: MessageEvent<unknown>) => {
      if (this.socket !== socket) return;
      const event = decodeEvent(incoming.data);
      if (event) for (const listener of this.listeners) listener({ event });
    };
    const lost = () => {
      if (this.socket !== socket) return;
      this.releaseSocket();
      this.scheduleReconnect();
    };
    const handshake = setTimeout(lost, 12_000);
    socket.addEventListener('open', opened);
    socket.addEventListener('message', message);
    socket.addEventListener('error', lost);
    socket.addEventListener('close', lost);
    this.detachSocket = () => {
      clearTimeout(handshake);
      socket.removeEventListener('open', opened);
      socket.removeEventListener('message', message);
      socket.removeEventListener('error', lost);
      socket.removeEventListener('close', lost);
    };
  }

  private releaseSocket() {
    const socket = this.socket;
    this.socket = undefined;
    this.detachSocket?.();
    this.detachSocket = undefined;
    if (socket && socket.readyState < WebSocket.CLOSING) socket.close();
  }

  private clearReconnect() {
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
  }

  private scheduleReconnect() {
    if (!this.running || navigator.onLine === false) {
      this.setStatus('disconnected');
      return;
    }
    if (this.reconnectTimer !== undefined) return;
    const delay = Math.min(1000 * 2 ** this.attempts, 30_000);
    this.attempts = Math.min(this.attempts + 1, 5);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      this.open();
    }, delay);
    this.setStatus('reconnecting');
  }

  private online = () => {
    this.clearReconnect();
    this.open();
  };

  private offline = () => {
    this.clearReconnect();
    this.releaseSocket();
    this.setStatus('disconnected');
  };
}
