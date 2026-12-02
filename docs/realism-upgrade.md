# Realism upgrade — first implementation

## Delivered

This is a foundation upgrade, not a finished photorealistic game. It connects the first detailed external car, corrects model lifecycle and component binding, improves input processing and remote interpolation, and adds regression tests and CI. The existing city remains procedural.

## Validation

`npm test` exercises input batching, clamping, stale-input timeout, replay rejection, bounded flooding, server substeps, disconnect/hot join, clock skew/jitter, import normalization, drift gating, and overpass collisions. These are simulation tests, not a substitute for a multi-browser soak test.

Local validation now passes: full strict client/server typechecks, production build, standalone world-preview build and 19/19 regression tests. Tests cover mocked model attachment, lights/exhaust, duplicate-wheel visibility, per-racer paint isolation, late-load disposal, road-marking visibility, barrier profiles and reflection gating, alongside the multiplayer simulation checks.

The first GitHub Actions run failed before any job steps started; hosted CI remains unverified. The standalone Harbor world preview has been inspected in Chrome. Imported car direction/wheel pivots and live two-client latency behavior still require a separate playtest. See [world study 01](world-study-01.md) for the focused art pass.

## Manual acceptance gates

1. Run `npm ci`, `npm test`, `npm run build`, `npm start`. Open two browsers on the same server; create/join a room, then race and rematch.
2. Verify APEX model direction, steering/spinning wheels, brake lights, exhaust and wreck visibility; inspect the other chassis and the missing-model fallback. Reload repeatedly and check renderer memory does not grow across races.
3. Add 100–200 ms latency and packet jitter. Check remote cars move smoothly, local corrections stay controlled, and no old inputs survive a disconnect. Background/restore the tab; stale throttle should release on the server. The server still holds the last command briefly during packet gaps, so zero correction under latency is not claimed.
4. Disconnect host and another driver; check AI takeover, host transfer, room cleanup, and hot join. Automatic recovery of the original player identity is not implemented.
5. Benchmark eight racers for 10 minutes on desktop and lower-end hardware; collect frame-time p50/p95, network traffic, GPU memory and draw calls. Do not claim a 60 FPS target until measured.

## Next stages

| Stage | Concrete work | Acceptance gate |
| --- | --- | --- |
| Art production | Distinct licensed cars for all four archetypes; replace generic city blocks with modular buildings, barriers and vegetation; add LODs and compressed textures | Consistent scale, credits, loading budgets and measured frame times |
| Vehicle simulation | Tune tyre friction, steering response, braking distance and suspension against telemetry; retain arcade assists as explicit options | Handling scenarios and playtest feedback for each chassis |
| Competitive multiplayer | Authenticated reconnect tokens, race/session identifiers, queue and correction telemetry, input rate limits and checkpoint abuse tests | Multi-client impairment and long-running soak tests |
| Presentation | Mood-matched HDR lighting, improved material textures, restrained bloom and camera motion | Side-by-side screenshots and hardware performance budget |
| Release | Test mobile/gamepad controls and hosting capacity, collect crash diagnostics, publish a playable preview | Full CI plus manual gates above |

The detailed Ferrari is a showcase asset, not four different cars. External model hosting and unverified visual transforms remain release risks until tested. Deploy client and server together because this version sends input batches.
