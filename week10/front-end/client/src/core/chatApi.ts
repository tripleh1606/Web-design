import type { ChatMessage, Room } from '../types/chat';
import { isMessage, isRoom } from './protocol';

const HISTORY_PAGE_SIZE = 100;

export interface ChatApi {
  rooms(signal: AbortSignal): Promise<Room[]>;
  history(roomId: string, after: number | undefined, signal: AbortSignal): Promise<ChatMessage[]>;
}

class HttpError extends Error {
  constructor(readonly status: number) {
    super('HTTP ' + status);
  }
}

export function chatError(error: unknown, fallback: string): string {
  if (error instanceof HttpError && error.status === 404) {
    return 'Không tìm thấy tài nguyên. Kiểm tra phòng và cấu hình API.';
  }
  if (error instanceof DOMException && error.name === 'TimeoutError') {
    return 'Máy chủ phản hồi quá lâu. Hãy thử lại.';
  }
  return fallback;
}

export function createChatApi(base: URL): ChatApi {
  async function get<T>(
    url: URL, validate: (value: unknown) => value is T, signal: AbortSignal,
  ): Promise<T[]> {
    const response = await fetch(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!response.ok) throw new HttpError(response.status);
    const body: unknown = await response.json();
    if (!Array.isArray(body) || !body.every(validate)) {
      throw new Error('Phản hồi API không đúng cấu trúc.');
    }
    return body;
  }

  return {
    async rooms(signal) {
      const rooms = await get(new URL('rooms', base), isRoom, signal);
      return [...new Map(rooms.map((room) => [room.id, room])).values()];
    },
    async history(roomId, after, signal) {
      const url = new URL('rooms/' + encodeURIComponent(roomId) + '/messages', base);
      url.searchParams.set('limit', String(HISTORY_PAGE_SIZE));
      const history: ChatMessage[] = [];
      let cursor = after;
      for (;;) {
        if (cursor !== undefined) url.searchParams.set('after', String(cursor));
        const page = await get(url, (value): value is ChatMessage => (
          isMessage(value) && value.roomId === roomId && (cursor === undefined || value.id > cursor)
        ), signal);
        history.push(...page);
        if (page.length < HISTORY_PAGE_SIZE) return history;
        cursor = Math.max(...page.map(({ id }) => id));
      }
    },
  };
}
