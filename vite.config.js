import { defineConfig } from 'vite';
import { ViteEjsPlugin } from 'vite-plugin-ejs';
import { resolve } from 'path';
import glob from 'glob-all';
import fs from 'fs';
import { scanMedia, generatePlayerData, generateListenData } from './scripts/scan-media.js';

// Scan media folders for albums, tracks, stems
const mediaDir = resolve(__dirname, 'src/media');

// Single data object passed to EJS — mutate in place to pick up changes in watch mode.
// Also includes itself as `data` so templates can pass it through to EJS includes.
const data = {
  site: JSON.parse(fs.readFileSync('src/site.json', 'utf8')),
  albums: scanMedia(mediaDir),
  generatePlayerData,
  generateListenData,
};
data.data = data;

export default defineConfig({
  root: 'src',
  plugins: [
    ViteEjsPlugin(data, {
      ejs: { }
    }),
    {
      name: 'media-watcher',
      configureServer(server) {
        // Watch site.json for changes
        const siteJsonPath = resolve(__dirname, 'src/site.json');
        server.watcher.add(siteJsonPath);
        server.watcher.on('change', (file) => {
          if (file === siteJsonPath) {
            // Keep the last-good config if site.json is mid-edit / malformed.
            try {
              data.site = JSON.parse(fs.readFileSync(siteJsonPath, 'utf8'));
            } catch (e) {
              console.warn(`[site.json] Invalid JSON, keeping previous values: ${e.message}`);
              return;
            }
            server.ws.send({ type: 'full-reload' });
          }
        });

        // Watch the media directory for new/changed/deleted files
        server.watcher.add(mediaDir);
        const rescan = () => {
          // Never let a scan error take down the dev server.
          try {
            data.albums = scanMedia(mediaDir);
          } catch (e) {
            console.warn(`[scan-media] Rescan failed, keeping previous albums: ${e.message}`);
            return;
          }
          server.ws.send({ type: 'full-reload' });
        };
        server.watcher.on('add', rescan);
        server.watcher.on('change', rescan);
        server.watcher.on('unlink', rescan);
        server.watcher.on('unlinkDir', rescan);
        server.watcher.on('addDir', rescan);
      },
    },
  ],
  build: {
    outDir: resolve(__dirname, 'dist'),
    emptyOutDir: true,
    rollupOptions: {
      input: Object.fromEntries(
        glob.sync('src/*.html').map(f => [f.replace('src/', '').replace('.html', ''), resolve(__dirname, f)])
      ),
    },
  },
  server: {
    open: true,
    port: 5173,
  },
});
