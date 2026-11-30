import { afterEach, expect, it, vi } from 'vitest';
import { createChatApi } from '../../src/core/chatApi';
import type { ChatMessage } from '../../src/types/chat';

function messages(range: number, first: number): ChatMessage[] {
  return Array.from({ length: range }, (_, index) => ({
    id: first + index, roomId: 'alpha', clientMessageId: String(first + index),
    displayName: 'An', contentHtml: '<p>Tin nhắn</p>', createdAt: '2026-01-01T10:00:00Z',
  }));
}

afterEach(() => vi.unstubAllGlobals());

it('loads all pages of recovery with a fixed limit and advances the request cursor per page', async () => {
  const first = messages(100, 101);
  const second = messages(5, 201);
  const requests: string[] = [];
  const fetcher = vi.fn(async (url: URL) => {
    requests.push(url.href);
    return Response.json(url.searchParams.get('after') === '100' ? first : second);
  });
  vi.stubGlobal('fetch', fetcher);
  const api = createChatApi(new URL('https://test.invalid/api/'));
  await expect(api.history('alpha', 100, new AbortController().signal)).resolves.toEqual([...first, ...second]);
  expect(requests).toEqual([
    'https://test.invalid/api/rooms/alpha/messages?limit=100&after=100',
    'https://test.invalid/api/rooms/alpha/messages?limit=100&after=200',
  ]);
});

it('rejects a repeated page rather than spinning or returning partial history', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(messages(100, 1))));
  const api = createChatApi(new URL('https://test.invalid/'));
  await expect(api.history('alpha', undefined, new AbortController().signal)).rejects.toThrow('cấu trúc');
});
