import { mkdir, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// Ship the decoder with the game, using the same installed Three.js version.
const source = new URL('../node_modules/three/examples/jsm/libs/draco/gltf/', import.meta.url);
const destination = new URL('../public/assets/draco/', import.meta.url);
await mkdir(destination, { recursive: true });
for (const name of ['draco_decoder.js', 'draco_decoder.wasm', 'draco_wasm_wrapper.js']) {
  await copyFile(fileURLToPath(new URL(name, source)), fileURLToPath(new URL(name, destination)));
}
console.log('Prepared local Draco decoders.');
