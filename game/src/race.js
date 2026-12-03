// Race management: grid, countdown, checkpoints, lap counting, live
// positions and the results table. A lap only counts after the car has
// passed every checkpoint in order and crossed the finish line again.

import { AI_DRIVERS, aiCarStats, getCarDef } from "./cars.js";
import { createAiDriver, updateAiDriver } from "./ai.js";
import {
  applySlipstream,
  createCarState,
  placeCarOnGrid,
  resolveCarCollisions,
  updateCarPhysics,
} from "./physics.js";
import { buildTrackSpline, checkpointSampleIndices, getTrackDef, gridSlotPosition } from "./tracks.js";

export const COUNTDOWN_SECONDS = 3.6;

// Championship points by finishing position, summed across the three
// rounds of a session so every race feeds a season-long table.
export const CHAMPIONSHIP_POINTS = [25, 18, 15, 12, 10, 8, 6, 4];

export function pointsForPosition(position) {
  return CHAMPIONSHIP_POINTS[position - 1] || 0;
}

// Adds one race's points into the running standings (name -> entry) and
// returns the sorted table for display.
export function applyChampionshipPoints(standings, results) {
  for (const row of results) {
    if (!standings[row.name]) standings[row.name] = { name: row.name, points: 0, isPlayer: row.isPlayer };
    standings[row.name].points += pointsForPosition(row.position);
    standings[row.name].isPlayer = row.isPlayer;
  }
  return Object.values(standings).sort((a, b) => b.points - a.points);
}

export function createRace(trackId, playerCarId, totalLaps) {
  const track = buildTrackSpline(getTrackDef(trackId));
  const playerDef = getCarDef(playerCarId);
  const cars = [];
  const player = createCarState(playerDef, playerDef.stats, 5, true);
  player.name = "You";
  cars.push(player);
  AI_DRIVERS.forEach((driver, i) => {
    const def = { name: driver.name, body: driver.body, accent: driver.accent, silhouette: driver.silhouette };
    const car = createCarState(def, aiCarStats(driver), i, false);
    car.ai = createAiDriver(driver.skill, i * 3 + 1);
    cars.push(car);
  });
  // Grid order: AI shuffled by skill, player starts mid-pack in slot 6.
  const gridOrder = [cars[1], cars[2], cars[3], cars[4], cars[5], player, cars[6], cars[7]];
  gridOrder.forEach((car, slot) => {
    const pos = gridSlotPosition(track, slot);
    placeCarOnGrid(car, pos);
    car.progress = pos.sampleIndex * track.spacing - track.length;
    car.progressMark = car.progress;
  });
  return {
    track,
    cars,
    player,
    totalLaps,
    phase: "countdown",
    countdown: COUNTDOWN_SECONDS,
    lightsOn: 0,
    time: 0,
    events: [],
    checkpoints: checkpointSampleIndices(track),
    message: "",
    messageTimer: 0,
    results: [],
    goFlash: 0,
    finishGrace: 0,
    finalLapAnnounced: false,
    celebrationTime: 0,
    championship: null,
    championshipRound: 0,
    championshipApplied: false,
    nextTrackId: null,
  };
}

export function updateRace(race, dt, playerInput) {
  race.events = [];
  if (race.phase === "countdown") {
    race.countdown -= dt;
    race.lightsOn = Math.min(5, Math.floor((COUNTDOWN_SECONDS - race.countdown) / 0.6) + 1);
    if (race.countdown <= 0) {
      race.phase = "racing";
      race.goFlash = 1.2;
      race.message = "GO!";
      race.messageTimer = 1.2;
      for (const car of race.cars) car.lapStartTime = 0;
      race.events.push({ type: "go" });
    }
    return;
  }
  if (race.phase !== "racing") return;
  race.time += dt;
  if (race.goFlash > 0) race.goFlash -= dt;
  if (race.messageTimer > 0) race.messageTimer -= dt;

  race.player.input = playerInput;
  for (const car of race.cars) {
    if (!car.isPlayer && !car.finished) {
      updateAiDriver(car, race.track, race.cars, race.player.progress, dt);
    }
    if (car.finished) {
      car.input = { steer: 0, throttle: 0.4, brake: 0, handbrake: false };
    }
    updateCarPhysics(car, race.track, dt, race.events);
    updateLapAndCheckpoints(race, car);
    updateWrongWay(race, car, dt);
  }
  resolveCarCollisions(race.cars, race.events);
  applySlipstream(race.cars, dt);
  updatePositions(race);

  if (race.player.finished) {
    // Let the rest of the field finish before showing results, with a
    // grace cap so a stranded car cannot hold the screen forever.
    race.finishGrace += dt;
    const allFinished = race.cars.every((car) => car.finished);
    if (allFinished || race.finishGrace > 25) {
      race.phase = "finished";
      race.results = buildResults(race);
    }
  }
}

