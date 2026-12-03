// Apex Harbor GP entry point: screen state machine (menu, help, race),
// the fixed-step game loop, mouse and keyboard handling, and the
// screenshot staging hook used to capture the entry's screenshots.

import {
  createAudioEngine,
  playCountdownBeep,
  playGoTone,
  startAudio,
  toggleMute,
  updateEngineSound,
} from "./audio.js";
import { CAR_DEFS } from "./cars.js";
import {
  drawHelpScreen,
  drawHud,
  drawMenuScreen,
  drawPauseOverlay,
  drawResultsScreen,
} from "./hud.js";
import { endInputFrame, initInput, readPlayerInput, wasPressed } from "./input.js";
import { forwardSpeed, resetCarToTrack } from "./physics.js";
import { applyChampionshipPoints, createRace, updateRace } from "./race.js";
import {
  buildTrackCanvas,
  createCamera,
  createParticleSystem,
  createTireMarkCanvas,
  drawCar,
  drawParticles,
  drawWorld,
  emitCarParticles,
  emitScrapeSparks,
  snapCamera,
  stampTireMarks,
  updateCamera,
  updateParticles,
} from "./render.js";
import { stageShotByName } from "./shots.js";

const VIEW = { width: 1280, height: 720 };
const STEP = 1 / 60;
const TRACK_ORDER = ["harbor", "canyon", "neon"];

const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");

const game = {
  screen: "menu",
  menu: { carIndex: 0, trackId: "harbor", laps: 3 },
  menuRegions: [],
  race: null,
  camera: createCamera(),
  trackImage: null,
  marks: null,
  particles: createParticleSystem(),
  audio: createAudioEngine(),
  paused: false,
  accumulator: 0,
  lastTimestamp: 0,
  lastLights: 0,
  shotMode: null,
  frameCount: 0,
  championship: {},
  championshipRound: 0,
};

export function startRace(trackId, carId, laps) {
  game.race = createRace(trackId, carId, laps);
  game.trackImage = buildTrackCanvas(game.race.track);
  game.marks = createTireMarkCanvas(game.race.track);
  game.particles = createParticleSystem();
  game.paused = false;
  game.lastLights = 0;
  snapCamera(game.camera, game.race.player);
  game.screen = "race";
}

function startSelectedRace() {
  startAudio(game.audio);
  startRace(game.menu.trackId, CAR_DEFS[game.menu.carIndex].id, game.menu.laps);
}

function nextTrackId(current) {
  const i = TRACK_ORDER.indexOf(current);
  return TRACK_ORDER[(i + 1) % TRACK_ORDER.length];
}

function drawCarPreview(context, def, x, y, scale) {
  const fake = {
    def, x: 0, y: 0, heading: -0.45, steerVisual: 0.3, isPlayer: false,
  };
  context.save();
  context.translate(x, y);
  context.scale(scale, scale);
  drawCar(context, fake);
  context.restore();
}

function renderFrame() {
  if (game.screen === "menu" || game.screen === "help") {
    game.menuRegions = drawMenuScreen(ctx, game.menu, VIEW, drawCarPreview);
    if (game.screen === "help") drawHelpScreen(ctx, VIEW);
    return;
  }
  if (!game.race) return;
  drawWorld(ctx, game.race, game.camera, game.trackImage, game.marks, VIEW);
  drawParticles(ctx, game.particles, game.camera, VIEW);
  drawHud(ctx, game.race, VIEW);
  if (game.race.phase === "finished") drawResultsScreen(ctx, game.race, VIEW, drawCarPreview);
  else if (game.paused) drawPauseOverlay(ctx, VIEW);
}

function stepRace(dt) {
  const race = game.race;
  const input = readPlayerInput();
  updateRace(race, dt, input);
  for (const event of race.events) {
    if (event.type === "scrape") emitScrapeSparks(game.particles, event.x, event.y);
    if (event.type === "contact") emitScrapeSparks(game.particles, event.x, event.y);
    if (event.type === "go") playGoTone(game.audio);
  }
  if (race.phase === "countdown" && race.lightsOn > game.lastLights) {
    game.lastLights = race.lightsOn;
    playCountdownBeep(game.audio);
  }
  for (const car of race.cars) {
    stampTireMarks(game.marks, car);
    emitCarParticles(game.particles, car, dt);
  }
  updateParticles(game.particles, dt);
  updateCamera(game.camera, race.player, dt);
  const ratio = Math.min(1, Math.abs(forwardSpeed(race.player)) / race.player.stats.topSpeed);
  updateEngineSound(game.audio, ratio, race.player.drifting, race.phase === "racing");
  // The moment the classification is final, bank the championship
  // points and name the next round for the results screen.
  if (race.phase === "finished" && !race.championshipApplied) {
    race.championshipApplied = true;
    game.championshipRound++;
    race.championship = applyChampionshipPoints(game.championship, race.results);
    race.championshipRound = game.championshipRound;
    race.nextTrackId = nextTrackId(race.track.def.id);
  }
}

function handleRaceKeys() {
  if (wasPressed("p") || wasPressed("escape")) {
    if (game.race && game.race.phase === "finished") {
      game.screen = "menu";
      game.race = null;
    } else {
      game.paused = !game.paused;
    }
  }
  if (wasPressed("r") && game.race && game.race.phase === "racing") {
    resetCarToTrack(game.race.player, game.race.track);
  }
  if (wasPressed("m")) toggleMute(game.audio);
  if (game.race && game.race.phase === "finished") {
    if (wasPressed("enter")) startSelectedRace();
    if (wasPressed("n")) {
      game.menu.trackId = nextTrackId(game.menu.trackId);
      startSelectedRace();
    }
  }
}

