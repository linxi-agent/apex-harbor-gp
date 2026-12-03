// Screenshot staging: deterministic race moments for the entry's
// screenshots. Each stage runs the real simulation with AI driving every
// car (the player's included) under a fixed random seed, then freezes on
// a frame that shows the game at its best.

import { createAiDriver, updateAiDriver } from "./ai.js";
import { placeCarOnGrid } from "./physics.js";
import { applyChampionshipPoints, createRace, updateRace } from "./race.js";
import { gridSlotPosition } from "./tracks.js";
import { createParticleSystem, createTireMarkCanvas, emitCarParticles, stampTireMarks, updateParticles } from "./render.js";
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

function prepareAutopilot(race, skill = 0.99) {
  race.player.ai = createAiDriver(skill, 2);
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
    updateParticles(particles, STEP);
  };
}

function finishStage(race, marks, particles) {
  race.message = "";
  race.messageTimer = 0;
  race.goFlash = 0;
  return { race, marks, particles };
}

// Places a car on the racing line at a sample, travelling at speed —
// used to arrange the final-lap battle the cover shot freezes on.
function placeCarAtSample(car, track, sampleIndex, lateralOffset, speed) {
  const s = track.samples[sampleIndex];
  car.x = s.x + s.nx * lateralOffset;
  car.y = s.y + s.ny * lateralOffset;
  car.heading = Math.atan2(s.ty, s.tx);
  car.vx = s.tx * speed;
  car.vy = s.ty * speed;
  car.sampleIndex = sampleIndex;
  car.drifting = false;
  car.slipAngle = 0;
  car.surface = "road";
  car.steerVisual = 0;
}

// Arranges the closing battle: the leader sits in the player's
// slipstream just ahead, the rest of the field bunches up behind, and
// every car is on the final lap with consistent race state.
function arrangeFinalLapBattle(race) {
  const track = race.track;
  const p = race.player;
  const speed = Math.hypot(p.vx, p.vy);
  const rivals = race.cars.filter((c) => !c.isPlayer);
  const leader = rivals[0];
  const leaderIndex = (p.sampleIndex + 7) % track.count;
  placeCarAtSample(leader, track, leaderIndex, track.samples[leaderIndex].lineOffset, speed * 0.97);
  leader.progress = p.progress + 14;
  leader.progressMark = leader.progress;
  leader.lap = race.totalLaps;
  leader.finished = false;
  leader.nextCheckpoint = p.nextCheckpoint;
  const behindSamples = [9, 15, 22, 29, 36, 43];
  rivals.slice(1).forEach((car, i) => {
    const idx = ((p.sampleIndex - behindSamples[i]) % track.count + track.count) % track.count;
    const lateral = track.samples[idx].lineOffset + (i % 2 === 0 ? -2.3 : 2.3);
    placeCarAtSample(car, track, idx, lateral, speed * 0.96);
    car.progress = p.progress - behindSamples[i] * track.spacing;
    car.progressMark = car.progress;
    car.lap = race.totalLaps;
    car.finished = false;
    car.nextCheckpoint = p.nextCheckpoint;
  });
}

export function stageCoverShot() {
  return withSeededRandom(2024, () => {
    const race = createRace("harbor", "gt", 3);
    const marks = createTireMarkCanvas(race.track);
    const particles = createParticleSystem();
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
    // Run the real race until the player is on the final lap, building
    // speed down the start straight past the finish line.
    let guard = 0;
    while (guard < 60 * 500) {
      stepWithAutopilot(race, hooks);
      guard++;
      const p = race.player;
      const speed = Math.hypot(p.vx, p.vy);
      if (p.lap === race.totalLaps && p.sampleIndex >= 20 && p.sampleIndex <= 40 && speed >= 46) break;
      if (p.finished) break;
    }
    arrangeFinalLapBattle(race);
    // Settle for up to a second of racing: the slipstream engages, the
    // boost flame lights, speed streaks build — freeze at full pace
    // with the leader still just ahead.
    for (let i = 0; i < 75; i++) {
      stepWithAutopilot(race, hooks);
      const p = race.player;
      const leader = race.cars.find((c) => c.position === 1);
      const gap = leader && leader !== p ? leader.progress - p.progress : 0;
      const speed = Math.hypot(p.vx, p.vy);
      if (p.position === 2 && speed >= 53.5 && gap >= 5 && gap <= 22 && p.inSlipstream) break;
    }
    const finished = finishStage(race, marks, particles);
    finished.race.message = "FINAL LAP";
    finished.race.messageTimer = 2.4;
    finished.race.finalLapAnnounced = true;
    return finished;
  });
}

export function stageResultsShot() {
  return withSeededRandom(1234, () => {
    const race = createRace("harbor", "gt", 3);
    const marks = createTireMarkCanvas(race.track);
    const particles = createParticleSystem();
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
    // Run the whole race out so the classification, gaps and best laps
    // on the results screen are the simulation's own numbers.
    let guard = 0;
    while (race.phase !== "finished" && guard < 60 * 900) {
      stepWithAutopilot(race, hooks);
      guard++;
    }
    // Seed the championship with a plausible first round, then bank
    // this race's points so the table tells a season story.
    const standings = {};
    const firstRound = [
      { name: "K. Aoyama", position: 1, isPlayer: false },
      { name: "You", position: 2, isPlayer: true },
      { name: "M. Ferro", position: 3, isPlayer: false },
      { name: "R. Okafor", position: 4, isPlayer: false },
      { name: "J. Lindqvist", position: 5, isPlayer: false },
      { name: "L. Moreau", position: 6, isPlayer: false },
      { name: "T. Brennan", position: 7, isPlayer: false },
      { name: "S. Petrov", position: 8, isPlayer: false },
    ];
    applyChampionshipPoints(standings, firstRound);
    race.championship = applyChampionshipPoints(standings, race.results);
    race.championshipRound = 2;
    race.championshipApplied = true;
    race.nextTrackId = "canyon";
    race.celebrationTime = 1.45;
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
  if (name === "results") return stageResultsShot();
  return null;
}
