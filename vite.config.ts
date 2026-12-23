import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';

// Only the site's own files may load, and scripts cannot connect anywhere, so what the user types
// stays in the browser even if a dependency misbehaves. "data:" is for the QR code preview.
const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

// A <meta> tag, because GitHub Pages cannot send custom headers. Build only: the dev server
// needs inline scripts and a WebSocket for hot reloading.
const contentSecurityPolicy: Plugin = {
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY },
      injectTo: 'head-prepend',
    },
  ],
};

export default defineConfig({
  base: '/qr-code-generator/',
  plugins: [react(), tailwindcss(), contentSecurityPolicy],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
});
