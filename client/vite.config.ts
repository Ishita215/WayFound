import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const api = process.env.API_URL ?? 'http://127.0.0.1:4100';
const proxy = { '/api': api, '/uploads': api };
export default defineConfig({
  // Inlined fonts and icons would be data: addresses, which the content security policy blocks.
  build: { assetsInlineLimit: 0 },
  plugins: [react(), tailwindcss()],
  server: { port: 5180, strictPort: true, proxy, fs: { allow: ['..'] } },
  preview: { port: 5180, strictPort: true, proxy },
});
