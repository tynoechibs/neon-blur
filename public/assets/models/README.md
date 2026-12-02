# Optional Custom `.glb` Car Models

NEON BLUR renders custom sculpted 3D cars automatically out of the box.
If you want to drop in real Draco-compressed `.glb` car bodies (from Poly Pizza, Sketchfab CC0, or Quaternius), place them in this folder using these exact filenames:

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

The client (`src/client/game/modelLoader.ts` + `carMesh.ts`) automatically loads each listed `.glb` file, normalizes its scale to match the 4.6m arcade wheelbase, and applies the player's selected metallic/livery skin!
