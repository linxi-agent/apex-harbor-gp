// Heads-up display and screens: lap counter, position, speedometer,
// minimap, countdown lights, the car/track select menu and results.
// Everything is drawn on the canvas so screenshots show the full game.

import { CAR_DEFS, statBarFraction } from "./cars.js";
import { speedKmh } from "./physics.js";
import { currentLapTime, formatGap, formatTime } from "./race.js";
import { buildTrackSpline, getTrackDef } from "./tracks.js";

const PANEL = "rgba(10,18,32,0.78)";
const PANEL_LINE = "rgba(255,255,255,0.25)";
const TEXT = "#f4f8ff";
const ACCENT = "#ffd23c";

export function drawHud(ctx, race, view) {
  drawLapPanel(ctx, race, view);
  drawTimesPanel(ctx, race, view);
  drawMinimap(ctx, race, view);
  drawSpeedometer(ctx, race, view);
  drawSlipstreamBadge(ctx, race, view);
  if (race.phase === "countdown") drawCountdownLights(ctx, race, view);
  if (race.messageTimer > 0 && race.message) drawCenterMessage(ctx, race.message, view);
  if (race.player.wrongWayTimer > 0.5) drawWrongWay(ctx, view);
  if (race.goFlash > 0) drawGoFlash(ctx, view);
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PANEL;
  ctx.strokeStyle = PANEL_LINE;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.stroke();
}

export function drawLapPanel(ctx, race, view) {
  panel(ctx, 18, 16, 252, 104);
  ctx.fillStyle = ACCENT;
  ctx.font = "bold 17px Arial";
  ctx.textAlign = "left";
  ctx.fillText("LAP", 36, 48);
  ctx.fillStyle = TEXT;
  ctx.font = "bold 52px Arial";
  const lapShown = Math.min(race.player.lap, race.totalLaps);
  ctx.fillText(lapShown + "/" + race.totalLaps, 34, 102);
  ctx.font = "bold 17px Arial";
  ctx.fillStyle = ACCENT;
  ctx.fillText("POS", 168, 48);
  ctx.fillStyle = TEXT;
  ctx.font = "bold 52px Arial";
  ctx.fillText(String(race.player.position), 166, 102);
  ctx.font = "bold 20px Arial";
  ctx.fillStyle = "#9fb4cc";
  ctx.fillText("/8", 206, 102);
  void view;
}

export function drawTimesPanel(ctx, race, view) {
  const x = view.width / 2 - 170;
  panel(ctx, x, 16, 340, 76);
  ctx.textAlign = "center";
  ctx.font = "bold 14px Arial";
  ctx.fillStyle = "#9fb4cc";
  ctx.fillText("TIME", x + 62, 40);
  ctx.fillText("LAST LAP", x + 170, 40);
  ctx.fillText("BEST LAP", x + 278, 40);
  ctx.font = "bold 25px Arial";
  ctx.fillStyle = TEXT;
  ctx.fillText(formatTime(currentLapTime(race, race.player)), x + 62, 72);
  ctx.fillText(formatTime(race.player.lastLapTime), x + 170, 72);
  ctx.fillStyle = ACCENT;
  ctx.fillText(formatTime(race.player.bestLapTime), x + 278, 72);
}

export function drawSpeedometer(ctx, race, view) {
  const x = view.width - 268;
  const y = view.height - 150;
  panel(ctx, x, y, 250, 132);
  const kmh = Math.round(speedKmh(race.player));
  ctx.textAlign = "right";
  ctx.fillStyle = TEXT;
  ctx.font = "bold 74px Arial";
  ctx.fillText(String(kmh), x + 168, y + 82);
  ctx.font = "bold 22px Arial";
  ctx.fillStyle = ACCENT;
  ctx.fillText("km/h", x + 238, y + 82);
  // Speed bar
  const frac = Math.min(1, kmh / 260);
  ctx.fillStyle = "rgba(255,255,255,0.15)";
  ctx.fillRect(x + 18, y + 100, 214, 12);
  ctx.fillStyle = frac > 0.85 ? "#e33f36" : ACCENT;
  ctx.fillRect(x + 18, y + 100, 214 * frac, 12);
  ctx.textAlign = "left";
  ctx.font = "bold 14px Arial";
  ctx.fillStyle = "#9fb4cc";
  ctx.fillText(race.player.def.name.toUpperCase(), x + 18, y + 30);
}

