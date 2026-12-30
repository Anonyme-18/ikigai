import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';

// CSP stricte injectée au build seulement (le serveur de dev de Vite a besoin de scripts inline).
// Aucune origine tierce n'est autorisée : ni police, ni script, ni analytics.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

const VERSION = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version;

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(VERSION) },
  plugins: [
    react(),
    {
      name: 'csp',
      apply: 'build',
      transformIndexHtml: (html) => html.replace('<!--csp-->', `<meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
    },
  ],
  build: {
    target: 'es2020', assetsInlineLimit: 0, sourcemap: false,
    rollupOptions: { input: { main: resolve(import.meta.dirname, 'index.html'), ami: resolve(import.meta.dirname, 'ami/index.html') } },
  },
  test: { environment: 'jsdom', include: ['tests/*.test.ts'] },
});
