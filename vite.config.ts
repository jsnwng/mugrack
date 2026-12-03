import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Connect, type Plugin } from 'vite';

const root = dirname(fileURLToPath(import.meta.url));

// /story without the slash: without this, Vite's SPA fallback serves the rack page there.
// vercel.json does the same for the deployed site.
const redirect: Connect.NextHandleFunction = (req, res, next) => {
  const [path, query] = (req.url ?? '').split('?');
  if (path !== '/story') return next();
  res.statusCode = 301;
  res.setHeader('Location', `/story/${query ? `?${query}` : ''}`);
  res.end();
};
const redirects: Plugin = {
  name: 'site-redirects',
  configureServer: (server) => void server.middlewares.use(redirect),
  configurePreviewServer: (server) => void server.middlewares.use(redirect),
};

// two pages: the rack (the tool) at the root, and the story behind it at /story/
export default defineConfig({
  plugins: [redirects],
  build: {
    rollupOptions: {
      input: {
        main: resolve(root, 'index.html'),
        story: resolve(root, 'story/index.html'),
      },
    },
  },
});
