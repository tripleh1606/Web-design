import type { FullConfig } from '@playwright/test';
import { createServer } from 'vite';

export default async function startVite(config: FullConfig) {
  const base = new URL(config.projects[0]?.use.baseURL ?? 'http://127.0.0.1:4173');
  process.env.FLOWCHAT_DEV_BACKEND_URL = '';
  process.env.VITE_API_BASE_URL = '/api/';
  process.env.VITE_WS_URL = '/ws';
  process.env.VITE_MEDIA_BASE_URL = '/';
  const server = await createServer({
    server: { host: base.hostname, port: Number(base.port), strictPort: true },
  });
  await server.listen();
  return () => server.close();
}
