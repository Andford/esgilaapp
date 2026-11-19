import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@domain': fileURLToPath(new URL('../../packages/domain/src', import.meta.url)) },
  },
  server: { fs: { allow: ['../..'] } },
  build: { target: 'es2022' },
});
