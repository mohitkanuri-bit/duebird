import type { Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { defineConfig } from 'vitest/config';

/** Writes sw.js with the exact files of this build, so the page opens with no connection. */
function offline(): Plugin {
  return {
    name: 'duebird-offline',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map') && f !== 'index.html');
      const list = ['./', './icon.svg', './manifest.webmanifest', ...files.map((f) => `./${f}`)];
      let h = 0;
      for (const c of list.join()) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `const NAME = 'duebird-${(h >>> 0).toString(36)}';
const FILES = ${JSON.stringify(list)};
addEventListener('install', (e) => e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES)).then(() => skipWaiting())));
addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('duebird-') && n !== NAME).map((n) => caches.delete(n)))).then(() => clients.claim())));
addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // The page itself comes fresh when there is a connection; its named files never change.
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then((r) => {
      if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(NAME).then((c) => c.put('./', copy))); }
      return r;
    }).catch(() => caches.match('./', { ignoreVary: true })));
  } else {
    e.respondWith(caches.match(e.request, { ignoreVary: true }).then((hit) => hit || fetch(e.request)));
  }
});
`,
      });
    },
  };
}

/** The one-file preview has inline code and no neighbours, so it drops the tags that expect them. */
function alone(): Plugin {
  return {
    name: 'duebird-alone',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) =>
        html
          .replace(/<meta[^>]*http-equiv="Content-Security-Policy"[^>]*>/, '')
          .replace(
            '</title>',
            '</title><meta name="claude:search" content="Duebird, a homework planner preview for students. Shows a made-up school week as birds on a wire at dusk, counts the real amount of work, times three sample problems, and says when you are done for tonight." />',
          )
          .replace(/<link[^>]*rel="(?:manifest|icon|apple-touch-icon)"[^>]*>/g, ''),
    },
  };
}

// Relative asset paths, so the build works from any folder: GitHub Pages, a USB stick, a school server.
export default defineConfig(({ mode }) => ({
  base: './',
  publicDir: mode === 'preview' ? false : 'public',
  plugins: mode === 'preview' ? [alone(), viteSingleFile()] : [offline()],
  build: { target: 'es2022' },
  test: { include: ['test/**/*.test.ts'], environment: 'node' },
}));
