import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

// Only the site's own files may load, and scripts cannot send requests to other sites. That stops
// the usual ways to leak what the user types, should a dependency misbehave. No policy can stop
// all of them: a script could still open another page. "data:" is for the QR code preview.
const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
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

// Files from "public" that the installed app needs without a network.
const OFFLINE_FILES = ['favicon.svg', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

/** Writes sw.js with the list of files to store for offline use. */
const serviceWorker: Plugin = {
  name: 'service-worker',
  apply: 'build',
  enforce: 'post',
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      const page = bundle['index.html'];
      const main = Object.values(bundle).find((file) => file.type === 'chunk' && file.isEntry);
      if (page?.type !== 'asset' || !main) this.error('Cannot find the page and its script');

      const files = Object.keys(bundle)
        // Fonts for other scripts than Latin are stored when they are first used.
        .filter((name) => /\.(js|css)$/.test(name) || /inter-latin-wght/.test(name))
        .concat(OFFLINE_FILES);
      // A new version for any change: names of built files change with their content, the others
      // are read.
      const version = createHash('sha256').update(files.join()).update(page.source);
      for (const file of OFFLINE_FILES) version.update(readFileSync(`public/${file}`));

      const source = readFileSync('src/sw.js', 'utf8')
        .replace('__VERSION__', version.digest('hex').slice(0, 12))
        .replace('__FILES__', JSON.stringify(files))
        .replace('__MAIN_SCRIPT__', main.fileName);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  },
};

export default defineConfig({
  base: '/qr-code-generator/',
  plugins: [react(), tailwindcss(), contentSecurityPolicy, serviceWorker],
});
