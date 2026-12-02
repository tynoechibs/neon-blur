import { build } from 'vite';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const result = await build({ configFile: false, root, publicDir: false,
  build: { write: false, minify: true, lib: { entry: fileURLToPath(new URL('../src/client/carPreview.ts', import.meta.url)),
    name: 'NeonCarPreview', formats: ['iife'] }, rollupOptions: { output: { inlineDynamicImports: true } } },
});
const entry = (Array.isArray(result) ? result : [result]).flatMap(bundle => bundle.output).find(file => file.type === 'chunk' && file.isEntry);
if (!entry) throw new Error('Car preview bundle was not generated');
const manifest = JSON.parse(await readFile(new URL('../public/assets/models/manifest.json', import.meta.url), 'utf8'));
const hero = manifest.models.find(model => model.id === 'apex_gt');
// This review artifact works directly from file://, including the model and Draco worker.
hero.url = 'data:model/gltf-binary;base64,' + (await readFile(new URL('../public' + hero.url, import.meta.url))).toString('base64');
const decoder = await readFile(new URL('../public/assets/draco/draco_decoder.js', import.meta.url), 'utf8');
const globals = 'globalThis.__NEON_CAR_MODELS__=' + JSON.stringify([hero]) + ';globalThis.__NEON_DRACO_JS__=' + JSON.stringify(decoder) + ';';
let html = await readFile(new URL('../car-preview.html', import.meta.url), 'utf8');
html = html.replace('<script type="module" src="/src/client/carPreview.ts"></script>', () => '<script>' + (globals + entry.code).replace(/<\/script/gi, '<\\/script') + '</script>');
html = html.replace('href="/world-preview.html"', 'href="world-preview-standalone.html"').replace('href="/credits.html"', 'href="credits.html"').replace('href="/"', 'href="http://localhost:3000/"');
await writeFile(new URL('../dist/car-preview-standalone.html', import.meta.url), html);
console.log('Standalone hero garage: dist/car-preview-standalone.html');