function drawSlipstreamBadge(ctx, race, view) {
  if (!race.player.inSlipstream) return;
  panel(ctx, 18, view.height - 78, 230, 52);
  ctx.fillStyle = "#37e0ff";
  ctx.font = "bold 22px Arial";
  ctx.textAlign = "left";
  ctx.fillText("SLIPSTREAM!", 34, view.height - 44);
}

export function drawMinimap(ctx, race, view) {
  const w = 252;
  const h = 196;
  const x = view.width - w - 18;
  const y = 16;
  panel(ctx, x, y, w, h);
  const track = race.track;
  const { bounds } = track;
  const scaleX = (w - 28) / (bounds.maxX - bounds.minX);
  const scaleY = (h - 40) / (bounds.maxY - bounds.minY);
  const scale = Math.min(scaleX, scaleY);
  const ox = x + w / 2 - ((bounds.minX + bounds.maxX) / 2) * scale;
  const oy = y + h / 2 + 8 - ((bounds.minY + bounds.maxY) / 2) * scale;
  ctx.strokeStyle = "#e8eef7";
  ctx.lineWidth = 5;
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (let i = 0; i <= track.count; i += 3) {
    const s = track.samples[i % track.count];
    const px = ox + s.x * scale;
    const py = oy + s.y * scale;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = "#3a4356";
  ctx.lineWidth = 2.4;
  ctx.stroke();
  // Start line tick
  const s0 = track.samples[0];
  ctx.fillStyle = ACCENT;
  ctx.fillRect(ox + s0.x * scale - 3, oy + s0.y * scale - 3, 6, 6);
  for (const car of race.cars) {
    ctx.fillStyle = car.isPlayer ? ACCENT : car.def.body;
    ctx.strokeStyle = "rgba(0,0,0,0.6)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(ox + car.x * scale, oy + car.y * scale, car.isPlayer ? 5 : 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = "#9fb4cc";
  ctx.font = "bold 13px Arial";
  ctx.textAlign = "left";
  ctx.fillText(track.def.name.toUpperCase(), x + 14, y + 22);
}

export function drawCountdownLights(ctx, race, view) {
  const cx = view.width / 2;
  const cy = 190;
  panel(ctx, cx - 190, cy - 52, 380, 104);
  for (let i = 0; i < 5; i++) {
    const on = i < race.lightsOn;
    ctx.fillStyle = on ? "#e33f36" : "#3a4356";
    ctx.beginPath();
    ctx.arc(cx - 128 + i * 64, cy, 24, 0, Math.PI * 2);
    ctx.fill();
    if (on) {
      ctx.fillStyle = "rgba(227,63,54,0.3)";
      ctx.beginPath();
      ctx.arc(cx - 128 + i * 64, cy, 34, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = TEXT;
  ctx.font = "bold 20px Arial";
  ctx.textAlign = "center";
  ctx.fillText("GET READY", cx, cy + 44);
}

function drawGoFlash(ctx, view) {
  ctx.fillStyle = "rgba(60,220,120,0.16)";
  ctx.fillRect(0, 0, view.width, view.height);
}

export function drawCenterMessage(ctx, message, view) {
  ctx.textAlign = "center";
  ctx.font = "bold 64px Arial";
  ctx.lineWidth = 8;
  ctx.strokeStyle = "rgba(8,14,24,0.85)";
  ctx.strokeText(message, view.width / 2, 300);
  ctx.fillStyle = ACCENT;
  ctx.fillText(message, view.width / 2, 300);
}

function drawWrongWay(ctx, view) {
  ctx.textAlign = "center";
  ctx.font = "bold 34px Arial";
  ctx.fillStyle = "#e33f36";
  ctx.fillText("WRONG WAY!", view.width / 2, 360);
}

export function drawPauseOverlay(ctx, view) {
  ctx.fillStyle = "rgba(6,10,18,0.62)";
  ctx.fillRect(0, 0, view.width, view.height);
  ctx.textAlign = "center";
  ctx.fillStyle = TEXT;
  ctx.font = "bold 52px Arial";
  ctx.fillText("PAUSED", view.width / 2, view.height / 2 - 30);
  ctx.font = "22px Arial";
  ctx.fillStyle = "#c8d6ea";
  ctx.fillText("P / Esc to resume · R reset car · M mute", view.width / 2, view.height / 2 + 16);
}

export function drawResultsScreen(ctx, race, view) {
  ctx.fillStyle = "rgba(6,10,18,0.72)";
  ctx.fillRect(0, 0, view.width, view.height);
  const w = 640;
  const h = 520;
  const x = view.width / 2 - w / 2;
  const y = view.height / 2 - h / 2;
  panel(ctx, x, y, w, h);
  ctx.textAlign = "center";
  ctx.fillStyle = ACCENT;
  ctx.font = "bold 38px Arial";
  ctx.fillText("RACE RESULTS", view.width / 2, y + 54);
  ctx.font = "19px Arial";
  ctx.fillStyle = "#c8d6ea";
  ctx.fillText(race.track.def.name + " · " + race.totalLaps + " laps", view.width / 2, y + 84);
  ctx.textAlign = "left";
  ctx.font = "bold 16px Arial";
  ctx.fillStyle = "#9fb4cc";
  ctx.fillText("POS", x + 36, y + 124);
  ctx.fillText("DRIVER", x + 100, y + 124);
  ctx.fillText("TOTAL", x + 330, y + 124);
  ctx.fillText("GAP", x + 450, y + 124);
  ctx.fillText("BEST LAP", x + 530, y + 124);
  race.results.forEach((row, i) => {
    const ry = y + 158 + i * 36;
    if (row.isPlayer) {
      ctx.fillStyle = "rgba(255,210,60,0.18)";
      ctx.fillRect(x + 24, ry - 24, w - 48, 32);
    }
    ctx.font = "bold 21px Arial";
    ctx.fillStyle = row.isPlayer ? ACCENT : TEXT;
    ctx.fillText(String(row.position), x + 42, ry);
    ctx.fillText(row.name, x + 100, ry);
    ctx.font = "20px Arial";
    ctx.fillText(row.finished ? formatTime(row.totalTime) : "DNF", x + 330, ry);
    ctx.fillText(formatGap(row.gap), x + 450, ry);
    ctx.fillText(formatTime(row.bestLap), x + 530, ry);
  });
  ctx.textAlign = "center";
  ctx.font = "bold 21px Arial";
  ctx.fillStyle = TEXT;
  ctx.fillText("Enter: race again · N: next track · Esc: menu", view.width / 2, y + h - 30);
}

const trackOutlineCache = new Map();

function trackOutline(trackId) {
  if (!trackOutlineCache.has(trackId)) {
    trackOutlineCache.set(trackId, buildTrackSpline(getTrackDef(trackId)));
  }
  return trackOutlineCache.get(trackId);
}

export function drawTrackMiniMap(ctx, trackId, x, y, w, h, stroke) {
  const track = trackOutline(trackId);
  const { bounds } = track;
  const scale = Math.min(w / (bounds.maxX - bounds.minX), h / (bounds.maxY - bounds.minY));
  const ox = x + w / 2 - ((bounds.minX + bounds.maxX) / 2) * scale;
  const oy = y + h / 2 - ((bounds.minY + bounds.maxY) / 2) * scale;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 4;
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (let i = 0; i <= track.count; i += 3) {
    const s = track.samples[i % track.count];
    const px = ox + s.x * scale;
    const py = oy + s.y * scale;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();
}

export function drawMenuScreen(ctx, menu, view, drawCarPreview) {
  const regions = [];
  const grad = ctx.createLinearGradient(0, 0, 0, view.height);
  grad.addColorStop(0, "#12233d");
  grad.addColorStop(1, "#0a1424");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, view.width, view.height);
  ctx.globalAlpha = 0.16;
  drawTrackMiniMap(ctx, menu.trackId, view.width / 2 - 420, 40, 840, 640, "#7fb2e8");
  ctx.globalAlpha = 1;

  ctx.textAlign = "center";
  ctx.fillStyle = ACCENT;
  ctx.font = "bold 58px Arial";
  ctx.fillText("APEX HARBOR GP", view.width / 2, 74);
  ctx.font = "21px Arial";
  ctx.fillStyle = "#c8d6ea";
  ctx.fillText("Grand prix racing · 8 cars · checkpoints, slipstream and drift", view.width / 2, 106);

  // Car select (left)
  ctx.textAlign = "left";
  ctx.font = "bold 20px Arial";
  ctx.fillStyle = TEXT;
  ctx.fillText("CHOOSE YOUR CAR", 44, 152);
  CAR_DEFS.forEach((def, i) => {
    const x = 44;
    const y = 166 + i * 104;
    const w = 560;
    const h = 92;
    const selected = i === menu.carIndex;
    ctx.fillStyle = selected ? "rgba(255,210,60,0.16)" : "rgba(255,255,255,0.06)";
    ctx.strokeStyle = selected ? ACCENT : PANEL_LINE;
    ctx.lineWidth = selected ? 3 : 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.stroke();
    drawCarPreview(ctx, def, x + 74, y + 48, 11);
    ctx.fillStyle = TEXT;
    ctx.font = "bold 22px Arial";
    ctx.fillText(def.name, x + 150, y + 32);
    ctx.font = "15px Arial";
    ctx.fillStyle = "#9fb4cc";
    ctx.fillText(def.blurb, x + 150, y + 54);
    drawStatBars(ctx, def, x + 150, y + 64);
    regions.push({ id: "car-" + i, x, y, w, h });
  });

  // Track select (right)
  ctx.font = "bold 20px Arial";
  ctx.fillStyle = TEXT;
  ctx.fillText("CHOOSE YOUR TRACK", 660, 152);
  ["harbor", "canyon", "neon"].forEach((trackId, i) => {
    const def = getTrackDef(trackId);
    const x = 660;
    const y = 166 + i * 104;
    const w = 576;
    const h = 92;
    const selected = trackId === menu.trackId;
    ctx.fillStyle = selected ? "rgba(255,210,60,0.16)" : "rgba(255,255,255,0.06)";
    ctx.strokeStyle = selected ? ACCENT : PANEL_LINE;
    ctx.lineWidth = selected ? 3 : 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.stroke();
    drawTrackMiniMap(ctx, trackId, x + 14, y + 10, 150, 72, selected ? ACCENT : "#dfe9f5");
    ctx.fillStyle = TEXT;
    ctx.font = "bold 22px Arial";
    ctx.fillText(def.name, x + 184, y + 38);
    ctx.font = "15px Arial";
    ctx.fillStyle = "#9fb4cc";
    ctx.fillText(def.tagline, x + 184, y + 62);
    regions.push({ id: "track-" + trackId, x, y, w, h });
  });

  // Laps toggle + start button
  const lapsY = 166 + 3 * 104 + 6;
  ctx.font = "bold 19px Arial";
  ctx.fillStyle = TEXT;
  ctx.fillText("RACE LENGTH:", 660, lapsY + 30);
  for (const [laps, label] of [[3, "3 LAPS"], [5, "5 LAPS"]]) {
    const x = laps === 3 ? 826 : 962;
    const selected = menu.laps === laps;
    ctx.fillStyle = selected ? ACCENT : "rgba(255,255,255,0.08)";
    ctx.beginPath();
    ctx.roundRect(x, lapsY + 4, 124, 42, 8);
    ctx.fill();
    ctx.fillStyle = selected ? "#14202f" : TEXT;
    ctx.font = "bold 18px Arial";
    ctx.textAlign = "center";
    ctx.fillText(label, x + 62, lapsY + 32);
    ctx.textAlign = "left";
    regions.push({ id: "laps-" + laps, x, y: lapsY + 4, w: 124, h: 42 });
  }

  const startX = 44;
  const startY = 166 + 4 * 104 + 4;
  ctx.fillStyle = "#e33f36";
  ctx.beginPath();
  ctx.roundRect(startX, startY, 360, 64, 12);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 30px Arial";
  ctx.textAlign = "center";
  ctx.fillText("START RACE", startX + 180, startY + 43);
  regions.push({ id: "start", x: startX, y: startY, w: 360, h: 64 });

  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.beginPath();
  ctx.roundRect(startX + 380, startY, 180, 64, 12);
  ctx.fill();
  ctx.fillStyle = TEXT;
  ctx.font = "bold 20px Arial";
  ctx.fillText("HOW TO PLAY", startX + 470, startY + 40);
  regions.push({ id: "help", x: startX + 380, y: startY, w: 180, h: 64 });

  ctx.font = "16px Arial";
  ctx.fillStyle = "#9fb4cc";
  ctx.fillText("WASD / arrows drive · Space handbrake drift · P pause · R reset", view.width / 2, view.height - 18);
  return regions;
}

function drawStatBars(ctx, def, x, y) {
  const stats = [
    ["SPD", "topSpeed"], ["ACC", "accel"], ["GRP", "grip"], ["DRF", "drift"],
  ];
  stats.forEach(([label, key], i) => {
    const bx = x + i * 102;
    ctx.font = "bold 11px Arial";
    ctx.fillStyle = "#9fb4cc";
    ctx.fillText(label, bx, y + 4);
    ctx.fillStyle = "rgba(255,255,255,0.15)";
    ctx.fillRect(bx + 32, y - 6, 58, 8);
    ctx.fillStyle = ACCENT;
    ctx.fillRect(bx + 32, y - 6, 58 * statBarFraction(def, key), 8);
  });
}

export function drawHelpScreen(ctx, view) {
  ctx.fillStyle = "rgba(6,10,18,0.78)";
  ctx.fillRect(0, 0, view.width, view.height);
  const w = 720;
  const h = 460;
  const x = view.width / 2 - w / 2;
  const y = view.height / 2 - h / 2;
  panel(ctx, x, y, w, h);
  ctx.textAlign = "center";
  ctx.fillStyle = ACCENT;
  ctx.font = "bold 34px Arial";
  ctx.fillText("HOW TO PLAY", view.width / 2, y + 56);
  ctx.textAlign = "left";
  ctx.font = "20px Arial";
  ctx.fillStyle = TEXT;
  const lines = [
    "Drive: WASD or arrow keys · Handbrake / drift: Space",
    "Brake early for corners — the boards mark 100 m and 50 m.",
    "Pass every checkpoint, then cross the checkered line to",
    "complete a lap. Cutting corners gains nothing off-road.",
    "Sit close behind a rival to build slipstream boost.",
    "Grass and gravel slow you down; walls scrape speed away.",
    "P / Esc pause · R reset to track · M mute · touch buttons",
    "appear on touch screens. Mouse works in every menu.",
    "",
    "Finish first over 3 or 5 laps against 7 AI drivers.",
  ];
  lines.forEach((line, i) => ctx.fillText(line, x + 48, y + 112 + i * 32));
  ctx.textAlign = "center";
  ctx.font = "bold 20px Arial";
  ctx.fillStyle = ACCENT;
  ctx.fillText("Click anywhere to go back", view.width / 2, y + h - 30);
}