function handleMenuKeys() {
  if (wasPressed("enter")) startSelectedRace();
  if (wasPressed("arrowup") || wasPressed("w")) {
    game.menu.carIndex = (game.menu.carIndex + CAR_DEFS.length - 1) % CAR_DEFS.length;
  }
  if (wasPressed("arrowdown") || wasPressed("s")) {
    game.menu.carIndex = (game.menu.carIndex + 1) % CAR_DEFS.length;
  }
}

function gameLoop(timestamp) {
  requestAnimationFrame(gameLoop);
  const dt = Math.min(0.05, (timestamp - game.lastTimestamp) / 1000 || 0);
  game.lastTimestamp = timestamp;
  game.frameCount++;
  if (game.shotMode) {
    renderFrame();
    window.__shotReady = true;
    return;
  }
  if (game.screen === "race" && game.race) {
    handleRaceKeys();
    // handleRaceKeys may have left the race (Esc on the results screen
    // returns to the menu and clears game.race), so re-check before use.
    if (!game.paused && game.race && game.race.phase !== "finished") {
      game.accumulator += dt;
      let steps = 0;
      while (game.accumulator >= STEP && steps < 4) {
        stepRace(STEP);
        game.accumulator -= STEP;
        steps++;
      }
      if (steps === 4) game.accumulator = 0;
    }
    // The results celebration (fireworks, confetti, flag wave) keeps
    // its own clock while the classification sits on screen.
    if (game.race && game.race.phase === "finished") {
      game.race.celebrationTime += dt;
    }
  } else if (game.screen === "menu") {
    handleMenuKeys();
  }
  renderFrame();
  endInputFrame();
}

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (VIEW.width / rect.width),
    y: (event.clientY - rect.top) * (VIEW.height / rect.height),
  };
}

function onCanvasClick(event) {
  startAudio(game.audio);
  const point = canvasPoint(event);
  if (game.screen === "help") {
    game.screen = "menu";
    return;
  }
  if (game.screen !== "menu") return;
  for (const region of game.menuRegions) {
    if (point.x >= region.x && point.x <= region.x + region.w &&
        point.y >= region.y && point.y <= region.y + region.h) {
      activateMenuRegion(region.id);
      return;
    }
  }
}

function activateMenuRegion(id) {
  if (id === "start") startSelectedRace();
  else if (id === "help") game.screen = "help";
  else if (id.startsWith("car-")) game.menu.carIndex = Number(id.slice(4));
  else if (id.startsWith("track-")) game.menu.trackId = id.slice(6);
  else if (id.startsWith("laps-")) game.menu.laps = Number(id.slice(5));
}

function setupShotMode(name) {
  game.shotMode = name;
  if (name === "menu") {
    game.menu.carIndex = 3;
    game.menu.trackId = "neon";
    game.menu.laps = 5;
    game.screen = "menu";
    return;
  }
  const staged = stageShotByName(name);
  if (!staged) return;
  game.race = staged.race;
  game.marks = staged.marks;
  game.particles = staged.particles;
  game.trackImage = buildTrackCanvas(game.race.track);
  snapCamera(game.camera, game.race.player);
  // Frame the cover shot on the final-lap battle: camera sits between
  // the player and the leader, pulled back toward the finish line so
  // the gantry, checkered band and grandstand share the frame.
  if (name === "cover") {
    const s0 = game.race.track.samples[0];
    const leader = game.race.cars.find((c) => c.position === 1) || game.race.player;
    const midX = (game.race.player.x + leader.x) / 2;
    const midY = (game.race.player.y + leader.y) / 2;
    // Blend toward the line so the gantry and grandstand stay in frame
    // while the two cars fight on the right of the shot.
    game.camera.x = (s0.x + s0.tx * 6) * 0.38 + midX * 0.62;
    game.camera.y = (s0.y + s0.ty * 6) * 0.38 + midY * 0.62;
    game.camera.scale = 8.3;
  }
  if (name === "drift") game.camera.scale = 6.4;
  if (name === "night") game.camera.scale = 6.0;
  if (name === "results") {
    const s0 = game.race.track.samples[0];
    game.camera.x = s0.x + s0.tx * 16;
    game.camera.y = s0.y + s0.ty * 16;
    game.camera.scale = 6.2;
  }
  game.screen = "race";
}

function boot() {
  initInput(canvas);
  canvas.addEventListener("click", onCanvasClick);
  const params = new URLSearchParams(window.location.search);
  const shot = params.get("shot");
  if (shot) setupShotMode(shot);
  window.__game = {
    game,
    startRace,
    startSelectedRace,
    getState() {
      const race = game.race;
      return {
        screen: game.screen,
        phase: race ? race.phase : null,
        time: race ? race.time : 0,
        player: race ? {
          x: race.player.x, y: race.player.y,
          lap: race.player.lap, position: race.player.position,
          speed: Math.hypot(race.player.vx, race.player.vy),
          finished: race.player.finished,
        } : null,
        cars: race ? race.cars.map((c) => ({
          name: c.name, x: c.x, y: c.y, lap: c.lap, progress: c.progress,
        })) : [],
        frameCount: game.frameCount,
      };
    },
  };
  requestAnimationFrame(gameLoop);
}

boot();
