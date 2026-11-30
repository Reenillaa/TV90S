import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

/**
 * Genera dist/sw.js a partir de sw/sw.template.js con la lista de precache.
 * Todas las rutas son relativas al propio service worker, así el mismo código
 * sirve en la raíz de un subdominio y bajo /<repo>/ en GitHub Pages.
 * Vídeos, playlists, embeds y cualquier recurso de otro origen quedan fuera.
 */
function serviceWorker(): Plugin {
  const publicFiles = [
    'manifest.webmanifest',
    'icons/icon.svg',
    'icons/icon-192.png',
    'icons/icon-512.png',
    'icons/maskable-512.png',
    'icons/apple-touch-icon.png',
    'balls/nfl.svg',
    'balls/futbol.svg',
  ];
  return {
    name: 'tele90-sw',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const assets = Object.keys(bundle).filter(
        (f) => !f.endsWith('.map') && !f.endsWith('.woff') && !/hls/i.test(f) && f !== 'index.html',
      );
      const precache = ['./', ...assets, ...publicFiles];
      const version = createHash('sha256').update(precache.join('|')).digest('hex').slice(0, 12);
      const source = readFileSync('sw/sw.template.js', 'utf8')
        .replace('__VERSION__', version)
        .replace('self.__PRECACHE__', JSON.stringify(precache, null, 2));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig(({ mode }) => {
  const repo = process.env.REPO_NAME || 'TV90S';
  const base = mode === 'pages' ? `/${repo}/` : '/';
  return {
    base,
    appType: 'mpa',
    plugins: [react(), serviceWorker()],
    build: {
      target: 'es2022',
      outDir: 'dist',
      assetsInlineLimit: 0,
      chunkSizeWarningLimit: 800,
    },
  };
});
