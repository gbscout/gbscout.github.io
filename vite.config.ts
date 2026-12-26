import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { FLYER_PATTERN } from './src/lib/model.ts';

const root = import.meta.dirname;
const IMAGE_TYPES: Record<string, string> = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' };

/**
 * Serves data/*.json, data/flyers and templates/*.csv next to the app without bundling them,
 * so the data stays separate from the code. JSON is minified in the build.
 */
function staticData(): Plugin {
  const dirs = ['data', 'templates'];
  return {
    name: 'gbscout-static-data',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0];
        const flyer = /^\/data\/flyers\/([a-z0-9-]+\.(webp|png|jpe?g))$/.exec(path);
        if (flyer) {
          try {
            const body = readFileSync(join(root, 'data/flyers', flyer[1]));
            res.setHeader('Content-Type', IMAGE_TYPES[flyer[2]]);
            return res.end(body);
          } catch {
            return next();
          }
        }
        const match = /^\/(data|templates)\/([\w-]+\.(json|csv))$/.exec(path);
        if (!match) return next();
        try {
          const body = readFileSync(join(root, match[1], match[2]));
          res.setHeader('Content-Type', match[3] === 'json' ? 'application/json' : 'text/csv');
          res.end(body);
        } catch {
          next();
        }
      });
    },
    generateBundle() {
      for (const dir of dirs) {
        for (const file of readdirSync(resolve(root, dir))) {
          if (!/\.(json|csv)$/.test(file)) continue;
          const text = readFileSync(resolve(root, dir, file), 'utf8');
          const source = file.endsWith('.json') ? JSON.stringify(JSON.parse(text)) : text;
          this.emitFile({ type: 'asset', fileName: `${dir}/${file}`, source });
        }
      }
      for (const file of readdirSync(resolve(root, 'data/flyers')))
        if (new RegExp(FLYER_PATTERN).test(file)) this.emitFile({ type: 'asset', fileName: `data/flyers/${file}`, source: readFileSync(resolve(root, 'data/flyers', file)) });
    },
  };
}

export default defineConfig({
  // Relative URLs let one build work at a user site root and in a project subdirectory.
  base: './',
  plugins: [staticData()],
  build: { target: 'es2022' },
});
