import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  root: 'src/web',
  plugins: [react(), tailwindcss()],
  build: {
    outDir: '../../dist/web',
    emptyOutDir: true
  },
  server: {
    port: 4501,
    proxy: {
      '/api': 'http://127.0.0.1:4500',
      '/docs': 'http://127.0.0.1:4500',
      '/health': 'http://127.0.0.1:4500'
    }
  }
});
