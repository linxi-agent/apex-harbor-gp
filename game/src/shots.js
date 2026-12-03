// Screenshot staging: deterministic race moments for the entry's
// screenshots. Each stage runs the real simulation with AI driving every
// car (the player's included) under a fixed random seed, then freezes on
// a frame that shows the game at its best.

import { createAiDriver, updateAiDriver } from "./ai.js";
import { placeCarOnGrid } from "./physics.js";
import { createRace, updateRace } from "./race.js";
import { gridSlotPosition } from "./tracks.js";
import { createParticleSystem, createTireMarkCanvas, emitCarParticles, stampTireMarks } from "./render.js";
import { seededRandom } from "./tracks.js";

const STEP = 1 / 60;

function withSeededRandom(seed, fn) {
  const original = Math.random;
  Math.random = seededRandom(seed);
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

function prepareAutopilot(race) {
  race.player.ai = createAiDriver(0.99, 2);
  race.player.ai.aggression = 0.3;
  race.phase = "racing";
  race.countdown = 0;
  race.lightsOn = 0;
  for (const car of race.cars) car.lapStartTime = 0;
}

function stepWithAutopilot(race, hooks) {
  updateAiDriver(race.player, race.track, race.cars, race.player.progress, STEP);
  const input = { ...race.player.input };
  updateRace(race, STEP, input);
  if (hooks) hooks(race);
}

export function simulateAutopilot(race, seconds, hooks) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i++) stepWithAutopilot(race, hooks);
}

function makeHooks(marks, particles) {
  return (race) => {
    for (const car of race.cars) {
      stampTireMarks(marks, car);
      emitCarParticles(particles, car, STEP);
    }
  };
}

function finishStage(race, marks, particles) {
  race.message = "";
  race.messageTimer = 0;
  race.goFlash = 0;
  return { race, marks, particles };
}

export function stageCoverShot() {
  return withSeededRandom(42, () => {
    const race = createRace("harbor", "gt", 3);
    const marks = createTireMarkCanvas(race.track);
    const particles = createParticleSystem();
    // Start the player near the front so the lap-2 crossing runs at pace
    // with the field close behind.
    const frontSlot = gridSlotPosition(race.track, 2);
    const displaced = race.cars.find((c) => !c.isPlayer && c.sampleIndex === frontSlot.sampleIndex);
    const backSlot = gridSlotPosition(race.track, 5);
    placeCarOnGrid(race.player, frontSlot);
    race.player.progress = frontSlot.sampleIndex * race.track.spacing - race.track.length;
    race.player.progressMark = race.player.progress;
    if (displaced) {
      placeCarOnGrid(displaced, backSlot);
      displaced.progress = backSlot.sampleIndex * race.track.spacing - race.track.length;
      displaced.progressMark = displaced.progress;
    }
    prepareAutopilot(race);
    const hooks = makeHooks(marks, particles);
    // Run until the player has just crossed into lap 2: freeze a few
    // metres past the checkered line at full speed, with the pack still
    // bunched on the line behind and the leader just ahead.
    let guard = 0;
    while (guard < 60 * 420) {
      stepWithAutopilot(race, hooks);
      guard++;
      const p = race.player;
      const speed = Math.hypot(p.vx, p.vy);
      if (p.lap >= 2 && p.sampleIndex >= 10 && p.sampleIndex <= 22 && speed > 38 && p.position <= 5) break;
      if (p.finished) break;
    }
    return finishStage(race, marks, particles);
  });
}

export function stageDriftShot() {
  return withSeededRandom(7, () => {
    const race = createRace("harbor", "coupe", 3);
    const marks = createTireMarkCanvas(race.track);
    const particles = createParticleSystem();
    const frontSlot = gridSlotPosition(race.track, 3);
    placeCarOnGrid(race.player, frontSlot);
    race.player.progress = frontSlot.sampleIndex * race.track.spacing - race.track.length;
    race.player.progressMark = race.player.progress;
    prepareAutopilot(race);
    const hooks = makeHooks(marks, particles);
    const track = race.track;
    // The tightest corner is the one with the lowest speed limit.
    let hairpin = 0;
    let slowest = Infinity;
    for (let i = 0; i < track.count; i++) {
      if (track.samples[i].speedLimit < slowest) {
        slowest = track.samples[i].speedLimit;
        hairpin = i;
      }
    }
    const approach = ((hairpin - 52) % track.count + track.count) % track.count;
    let guard = 0;
    while (guard < 60 * 200) {
      stepWithAutopilot(race, hooks);
      guard++;
      const idx = race.player.sampleIndex;
      const delta = ((idx - approach) % track.count + track.count) % track.count;
      if (delta < 6) break;
    }
    // Controlled drift through the hairpin: hold the car at a slide angle
    // to the road tangent with counter-steer, and freeze at the apex.
    const turnSign = Math.sign(track.samples[hairpin].curvature) || 1;
    for (let i = 0; i < 170; i++) {
      const p = race.player;
      const ahead = track.samples[(p.sampleIndex + 10) % track.count];
      const roadAngle = Math.atan2(ahead.ty, ahead.tx);
      const desired = roadAngle + turnSign * 0.5;
      let err = desired - p.heading;
      while (err > Math.PI) err -= Math.PI * 2;
      while (err < -Math.PI) err += Math.PI * 2;
      const steer = Math.max(-1, Math.min(1, err * 2.4));
      const input = { steer, throttle: 0.8, brake: 0, handbrake: i > 6 };
      updateRace(race, STEP, input);
      hooks(race);
      const speed = Math.hypot(p.vx, p.vy);
      const toApex = Math.abs(((p.sampleIndex - hairpin) % track.count + track.count) % track.count);
      const nearApex = Math.min(toApex, track.count - toApex) < 16;
      if (i > 20 && nearApex && Math.abs(p.slipAngle) > 0.26 && speed > 14) break;
    }
    return finishStage(race, marks, particles);
  });
}

export function stageNightShot() {
  return withSeededRandom(99, () => {
    const race = createRace("neon", "prototype", 3);
    const marks = createTireMarkCanvas(race.track);
    const particles = createParticleSystem();
    prepareAutopilot(race);
    const hooks = makeHooks(marks, particles);
    // Run until the player is chasing a close pack under the lights.
    let guard = 0;
    while (guard < 60 * 240) {
      stepWithAutopilot(race, hooks);
      guard++;
      if (race.time < 30) continue;
      const p = race.player;
      const rivalAhead = race.cars.some(
        (c) => c !== p && c.progress > p.progress && Math.hypot(c.x - p.x, c.y - p.y) < 38
      );
      if (rivalAhead) break;
    }
    return finishStage(race, marks, particles);
  });
}

export function stageShotByName(name) {
  if (name === "cover") return stageCoverShot();
  if (name === "drift") return stageDriftShot();
  if (name === "night") return stageNightShot();
  return null;
}
