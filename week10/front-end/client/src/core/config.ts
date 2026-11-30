function httpUrl(value: string, origin: string): URL {
  const url = new URL(value, origin);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Địa chỉ API hoặc media phải dùng HTTP(S).');
  }
  return url;
}

export function readConfig(origin: string, env: ImportMetaEnv) {
  const apiBase = httpUrl(env.VITE_API_BASE_URL || '/api/', origin);
  apiBase.pathname = apiBase.pathname.replace(/\/?$/, '/');
  const websocket = new URL(env.VITE_WS_URL || '/ws', origin);
  if (websocket.protocol === 'http:') websocket.protocol = 'ws:';
  if (websocket.protocol === 'https:') websocket.protocol = 'wss:';
  if (websocket.protocol !== 'ws:' && websocket.protocol !== 'wss:') {
    throw new Error('Địa chỉ WebSocket phải dùng WS(S).');
  }
  const mediaBase = httpUrl(env.VITE_MEDIA_BASE_URL || apiBase.origin, origin);
  return { apiBase, websocket, mediaBase };
}