function updateLapAndCheckpoints(race, car) {
  if (car.finished) return;
  const target = race.checkpoints[car.nextCheckpoint];
  const count = race.track.count;
  let delta = car.sampleIndex - target;
  if (delta > count / 2) delta -= count;
  if (delta < -count / 2) delta += count;
  if (Math.abs(delta) <= 3) {
    if (car.nextCheckpoint === race.checkpoints.length - 1) {
      completeLap(race, car);
    } else {
      car.nextCheckpoint++;
    }
  }
}

function completeLap(race, car) {
  car.nextCheckpoint = 0;
  const lapTime = race.time - car.lapStartTime;
  if (car.lap >= 1 && lapTime > 5) {
    car.lastLapTime = lapTime;
    if (!car.bestLapTime || lapTime < car.bestLapTime) car.bestLapTime = lapTime;
  }
  car.lapStartTime = race.time;
  car.lap++;
  // The final lap is announced the moment the race leader starts it,
  // whoever is driving, so the run to the flag always has its moment.
  if (car.lap === race.totalLaps && car.position === 1 && !race.finalLapAnnounced) {
    race.finalLapAnnounced = true;
    race.message = "FINAL LAP";
    race.messageTimer = 2.4;
  }
  if (car.isPlayer) {
    if (car.lap === race.totalLaps) {
      race.finalLapAnnounced = true;
      race.message = "FINAL LAP";
      race.messageTimer = 2.4;
    } else if (car.lap <= race.totalLaps) {
      race.message = "LAP " + car.lap;
      race.messageTimer = 1.4;
    }
  }
  if (car.lap > race.totalLaps) {
    car.finished = true;
    car.finishTime = race.time;
    if (car.isPlayer) {
      race.message = "FINISH!";
      race.messageTimer = 3;
    }
  }
}

function updateWrongWay(race, car, dt) {
  if (race.time - car.progressMarkTime >= 1) {
    const moved = car.progress - car.progressMark;
    car.wrongWayTimer = moved < -4 ? car.wrongWayTimer + 1 : 0;
    car.progressMark = car.progress;
    car.progressMarkTime = race.time;
  }
  if (car.wrongWayTimer > 0) car.wrongWayTimer += dt * 0;
}

export function updatePositions(race) {
  const sorted = [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  sorted.forEach((car, i) => {
    car.position = i + 1;
  });
  return sorted;
}

export function buildResults(race) {
  const sorted = updatePositions(race);
  const winnerTime = sorted[0].finished ? sorted[0].finishTime : race.time;
  return sorted.map((car, i) => ({
    position: i + 1,
    name: car.name,
    carName: car.def.name || car.name,
    isPlayer: car.isPlayer,
    totalTime: car.finished ? car.finishTime : race.time,
    gap: car.finished ? car.finishTime - winnerTime : null,
    bestLap: car.bestLapTime,
    finished: car.finished,
  }));
}

export function currentLapTime(race, car) {
  if (race.phase === "countdown") return 0;
  return Math.max(0, race.time - car.lapStartTime);
}

export function formatTime(seconds) {
  if (!seconds || seconds <= 0) return "--:--.---";
  const mins = Math.floor(seconds / 60);
  const secs = seconds - mins * 60;
  const secText = secs < 10 ? "0" + secs.toFixed(3) : secs.toFixed(3);
  return mins + ":" + secText;
}

export function formatGap(seconds) {
  if (seconds === null || seconds === undefined) return "DNF";
  if (seconds <= 0) return "—";
  return "+" + seconds.toFixed(3);
}
