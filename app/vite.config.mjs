import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const appRoot = path.dirname(fileURLToPath(import.meta.url));
const atlasModelsDir = path.resolve(appRoot, '..', 'fruit-atlas', 'models');

function serveFruitAtlasModels() {
  const middleware = (req, res, next) => {
    const rawUrl = (req.url || '').split('?')[0];
    const match = rawUrl.match(/\/atlas\/models\/([A-Za-z0-9._-]+\.glb)$/);
    if (!match) return next();
    const filePath = path.join(atlasModelsDir, match[1]);
    if (!fs.existsSync(filePath)) return next();
    res.setHeader('Content-Type', 'model/gltf-binary');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    fs.createReadStream(filePath).pipe(res);
  };
  return {
    name: 'serve-fruit-atlas-models',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [serveFruitAtlasModels()],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 750,
    rollupOptions: {
      input: { game: path.join(appRoot, 'index.html'), card: path.join(appRoot, 'drink-card.html') },
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
  },
});
