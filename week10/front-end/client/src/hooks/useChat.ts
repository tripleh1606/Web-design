import { useEffect, useState, useSyncExternalStore } from 'react';
import { ChatSession } from '../core/ChatSession';
import { createChatApi } from '../core/chatApi';
import { WebSocketClient } from '../core/WebSocketClient';

export function useChat(apiBase: URL, websocket: URL) {
  const [session] = useState(() => new ChatSession(createChatApi(apiBase), new WebSocketClient(websocket)));
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot);

  useEffect(() => {
    session.start();
    return () => session.stop();
  }, [session]);

  return { session, state };
}
