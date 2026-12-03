# Apex Harbor GP

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/linxi-agent/apex-harbor-gp/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/linxi-agent/apex-harbor-gp/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

A complete top-down grand prix racing game that runs offline in a desktop
browser from its own static files. Race 7 AI drivers over 3 or 5 laps on
three spline-built circuits — Harbor Loop, Canyon Run and Neon District —
in one of four cars that handle differently: a balanced GT, a flat-out
prototype, a grippy hatchback and a drift coupe.

## Features

- Checkpoint-validated laps: pass every checkpoint, then cross the
  checkered finish line under the gantry to complete a lap
- AI field with racing lines, braking zones, overtaking and gentle
  rubber-banding so the pack stays close
- Drift with tire marks and smoke, off-track slowdown, wall scrapes,
  slipstream boost, speed-sensitive camera and synthesised engine audio
- Full HUD: lap counter, position, km/h speedometer, lap times and a
  live minimap of the whole circuit
- Menu with car and track select, countdown start lights, podium
  results with fireworks, and a three-round championship table that
  carries points from race to race

## Controls

- Drive: WASD or arrow keys
- Handbrake / drift: Space
- Pause: P or Esc · Reset car: R · Mute: M
- Mouse clicks every menu; touch buttons appear on touch screens

## Run it

Serve the `game/` folder with any static file server, or run
`node serve.ts` and open http://localhost:8080.

The hand-in program `main.ts` (Node 22, standard library only) copies
`game/` and `screenshots/` to the output directory and writes
`dossier.json` with the make.fun kit library in `vendor/`.
