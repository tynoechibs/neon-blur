# Custom GLB Car Models

The manifest supports structured model definitions and legacy car-ID strings. The APEX GT entry uses vicent091036's Ferrari 458 Italia from the Three.js r172 example. It downloads at runtime, is credited under CC BY 4.0, and falls back to the procedural car if unavailable. For an offline build, download that file into this folder and set its URL to `/assets/models/apex_gt.glb`.

Local model filenames can be:

- `apex_gt.glb`
- `vulcan_v8.glb`
- `phantom_rx.glb`
- `hyperion_x.glb`

Then list the active filenames (without `.glb`) inside `manifest.json` in this folder, e.g.:
```json
{
  "models": ["apex_gt", "vulcan_v8"]
}
```

For complete cars use an object entry as in the shipped manifest: `id`, `url`, `length` (overall body length in metres), `yawDegrees` (nose must face +Z), `includesWheels`, `paintMeshes`, optional `brakeMeshes`, and named `wheels` with `front` flags and tyre `radius`. Source wheel axles must align with local X, with steering pivots aligned to local Y; bake incompatible transforms in Blender first. Wheels and body materials are bound by exact names, leaving glass, rubber and trim unchanged. Legacy string entries load body-only GLBs with procedural wheels and preserve imported materials.

Models are oriented before measurement, centered in X/Z and grounded at Y=0. Textures are shared; geometry and materials are copied per racer. Only procedural body geometry is hidden, preserving gameplay lights/exhaust. The model is visual only: it does not alter the shared physics collider or vehicle stats.

`npm run prepare:assets` ships local Draco decoders. Uncompressed and Draco GLBs are supported; KTX2 textures and Meshopt compression need additional decoders and are not enabled. Keep total downloads, triangle counts and texture resolution within the target device budget. Start with one model below 5 MB and 100k triangles; measure on actual hardware before increasing them.

Maintain author, source, license and modification notices in `/credits.html` whenever assets change. A model license is not an endorsement by a car manufacturer.
