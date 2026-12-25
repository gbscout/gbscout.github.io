import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const root = import.meta.dirname;

/**
 * Serves data/*.json and templates/*.csv next to the app without bundling them,
 * so the data stays separate from the code. JSON is minified in the build.
 */
function staticData(): Plugin {
  const dirs = ['data', 'templates'];
  return {
    name: 'gbscout-static-data',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0];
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
          const text = readFileSync(resolve(root, dir, file), 'utf8');
          const source = file.endsWith('.json') ? JSON.stringify(JSON.parse(text)) : text;
          this.emitFile({ type: 'asset', fileName: `${dir}/${file}`, source });
        }
      }
    },
  };
}

export default defineConfig({
  // Relative URLs let one build work at a user site root and in a project subdirectory.
  base: './',
  plugins: [staticData()],
  build: { target: 'es2022' },
});
