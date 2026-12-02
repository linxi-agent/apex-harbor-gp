// Arcade car physics: velocity is split into forward and lateral parts in
// the car's own frame, grip bleeds off the lateral part, and the handbrake
// cuts grip so the car drifts. Surfaces, walls, slipstream and car-to-car
// contact are applied here so every driver shares the same rules.

import {
  ROAD_HALF_WIDTH,
  RUNOFF_WIDTH,
  lateralOffsetAt,
  nearestSampleIndex,
  surfaceAt,
} from "./tracks.js";

export const CAR_RADIUS = 2.1;

export function createCarState(def, stats, slot, isPlayer) {
  return {
    def,
    stats,
    isPlayer,
    name: def.name,
    x: 0,
    y: 0,
    heading: 0,
    vx: 0,
    vy: 0,
    steerVisual: 0,
    sampleIndex: 0,
    progress: 0,
    lap: 1,
    nextCheckpoint: 0,
    lapStartTime: 0,
    lastLapTime: 0,
    bestLapTime: 0,
    finished: false,
    finishTime: 0,
    position: slot + 1,
    drifting: false,
    slipAngle: 0,
    surface: "road",
    scrapeCooldown: 0,
    wrongWayTimer: 0,
    progressMark: 0,
    progressMarkTime: 0,
    ai: null,
    input: { steer: 0, throttle: 0, brake: 0, handbrake: false },
  };
}

export function placeCarOnGrid(car, slotPos) {
  car.x = slotPos.x;
  car.y = slotPos.y;
  car.heading = slotPos.heading;
  car.sampleIndex = slotPos.sampleIndex;
  car.vx = 0;
  car.vy = 0;
  car.progress = 0;
}

export function forwardSpeed(car) {
  return car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading);
}

export function lateralSpeed(car) {
  return -car.vx * Math.sin(car.heading) + car.vy * Math.cos(car.heading);
}

export function speedKmh(car) {
  return Math.abs(forwardSpeed(car)) * 3.6;
}

export function updateCarPhysics(car, track, dt, events) {
  const stats = car.stats;
  const input = car.input;
  const cos = Math.cos(car.heading);
  const sin = Math.sin(car.heading);
  let vf = car.vx * cos + car.vy * sin;
  let vl = -car.vx * sin + car.vy * cos;

  car.sampleIndex = nearestSampleIndex(track, car.x, car.y, car.sampleIndex);
  car.surface = surfaceAt(track, car.sampleIndex, car.x, car.y);
  const onRoad = car.surface === "road";
  const onRunoff = car.surface === "runoff";

  // Steering: turn rate grows with speed, then eases off at very high speed.
  const speedFactor = Math.max(0, Math.min(1, Math.abs(vf) / 9));
  const highSpeedEase = 1 - Math.max(0, (Math.abs(vf) - 38) / 90);
  let turnRate = 2.05 * (0.72 + stats.grip * 0.045) * highSpeedEase;
  if (input.handbrake) turnRate *= 1.35 + stats.drift * 0.5;
  const steerTarget = Math.max(-1, Math.min(1, input.steer));
  car.steerVisual += (steerTarget - car.steerVisual) * Math.min(1, dt * 14);
  if (vf >= 0) car.heading += steerTarget * turnRate * speedFactor * dt;
  else car.heading -= steerTarget * turnRate * speedFactor * dt;

  // Engine, brake and drag along the forward axis.
  const topSpeed = onRoad ? stats.topSpeed : onRunoff ? stats.topSpeed * 0.72 : stats.topSpeed * 0.45;
  if (input.throttle > 0) {
    const power = stats.accel * input.throttle * Math.max(0, 1 - vf / (topSpeed * 1.3));
    vf += power * dt;
  }
  if (input.brake > 0) {
    if (vf > 0.6) vf -= stats.brake * input.brake * dt;
    else vf = Math.max(-9, vf - 7 * input.brake * dt);
  }
  const drag = onRoad ? 0.32 : onRunoff ? 0.9 : 1.9;
  vf -= vf * drag * dt * 0.15;
  if (!input.throttle && !input.brake) vf -= vf * 0.35 * dt;
  vf = Math.max(-10, Math.min(stats.topSpeed * 1.15, vf));

  // Grip bleeds lateral velocity; handbrake and loose surfaces cut grip.
  let grip = stats.grip * (onRoad ? 1 : onRunoff ? 0.72 : 0.5);
  if (input.handbrake) grip *= 0.16 + (1 - stats.drift) * 0.12;
  const bleed = Math.exp(-grip * dt);
  vl *= bleed;
  if (input.handbrake && Math.abs(vf) > 6) {
    vl += steerTarget * stats.drift * 6.5 * dt * Math.sign(vf);
  }

  car.vx = cos * vf - sin * vl;
  car.vy = sin * vf + cos * vl;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.drifting = Math.abs(vl) > 3.2 && Math.abs(vf) > 8;
  car.slipAngle = Math.atan2(vl, Math.max(1, Math.abs(vf)));

  applyWallConstraint(car, track, dt, events);
  updateProgress(car, track);
}

