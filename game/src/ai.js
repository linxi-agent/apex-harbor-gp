// AI drivers: each follows the racing line toward a lookahead point,
// brakes for the precomputed corner speed limits, shifts line to pass,
// and rubber-bands gently so the field stays close for the whole race.

import { forwardSpeed } from "./physics.js";
import { ROAD_HALF_WIDTH, sampleAhead } from "./tracks.js";

export function createAiDriver(skill, seedOffset) {
  return {
    skill,
    lineBias: (seedOffset % 5 - 2) * 0.7,
    aggression: 0.35 + (seedOffset % 4) * 0.16,
    mistakeTimer: 6 + (seedOffset % 7),
    mistakeAmount: 0,
    passOffset: 0,
  };
}

export function updateAiDriver(car, track, cars, playerProgress, dt) {
  const ai = car.ai;
  const speed = Math.max(0, forwardSpeed(car));
  const lookahead = 9 + speed * 0.85;
  const targetSample = sampleAhead(track, car.sampleIndex, lookahead);

  // Overtaking: if a slower car sits just ahead, aim beside it.
  ai.passOffset *= Math.max(0, 1 - dt * 1.6);
  for (const other of cars) {
    if (other === car) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const ahead = dx * Math.cos(car.heading) + dy * Math.sin(car.heading);
    const side = -dx * Math.sin(car.heading) + dy * Math.cos(car.heading);
    if (ahead > 3 && ahead < 16 && Math.abs(side) < 3.4) {
      ai.passOffset = side >= 0 ? -3.6 : 3.6;
    }
  }

  // Occasional small mistakes keep the field human and close.
  ai.mistakeTimer -= dt;
  if (ai.mistakeTimer <= 0) {
    ai.mistakeTimer = 9 + Math.random() * 14;
    ai.mistakeAmount = (Math.random() - 0.5) * 2.4 * (1.05 - ai.skill);
  }
  ai.mistakeAmount *= Math.max(0, 1 - dt * 0.8);

  const lineOffset = clamp(
    targetSample.lineOffset + ai.lineBias + ai.passOffset + ai.mistakeAmount,
    -ROAD_HALF_WIDTH + 1.6,
    ROAD_HALF_WIDTH - 1.6
  );
  const targetX = targetSample.x + targetSample.nx * lineOffset;
  const targetY = targetSample.y + targetSample.ny * lineOffset;
  const desired = Math.atan2(targetY - car.y, targetX - car.x);
  const angleError = wrapAngle(desired - car.heading);
  car.input.steer = clamp(angleError * 2.1, -1, 1);

  // Target speed: the lowest corner limit inside the braking zone ahead.
  let limit = car.stats.topSpeed;
  const brakeZone = 26 + speed * 1.5;
  for (let d = 4; d < brakeZone; d += 6) {
    const s = sampleAhead(track, car.sampleIndex, d);
    const reachable = Math.sqrt(s.speedLimit * s.speedLimit + 2 * 12 * d);
    if (reachable < limit) limit = reachable;
  }
  limit *= 0.93 + ai.skill * 0.13;

  // Rubber-banding: chase harder when behind the player, ease off ahead.
  const gap = car.progress - playerProgress;
  if (gap < -45) limit *= 1.055;
  else if (gap < -20) limit *= 1.025;
  else if (gap > 55) limit *= 0.96;
  else if (gap > 28) limit *= 0.982;

  if (speed > limit + 1.2) {
    car.input.throttle = 0;
    car.input.brake = clamp((speed - limit) / 9, 0.25, 1);
  } else if (speed < limit - 1) {
    car.input.throttle = 1;
    car.input.brake = 0;
  } else {
    car.input.throttle = 0.55;
    car.input.brake = 0;
  }

  // Hairpins: a dab of handbrake when the corner is very tight.
  const tight = Math.abs(targetSample.curvature) > 0.045 && speed > 15;
  car.input.handbrake = tight && Math.abs(angleError) > 0.5 && ai.aggression > 0.5;
}

function clamp(value, lo, hi) {
  return Math.max(lo, Math.min(hi, value));
}

function wrapAngle(angle) {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}
