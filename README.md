# NEON BLUR — 3D Multiplayer Arcade Combat Racing

A browser-based 3D multiplayer combat racer inspired by **Blur (2010)**. Built with **Vite + TypeScript + Three.js + Web Audio API** on the frontend and **Node.js + Express + Socket.io** on a single port. The APEX GT showcase loads a detailed third-party GLB; other cars, track geometry and sound effects are generated procedurally. All cars retain a procedural fallback if an external model is unavailable.

## Realism and multiplayer upgrade

- Named paint and wheel bindings, per-instance model resources, corrected import centering, and preserved functional lights/exhaust. APEX GT uses the credited Ferrari 458 Italia showcase; its external download requires internet access. Other chassis remain procedural.
- One input sequence per 60 Hz physics step, sent in 30 Hz batches and consumed on the server with bounded queues. Inputs expire after 250 ms; malformed and duplicate inputs are ignored. Server authority over movement, pickups, damage and race progress remains intact.
- Server-time interpolation with adaptive jitter buffering and capped extrapolation. Disconnect returns to the menu; rejoin uses an available AI seat. This does not implement authenticated seat recovery.
- Drift charge requires steering/slip; cars on separate overpass levels no longer collide.

Run `npm test` for deterministic simulation and model-normalization tests. `npm run build` performs the full client/server typecheck and production build. `npm run prepare:assets` copies the installed Three.js Draco decoders into the public assets directory; build and dev run it automatically.

See [asset setup](public/assets/models/README.md), [credits](public/credits.html), and [upgrade validation / next stages](docs/realism-upgrade.md).

## Quick Start (One Command)

For the first Harbor surface/lighting study, open `/world-preview.html` after starting the server, or open `dist/world-preview-standalone.html` directly after building. Use the camera, weather and reflection controls to compare the road. See [world study 01](docs/world-study-01.md).

```bash
npm install
npm run build
npm start
```

Open `http://localhost:3000` (or the **LAN IP** printed in the terminal to play with friends on the same Wi-Fi!).

For local hot-reload development:

```bash
npm run dev
```

## Controls

| Action | Keys / Mouse |
| --- | --- |
| Drive / Brake / Reverse | `W` / `S` or `↑` / `↓` |
| Steer | `A` / `D` or `←` / `→` |
| Drift (release after charging for exit boost) | `Space` or `Shift` |
| Cycle Power-Up Slot (3 slots) | `Q` / `E`, `1` / `2` / `3`, or Mouse Wheel |
| Fire Power-Up Forward | `Left Click` or `F` |
| Fire Power-Up Backward | `Right Click` or `R` |
| Pause / Graphics Quality (`Auto` / `High` / `Low`) | `Esc` |

## Power-Ups

1. **Shunt** — Homing red energy orb that locks onto cars ahead (or fires backward). Triggers an incoming-attack warning for the targeted driver.
2. **Nitro** — High-speed blue turbo burst with dynamic FOV stretch & radial speed lines (or air-brake slam when fired backward).
3. **Shield** — Protective 6-second translucent dome absorbing incoming attacks.
4. **Mine** — Drops a glowing hazard behind your car (or lobs ahead) that explodes on contact and intercepts incoming Shunts.
5. **Barge** — Short-range radial shockwave that shoves nearby rivals sideways and deflects projectiles.
6. **Bolt** — 3 rapid-fire straight-line energy projectiles (forward or backward).
7. **Repair** — Restores +40 HP vehicle armor.

## Deploy to Render / Heroku

- **Render:** Push repo and deploy via the included `render.yaml` Blueprint.
- **Heroku:** Push repo — `Procfile` runs `web: npm start` on `process.env.PORT`.