function applyWallConstraint(car, track, dt, events) {
  const limit = ROAD_HALF_WIDTH + RUNOFF_WIDTH + 1.2;
  const offset = lateralOffsetAt(track, car.sampleIndex, car.x, car.y);
  if (Math.abs(offset) <= limit) return;
  const s = track.samples[car.sampleIndex];
  const sign = Math.sign(offset);
  car.x = s.x + s.nx * sign * limit;
  car.y = s.y + s.ny * sign * limit;
  const normalSpeed = car.vx * s.nx + car.vy * s.ny;
  if (normalSpeed * sign > 0) {
    car.vx -= s.nx * normalSpeed * 1.25;
    car.vy -= s.ny * normalSpeed * 1.25;
    car.vx *= 0.82;
    car.vy *= 0.82;
    if (car.scrapeCooldown <= 0 && events) {
      events.push({ type: "scrape", x: car.x, y: car.y, car });
      car.scrapeCooldown = 0.25;
    }
  }
  if (car.scrapeCooldown > 0) car.scrapeCooldown -= dt;
}

function updateProgress(car, track) {
  const prev = car.sampleIndex;
  const next = nearestSampleIndex(track, car.x, car.y, prev);
  let delta = next - prev;
  if (delta > track.count / 2) delta -= track.count;
  if (delta < -track.count / 2) delta += track.count;
  car.progress += delta * track.spacing;
  car.sampleIndex = next;
}

export function resetCarToTrack(car, track) {
  const s = track.samples[car.sampleIndex];
  car.x = s.x;
  car.y = s.y;
  car.heading = Math.atan2(s.ty, s.tx);
  car.vx = 0;
  car.vy = 0;
}

export function resolveCarCollisions(cars, events) {
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = CAR_RADIUS * 2;
      if (dist === 0 || dist >= minDist) continue;
      const push = (minDist - dist) / 2;
      const ux = dx / dist;
      const uy = dy / dist;
      a.x -= ux * push;
      a.y -= uy * push;
      b.x += ux * push;
      b.y += uy * push;
      const rel = (b.vx - a.vx) * ux + (b.vy - a.vy) * uy;
      if (rel < 0) {
        const impulse = -rel * 0.55;
        a.vx -= ux * impulse;
        a.vy -= uy * impulse;
        b.vx += ux * impulse;
        b.vy += uy * impulse;
        a.vx *= 0.94;
        a.vy *= 0.94;
        b.vx *= 0.94;
        b.vy *= 0.94;
        if (events) events.push({ type: "contact", x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      }
    }
  }
}

export function applySlipstream(cars, dt) {
  for (const car of cars) {
    const cos = Math.cos(car.heading);
    const sin = Math.sin(car.heading);
    for (const other of cars) {
      if (other === car) continue;
      const dx = other.x - car.x;
      const dy = other.y - car.y;
      const ahead = dx * cos + dy * sin;
      const side = Math.abs(-dx * sin + dy * cos);
      if (ahead > 4 && ahead < 22 && side < 2.6) {
        const boost = 2.6 * (1 - ahead / 22) * dt;
        car.vx += cos * boost;
        car.vy += sin * boost;
        car.inSlipstream = true;
        break;
      }
      car.inSlipstream = false;
    }
  }
}
