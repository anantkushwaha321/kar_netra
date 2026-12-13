import fs from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

function readReleaseMeta() {
  try {
    const raw = fs.readFileSync(path.resolve(import.meta.dirname, '../app_release.json'), 'utf8').replace(/^\uFEFF/, '');
    const data = JSON.parse(raw) as { version?: string; version_code?: number };
    return {
      version: data.version || '1.0.0',
      versionCode: Number(data.version_code || 1),
    };
  } catch {
    return { version: '1.0.0', versionCode: 1 };
  }
}

const releaseMeta = readReleaseMeta();

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __APP_VERSION__: JSON.stringify(releaseMeta.version),
    __APP_VERSION_CODE__: JSON.stringify(releaseMeta.versionCode),
  },
  optimizeDeps: {
    exclude: ['maplibre-gl'],
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        xfwd: true,
      },
    },
  },
});
