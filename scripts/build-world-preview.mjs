import { build } from 'vite';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const result=await build({
  configFile:false,root,publicDir:false,
  build:{write:false,minify:true,lib:{entry:fileURLToPath(new URL('../src/client/worldPreview.ts',import.meta.url)),
    name:'NeonWorldPreview',formats:['iife']},rollupOptions:{output:{inlineDynamicImports:true}}},
});
const bundles=Array.isArray(result)?result:[result];
const entry=bundles.flatMap((bundle)=>bundle.output).find((file)=>file.type==='chunk'&&file.isEntry);
if(!entry)throw new Error('World preview bundle was not generated');
let html=await readFile(new URL('../world-preview.html',import.meta.url),'utf8');
html=html.replace('<script type="module" src="/src/client/worldPreview.ts"></script>',
  ()=>'<script>'+entry.code.replace(/<\/script/gi,'<\\/script')+'</script>');
html=html.replace('href="/credits.html"','href="credits.html"').replace('href="/"','href="http://localhost:3000/"');
await mkdir(new URL('../dist/',import.meta.url),{recursive:true});
await writeFile(new URL('../dist/world-preview-standalone.html',import.meta.url),html);
console.log('Standalone world preview: dist/world-preview-standalone.html');
