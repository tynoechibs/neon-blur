# Harbor world study 01

Follow-up: [City study 02](world-study-02.md) adds natural tree forms, street frontages, props and ambient life. The notes below describe the original road pass.

Scope: first 200m of Harbor, with wetness fading out by 220m. This pass changes surfaces, barrier profiles and lighting; the existing procedural city is a backdrop, not a finished art pass.

## Review

Run `npm run build`, then `npm start` and open `/world-preview.html`. The home menu also has a World Preview link. The preview has no multiplayer dependency: compare wet/dry, dusk/golden hour, driving/surface/barrier cameras and planar reflections on/off.

If a local server is unavailable, open `dist/world-preview-standalone.html` directly in a browser. It embeds the same renderer and world code. External maps/HDR still need internet access; generated surface maps provide a fallback. Rebuild after source changes. The standalone file is a visual study, not the multiplayer game.

## Implementation

- Dielectric asphalt with metre-scaled CC0 albedo, OpenGL normal and roughness maps from Poly Haven Asphalt 01. Generated aggregate/tar/oil maps remain the offline fallback.
- Shared spatial wetness mask for darker diffuse, reduced roughness and a restrained clearcoat. This changes shading, not vehicle grip or road collision.
- One 512px planar reflection on Harbor's flat first 170m. It is disabled for daylight, dry mode, low quality and distant cameras. This adds an extra scene render when visible; there are no ray-tracing or Lumen claims.
- Three cyan/magenta gate frames and warm lamps. Lamps use a small fixed pool of unshadowed point lights; gates are visual landmarks, not new pickup logic.
- Extruded Jersey-barrier and W-beam profiles replace box-shaped barriers. The existing shared collision boundary is unchanged.
- Road and paint triangle winding corrected so road markings render from above. Added regression tests for upward-facing paint, barrier geometry and reflection gating.

Assets: https://polyhaven.com/a/asphalt_01 and https://polyhaven.com/a/shanghai_bund (CC0). Credits are in `/credits.html`. Original generated geometry is authored in this repository. The earlier car showcase has a separate CC-BY license and is not part of this world-asset selection.

## Acceptance and limits

Review lane readability, wet/dry contrast and concrete/steel silhouettes from the driving camera before extending the wet treatment. Check Surface and Barriers views up close. Compare reflection on/off on target hardware; the FPS counter is indicative, not a benchmark or multiplayer performance guarantee.

Local build and strict client/server typechecks pass. Regression tests pass. Standalone browser inspection confirms rendered shaders and visible lane paint; server-based preview remains subject to the host's localhost network access. The wider city, vegetation and modular third-party environment models are future art passes.
