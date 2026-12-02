# NEON BLUR — 3D Multiplayer Arcade Combat Racing

A lightweight, smooth, browser-based 3D multiplayer combat racer inspired by **Blur (2010)**. Built with **Vite + TypeScript + Three.js + Web Audio API** on the frontend and **Node.js + Express + Socket.io** on a single port. Zero external `.glb`/`.mp3` assets — all 3D geometry, city textures, particle shaders, and engine/combat sound effects are generated procedurally.

## Quick Start (One Command)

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
