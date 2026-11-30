import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => {
  const { FLOWCHAT_DEV_BACKEND_URL: target } = loadEnv(mode, process.cwd(), 'FLOWCHAT_');
  return {
    plugins: [react()],
    test: { include: ['tests/unit/**/*.test.ts'] },
    server: {
      proxy: target ? {
        '^/api(?:/|$)': { target, changeOrigin: true, rewrite: (path) => path.replace(/^\/api/, '') },
        '/ws': { target, ws: true, changeOrigin: true },
        '/uploads/': { target, changeOrigin: true },
      } : undefined,
    },
  };
});
