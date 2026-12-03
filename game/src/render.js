// World rendering: the static track (ground, road, kerbs, scenery) is
// pre-rendered once per track onto an offscreen canvas; each frame draws
// that image through the camera, then tire marks, cars, particles, the
// start gantry and night headlights on top.

import { ROAD_HALF_WIDTH, RUNOFF_WIDTH, gridSlotPosition, seededRandom } from "./tracks.js";

const PRERENDER_SCALE = 2;
// Visual car size only: physics uses its own CAR_RADIUS in physics.js,
// so a slightly larger sprite never changes collisions or handling.
export const CAR_LENGTH = 6.1;
export const CAR_WIDTH = 2.9;

export function createCamera() {
  return { x: 0, y: 0, scale: 5.9 };
}

export function updateCamera(camera, car, dt) {
  const speed = Math.hypot(car.vx, car.vy);
  const targetScale = 6.3 - Math.min(1, speed / 65) * 1.5;
  camera.scale += (targetScale - camera.scale) * Math.min(1, dt * 2.5);
  const lookX = car.x + car.vx * 0.55;
  const lookY = car.y + car.vy * 0.55;
  const blend = Math.min(1, dt * 5);
  camera.x += (lookX - camera.x) * blend;
  camera.y += (lookY - camera.y) * blend;
}

export function snapCamera(camera, car) {
  camera.x = car.x;
  camera.y = car.y;
  camera.scale = 5.9;
}

export function buildTrackCanvas(track) {
  const { bounds } = track;
  const width = Math.ceil((bounds.maxX - bounds.minX) * PRERENDER_SCALE);
  const height = Math.ceil((bounds.maxY - bounds.minY) * PRERENDER_SCALE);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(PRERENDER_SCALE, 0, 0, PRERENDER_SCALE, -bounds.minX * PRERENDER_SCALE, -bounds.minY * PRERENDER_SCALE);
  drawGround(ctx, track);
  drawRunoffAndRoad(ctx, track);
  drawKerbs(ctx, track);
  drawRoadMarkings(ctx, track);
  drawStartAreaDetail(ctx, track);
  drawStartLine(ctx, track);
  drawBrakingBoards(ctx, track);
  drawScenery(ctx, track);
  drawBillboards(ctx, track);
  drawCornerFurniture(ctx, track);
  drawGrandstand(ctx, track);
  return { canvas, bounds, scale: PRERENDER_SCALE };
}

export function createTireMarkCanvas(track) {
  const { bounds } = track;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil((bounds.maxX - bounds.minX) * PRERENDER_SCALE);
  canvas.height = Math.ceil((bounds.maxY - bounds.minY) * PRERENDER_SCALE);
  return { canvas, ctx: canvas.getContext("2d"), bounds, scale: PRERENDER_SCALE };
}

export function stampTireMarks(marks, car) {
  if (!car.drifting && car.surface === "road" && Math.abs(car.slipAngle) < 0.18) return;
  const ctx = marks.ctx;
  ctx.setTransform(marks.scale, 0, 0, marks.scale, -marks.bounds.minX * marks.scale, -marks.bounds.minY * marks.scale);
  const cos = Math.cos(car.heading);
  const sin = Math.sin(car.heading);
  ctx.strokeStyle = car.surface === "road" ? "rgba(18,18,20,0.5)" : "rgba(60,45,25,0.35)";
  ctx.lineWidth = 0.48;
  ctx.lineCap = "round";
  for (const side of [-1.12, 1.12]) {
    const wx = car.x - cos * 2.0 - sin * side;
    const wy = car.y - sin * 2.0 + cos * side;
    ctx.beginPath();
    ctx.moveTo(wx - car.vx * 0.03, wy - car.vy * 0.03);
    ctx.lineTo(wx, wy);
    ctx.stroke();
  }
}

function drawGround(ctx, track) {
  const theme = track.def.theme;
  const { bounds } = track;
  ctx.fillStyle = theme.ground;
  ctx.fillRect(bounds.minX, bounds.minY, bounds.maxX - bounds.minX, bounds.maxY - bounds.minY);
  const rand = seededRandom(track.def.scenerySeed);
  ctx.fillStyle = theme.groundAlt;
  ctx.globalAlpha = 0.45;
  for (let i = 0; i < 110; i++) {
    const x = bounds.minX + rand() * (bounds.maxX - bounds.minX);
    const y = bounds.minY + rand() * (bounds.maxY - bounds.minY);
    const r = 7 + rand() * 20;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.6, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (track.def.id === "harbor") {
    ctx.fillStyle = theme.water;
    ctx.beginPath();
    ctx.moveTo(bounds.minX, bounds.maxY);
    ctx.lineTo(bounds.minX, bounds.maxY - 52);
    ctx.quadraticCurveTo(bounds.minX + 260, bounds.maxY - 26, bounds.minX + 520, bounds.maxY - 58);
    ctx.lineTo(bounds.minX + 520, bounds.maxY);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    for (const [bx, by, ang] of [[120, -30, 0.4], [300, -40, -0.3], [430, -26, 0.9]]) {
      ctx.save();
      ctx.translate(bounds.minX + bx, bounds.maxY + by);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(-7, 0);
      ctx.lineTo(7, 0);
      ctx.lineTo(4, 2.4);
      ctx.lineTo(-4, 2.4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
}

function traceRoadPath(ctx, track, offset) {
  const { samples, count } = track;
  ctx.beginPath();
  for (let i = 0; i <= count; i++) {
    const s = samples[i % count];
    const x = s.x + s.nx * offset;
    const y = s.y + s.ny * offset;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawRunoffAndRoad(ctx, track) {
  const theme = track.def.theme;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  // Dark outer rim first so the circuit edge reads against any ground.
  ctx.strokeStyle = "rgba(10,12,16,0.35)";
  ctx.lineWidth = (ROAD_HALF_WIDTH + RUNOFF_WIDTH) * 2 + 1.6;
  traceRoadPath(ctx, track, 0);
  ctx.stroke();
  ctx.strokeStyle = theme.runoff;
  ctx.lineWidth = (ROAD_HALF_WIDTH + RUNOFF_WIDTH) * 2;
  traceRoadPath(ctx, track, 0);
  ctx.stroke();
  // Lighter inner runoff band for a two-tone gravel trap.
  ctx.strokeStyle = "rgba(255,255,255,0.10)";
  ctx.lineWidth = (ROAD_HALF_WIDTH + RUNOFF_WIDTH * 0.45) * 2;
  traceRoadPath(ctx, track, 0);
  ctx.stroke();
  ctx.strokeStyle = theme.road;
  ctx.lineWidth = ROAD_HALF_WIDTH * 2;
  traceRoadPath(ctx, track, 0);
  ctx.stroke();
  // Subtle asphalt shading along the racing surface.
  ctx.strokeStyle = "rgba(255,255,255,0.05)";
  ctx.lineWidth = ROAD_HALF_WIDTH * 1.1;
  traceRoadPath(ctx, track, 0);
  ctx.stroke();
}

function drawKerbs(ctx, track) {
  const theme = track.def.theme;
  const { samples, count } = track;
  for (const side of [-1, 1]) {
    for (let i = 0; i < count; i += 2) {
      const s = samples[i];
      if (Math.abs(s.curvature) < 0.003) continue;
      const next = samples[(i + 2) % count];
      ctx.strokeStyle = Math.floor(i / 6) % 2 === 0 ? theme.kerbA : theme.kerbB;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(s.x + s.nx * side * (ROAD_HALF_WIDTH + 0.7), s.y + s.ny * side * (ROAD_HALF_WIDTH + 0.7));
      ctx.lineTo(next.x + next.nx * side * (ROAD_HALF_WIDTH + 0.7), next.y + next.ny * side * (ROAD_HALF_WIDTH + 0.7));
      ctx.stroke();
    }
  }
}

function drawRoadMarkings(ctx, track) {
  const theme = track.def.theme;
  // Dark underlay then bright edge lines, so the road edge stays crisp
  // on both light gravel and dark night asphalt.
  for (const [style, width] of [["rgba(8,10,14,0.55)", 1.05], [theme.roadEdge, 0.6]]) {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    for (const side of [-1, 1]) {
      traceRoadPath(ctx, track, side * (ROAD_HALF_WIDTH - 0.55));
      ctx.stroke();
    }
  }
  ctx.strokeStyle = "rgba(255,255,255,0.65)";
  ctx.lineWidth = 0.45;
  ctx.setLineDash([5, 4]);
  traceRoadPath(ctx, track, 0);
  ctx.stroke();
  ctx.setLineDash([]);
}

export function drawStartLine(ctx, track) {
  const s = track.samples[0];
  const cols = 8;
  const rows = 6;
  const cellW = (ROAD_HALF_WIDTH * 2) / cols;
  const cellL = 2.3;
  const bandL = cellL * rows;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(Math.atan2(s.ty, s.tx));
  // Bright frame so the checkered band pops at screenshot size.
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(-bandL / 2 - 0.7, -ROAD_HALF_WIDTH - 0.7, bandL + 1.4, ROAD_HALF_WIDTH * 2 + 1.4);
  ctx.fillStyle = "#0b0d11";
  ctx.fillRect(-bandL / 2 - 0.35, -ROAD_HALF_WIDTH - 0.35, bandL + 0.7, ROAD_HALF_WIDTH * 2 + 0.7);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? "#ffffff" : "#101216";
      ctx.fillRect(-bandL / 2 + r * cellL, -ROAD_HALF_WIDTH + c * cellW, cellL, cellW);
    }
  }
  // Yellow edge stripes framing the band.
  ctx.fillStyle = "#ffd23c";
  ctx.fillRect(-bandL / 2 - 0.7, -ROAD_HALF_WIDTH - 0.7, 0.7, ROAD_HALF_WIDTH * 2 + 1.4);
  ctx.fillRect(bandL / 2, -ROAD_HALF_WIDTH - 0.7, 0.7, ROAD_HALF_WIDTH * 2 + 1.4);
  ctx.restore();
}

function drawStartAreaDetail(ctx, track) {
  const { samples, count } = track;
  // Painted grid boxes behind the line, one per start slot.
  ctx.strokeStyle = "rgba(248,250,252,0.85)";
  ctx.lineWidth = 0.4;
  for (let slot = 0; slot < 8; slot++) {
    const slotPos = gridSlotPosition(track, slot);
    const s = samples[slotPos.sampleIndex];
    ctx.save();
    ctx.translate(slotPos.x, slotPos.y);
    ctx.rotate(Math.atan2(s.ty, s.tx));
    ctx.strokeRect(-3.6, -2.1, 7.2, 4.2);
    ctx.restore();
  }
  // Tire stacks guarding both ends of the start straight.
  for (const idx of [3, count - 6]) {
    const s = samples[idx];
    for (const side of [-1, 1]) {
      const x = s.x + s.nx * side * (ROAD_HALF_WIDTH + 2.4);
      const y = s.y + s.ny * side * (ROAD_HALF_WIDTH + 2.4);
      for (let k = 0; k < 3; k++) {
        ctx.fillStyle = k === 2 ? "#f4f6f8" : "#1c2027";
        ctx.beginPath();
        ctx.arc(x, y - k * 0.55, 1.35 - k * 0.18, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // Checkered flag poles flanking the finish line.
  const s0 = samples[0];
  for (const side of [-1, 1]) {
    const x = s0.x + s0.nx * side * (ROAD_HALF_WIDTH + 2.6);
    const y = s0.y + s0.ny * side * (ROAD_HALF_WIDTH + 2.6);
    ctx.strokeStyle = "#e8edf4";
    ctx.lineWidth = 0.35;
    ctx.beginPath();
    ctx.moveTo(x, y + 3.4);
    ctx.lineTo(x, y - 3.4);
    ctx.stroke();
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? "#ffffff" : "#101216";
        ctx.fillRect(x + 0.2 + c * 0.85, y - 3.4 + r * 0.85, 0.85, 0.85);
      }
    }
  }
}

// The strongest curvature peak of each corner, separated so furniture
// placed per corner never stacks on top of itself.
function findCornerPeaks(track) {
  const { samples, count } = track;
  const peaks = [];
  for (let i = 0; i < count; i++) {
    const prev = Math.abs(samples[(i - 6 + count) % count].curvature);
    const here = Math.abs(samples[i].curvature);
    const next = Math.abs(samples[(i + 6) % count].curvature);
    if (here > 0.018 && here >= prev && here >= next) peaks.push(i);
  }
  peaks.sort((a, b) => Math.abs(samples[b].curvature) - Math.abs(samples[a].curvature));
  const corners = [];
  for (const peak of peaks) {
    const separated = corners.every((c) => {
      const d = Math.abs(c - peak);
      return Math.min(d, count - d) >= 45;
    });
    if (separated) corners.push(peak);
  }
  return corners;
}

function drawBrakingBoards(ctx, track) {
  const { samples, count } = track;
  const corners = findCornerPeaks(track);
  ctx.font = "bold 4.6px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const corner of corners) {
    const sign = Math.sign(samples[corner].curvature) || 1;
    for (const [back, label] of [[46, "100"], [23, "50"]]) {
      const idx = ((corner - back) % count + count) % count;
      const s = samples[idx];
      const x = s.x + s.nx * -sign * (ROAD_HALF_WIDTH + 4.2);
      const y = s.y + s.ny * -sign * (ROAD_HALF_WIDTH + 4.2);
      ctx.fillStyle = "#f4f6f8";
      ctx.fillRect(x - 3.8, y - 2.5, 7.6, 5);
      ctx.strokeStyle = "#20242c";
      ctx.lineWidth = 0.35;
      ctx.strokeRect(x - 3.8, y - 2.5, 7.6, 5);
      ctx.fillStyle = "#20242c";
      ctx.fillText(label, x, y + 0.15);
    }
  }
}

const BILLBOARD_SPONSORS = [
  { text: "VELORA TYRES", bg: "#16263f", fg: "#ffd23c" },
  { text: "HARBOR FUEL", bg: "#e33f36", fg: "#ffffff" },
  { text: "NITRO COLA", bg: "#0e7a5f", fg: "#ffffff" },
  { text: "APEX BANK", bg: "#f4f6f8", fg: "#16263f" },
  { text: "TURBO TEA", bg: "#7a4fd0", fg: "#ffe9f4" },
  { text: "ORBIT OIL", bg: "#20242c", fg: "#37e0ff" },
];

// Trackside advertising boards facing the road, placed along straights
// and corner exits so the circuit reads as a dressed race venue.
function drawBillboards(ctx, track) {
  const { samples, count } = track;
  const spots = [];
  // Two boards on the start straight: one opposite the grandstand,
  // one beyond it, both clear of the HUD panels.
  spots.push({ index: 36, side: -1 });
  spots.push({ index: 64, side: 1 });
  for (let i = 130; i < count; i += 58) {
    spots.push({ index: i, side: Math.floor(i / 58) % 2 === 0 ? 1 : -1 });
  }
  spots.forEach((spot, n) => {
    const s = samples[spot.index % count];
    const sponsor = BILLBOARD_SPONSORS[n % BILLBOARD_SPONSORS.length];
    const x = s.x + s.nx * spot.side * (ROAD_HALF_WIDTH + RUNOFF_WIDTH + 6.5);
    const y = s.y + s.ny * spot.side * (ROAD_HALF_WIDTH + RUNOFF_WIDTH + 6.5);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(s.ty, s.tx));
    // Support posts and panel shadow.
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.fillRect(-8.4, -2.2, 17.6, 5.6);
    ctx.fillStyle = "#3c4656";
    ctx.fillRect(-6.4, -3.4, 0.9, 2.2);
    ctx.fillRect(5.5, -3.4, 0.9, 2.2);
    ctx.fillStyle = sponsor.bg;
    ctx.strokeStyle = "rgba(8,12,20,0.65)";
    ctx.lineWidth = 0.35;
    ctx.fillRect(-9, -3.1, 18, 5.4);
    ctx.strokeRect(-9, -3.1, 18, 5.4);
    ctx.fillStyle = sponsor.fg;
    ctx.font = "bold 3.1px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(sponsor.text, 0, -0.35);
    ctx.restore();
  });
}

// Marshal posts and red/white tire stacks guarding each corner apex.
function drawCornerFurniture(ctx, track) {
  const { samples } = track;
  for (const corner of findCornerPeaks(track)) {
    const sign = Math.sign(samples[corner].curvature) || 1;
    const s = samples[corner];
    // Tire stacks on the outside of the apex.
    for (const along of [-4, 0, 4]) {
      const idx = ((corner + along) % track.count + track.count) % track.count;
      const cs = samples[idx];
      const x = cs.x + cs.nx * -sign * (ROAD_HALF_WIDTH + RUNOFF_WIDTH + 2.2);
      const y = cs.y + cs.ny * -sign * (ROAD_HALF_WIDTH + RUNOFF_WIDTH + 2.2);
      for (let k = 0; k < 3; k++) {
        ctx.fillStyle = k % 2 === 0 ? "#e33f36" : "#f4f6f8";
        ctx.strokeStyle = "rgba(10,14,22,0.5)";
        ctx.lineWidth = 0.22;
        ctx.beginPath();
        ctx.arc(x, y - k * 0.5, 1.3 - k * 0.16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    // Marshal post just past the apex: hut, orange roof, flag pole.
    const postIdx = (corner + 9) % track.count;
    const ps = samples[postIdx];
    const px = ps.x + ps.nx * -sign * (ROAD_HALF_WIDTH + RUNOFF_WIDTH + 4.6);
    const py = ps.y + ps.ny * -sign * (ROAD_HALF_WIDTH + RUNOFF_WIDTH + 4.6);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.atan2(ps.ty, ps.tx));
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    ctx.fillRect(-2.4, -1.6, 5.4, 4.4);
    ctx.fillStyle = "#f4f6f8";
    ctx.fillRect(-2.6, -2, 5.2, 4);
    ctx.fillStyle = "#e8762b";
    ctx.fillRect(-3, -2.5, 6, 1.5);
    ctx.strokeStyle = "#e8edf4";
    ctx.lineWidth = 0.3;
    ctx.beginPath();
    ctx.moveTo(3.4, 2);
    ctx.lineTo(3.4, -3.4);
    ctx.stroke();
    ctx.fillStyle = "#ffd23c";
    ctx.fillRect(3.4, -3.4, 2.2, 1.4);
    ctx.restore();
    void s;
  }
}

function distanceToRoad(track, x, y) {
  let best = Infinity;
  for (let i = 0; i < track.count; i += 6) {
    const s = track.samples[i];
    const d = Math.hypot(x - s.x, y - s.y);
    if (d < best) best = d;
  }
  return best;
}

function drawScenery(ctx, track) {
  const rand = seededRandom(track.def.scenerySeed * 7 + 13);
  const { bounds } = track;
  const id = track.def.id;
  let placed = 0;
  let guard = 0;
  while (placed < 195 && guard < 1400) {
    guard++;
    const x = bounds.minX + rand() * (bounds.maxX - bounds.minX);
    const y = bounds.minY + rand() * (bounds.maxY - bounds.minY);
    if (distanceToRoad(track, x, y) < ROAD_HALF_WIDTH + RUNOFF_WIDTH + 6) continue;
    if (id === "harbor" && y > bounds.maxY - 68) continue;
    placed++;
    if (id === "harbor") drawTree(ctx, x, y, 2.6 + rand() * 2.4, rand);
    else if (id === "canyon") {
      if (rand() < 0.45) drawCactus(ctx, x, y, 1.6 + rand());
      else drawRock(ctx, x, y, 2 + rand() * 3.4, rand);
    } else {
      if (rand() < 0.55) drawBuilding(ctx, x, y, 7 + rand() * 9, rand);
      else drawLampGlow(ctx, x, y);
    }
  }
  if (id === "neon") {
    // Street lamps hugging the circuit.
    for (let i = 0; i < track.count; i += 26) {
      const s = track.samples[i];
      const side = i % 52 === 0 ? 1 : -1;
      drawLampGlow(ctx, s.x + s.nx * side * (ROAD_HALF_WIDTH + 2.6), s.y + s.ny * side * (ROAD_HALF_WIDTH + 2.6));
    }
  }
}

function drawTree(ctx, x, y, r, rand) {
  ctx.fillStyle = "rgba(0,0,0,0.13)";
  ctx.beginPath();
  ctx.ellipse(x + 0.7, y + 0.9, r * 0.9, r * 0.7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = rand() < 0.5 ? "#2c5f38" : "#37784a";
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.beginPath();
  ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.45, 0, Math.PI * 2);
  ctx.fill();
}

function drawRock(ctx, x, y, r, rand) {
  ctx.fillStyle = "rgba(0,0,0,0.2)";
  ctx.beginPath();
  ctx.ellipse(x + 1, y + 1.4, r, r * 0.7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#8a5a3c";
  ctx.beginPath();
  const points = 6;
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2;
    const rr = r * (0.7 + rand() * 0.5);
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr * 0.75;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

function drawCactus(ctx, x, y, s) {
  ctx.fillStyle = "#3e7a3a";
  ctx.fillRect(x - 0.5 * s, y - 2.2 * s, s, 4.4 * s);
  ctx.fillRect(x - 1.7 * s, y - 1.2 * s, 0.7 * s, 1.8 * s);
  ctx.fillRect(x + s, y - 1.8 * s, 0.7 * s, 2.2 * s);
}

function drawBuilding(ctx, x, y, size, rand) {
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.fillRect(x - size / 2 + 1.5, y - size / 2 + 2, size, size);
  ctx.fillStyle = rand() < 0.5 ? "#1d2742" : "#232f52";
  ctx.fillRect(x - size / 2, y - size / 2, size, size);
  ctx.fillStyle = rand() < 0.5 ? "#ffd76a" : "#9fd8ff";
  const cells = 4;
  for (let i = 0; i < cells; i++) {
    for (let j = 0; j < cells; j++) {
      if (rand() < 0.45) {
        ctx.fillRect(x - size / 2 + 1 + i * (size / cells), y - size / 2 + 1 + j * (size / cells), size / cells - 2, size / cells - 2);
      }
    }
  }
}

function drawLampGlow(ctx, x, y) {
  const grad = ctx.createRadialGradient(x, y, 0.5, x, y, 7);
  grad.addColorStop(0, "rgba(255,230,160,0.5)");
  grad.addColorStop(1, "rgba(255,230,160,0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffe9a8";
  ctx.beginPath();
  ctx.arc(x, y, 0.7, 0, Math.PI * 2);
  ctx.fill();
}

function drawGrandstand(ctx, track) {
  const s = track.samples[6];
  const x = s.x + s.nx * (ROAD_HALF_WIDTH + 14);
  const y = s.y + s.ny * (ROAD_HALF_WIDTH + 14);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(s.ty, s.tx));
  const night = track.def.theme.night;
  // Main block with tiered seating bands.
  ctx.fillStyle = night ? "#232f52" : "#d8dee6";
  ctx.fillRect(-28, -6.5, 56, 13);
  ctx.fillStyle = night ? "#2e3d68" : "#aeb9c6";
  ctx.fillRect(-28, -6.5, 56, 3.2);
  ctx.fillStyle = night ? "#1b2440" : "#c3ccd8";
  ctx.fillRect(-28, -0.5, 56, 2.4);
  // Roof canopy on slim supports, with a red fascia strip.
  ctx.fillStyle = night ? "#16203c" : "#8fa0b5";
  ctx.fillRect(-29.5, -9.6, 59, 2.6);
  ctx.fillStyle = "#e33f36";
  ctx.fillRect(-29.5, -7.4, 59, 0.9);
  ctx.strokeStyle = "rgba(10,14,22,0.45)";
  ctx.lineWidth = 0.35;
  for (const px of [-26, -13, 0, 13, 26]) {
    ctx.beginPath();
    ctx.moveTo(px, -7);
    ctx.lineTo(px, -3.4);
    ctx.stroke();
  }
  // Flags flying from the roofline.
  const flagColors = ["#e33f36", "#ffd23c", "#2b6fd6", "#2fae5f", "#f4f6f8"];
  flagColors.forEach((color, i) => {
    const fx = -22 + i * 11;
    ctx.strokeStyle = "#e8edf4";
    ctx.lineWidth = 0.3;
    ctx.beginPath();
    ctx.moveTo(fx, -9.6);
    ctx.lineTo(fx, -13.4);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(fx, -13.4);
    ctx.lineTo(fx + 3.4, -12.6);
    ctx.lineTo(fx, -11.8);
    ctx.closePath();
    ctx.fill();
  });
  // Crowd: shirt dots with head dots, packed into the tiers.
  const rand = seededRandom(77);
  const colors = ["#e33f36", "#f2b21b", "#2b6fd6", "#f4f6f8", "#2fae5f", "#d63a7a"];
  for (let i = 0; i < 230; i++) {
    const cx = -27 + rand() * 54;
    const cy = -2.8 + rand() * 8.6;
    ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
    ctx.fillRect(cx, cy, 1.15, 1.15);
    ctx.fillStyle = "#f2c9a0";
    ctx.beginPath();
    ctx.arc(cx + 0.57, cy - 0.35, 0.34, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(10,14,22,0.4)";
  ctx.lineWidth = 0.4;
  ctx.strokeRect(-28, -6.5, 56, 13);
  ctx.fillStyle = "#e33f36";
  ctx.fillRect(-28, 5.2, 56, 1.3);
  ctx.restore();
}

export function drawWorld(ctx, race, camera, trackImage, marks, view) {
  const { canvas, bounds, scale } = trackImage;
  ctx.fillStyle = race.track.def.theme.ground;
  ctx.fillRect(0, 0, view.width, view.height);
  ctx.save();
  ctx.translate(view.width / 2, view.height / 2);
  ctx.scale(camera.scale, camera.scale);
  ctx.translate(-camera.x, -camera.y);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(canvas, bounds.minX, bounds.minY, canvas.width / scale, canvas.height / scale);
  if (marks) {
    ctx.drawImage(marks.canvas, marks.bounds.minX, marks.bounds.minY, marks.canvas.width / marks.scale, marks.canvas.height / marks.scale);
  }
  const sorted = [...race.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
  for (const car of sorted) drawCar(ctx, car);
  drawGantry(ctx, race.track, race);
  ctx.restore();
  if (race.track.def.theme.night) drawNightLighting(ctx, race, camera, view);
}

export function drawCar(ctx, car) {
  const def = car.def;
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.heading);
  // Soft two-layer shadow so the car sits on the road, not in it.
  ctx.fillStyle = "rgba(0,0,0,0.16)";
  ctx.beginPath();
  ctx.ellipse(0.55, 0.75, CAR_LENGTH * 0.58, CAR_WIDTH * 0.66, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(0.3, 0.45, CAR_LENGTH * 0.52, CAR_WIDTH * 0.56, 0, 0, Math.PI * 2);
  ctx.fill();
  if (car.inSlipstream) drawBoostFlame(ctx, car);
  drawWheels(ctx, car);
  drawCarBody(ctx, car);
  ctx.restore();
  if (car.isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.strokeStyle = "rgba(255,210,60,0.95)";
    ctx.lineWidth = 0.42;
    ctx.beginPath();
    ctx.arc(0, 0, 4.9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#ffd23c";
    ctx.beginPath();
    ctx.moveTo(0, -6.7);
    ctx.lineTo(1.3, -5.0);
    ctx.lineTo(-1.3, -5.0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawWheels(ctx, car) {
  ctx.fillStyle = "#14161a";
  const wheelW = 0.62;
  const wheelL = 1.2;
  const positions = [
    [2.05, -1.22, true], [2.05, 1.22, true],
    [-2.05, -1.22, false], [-2.05, 1.22, false],
  ];
  for (const [wx, wy, front] of positions) {
    ctx.save();
    ctx.translate(wx, wy);
    if (front) ctx.rotate(car.steerVisual * 0.42);
    ctx.fillRect(-wheelL / 2, -wheelW / 2, wheelL, wheelW);
    ctx.restore();
  }
}

// Slipstream boost flame licking from the exhausts while the tow lasts.
function drawBoostFlame(ctx, car) {
  const L = CAR_LENGTH / 2;
  const speed = Math.hypot(car.vx, car.vy);
  const flicker = 0.8 + ((Math.sin(car.x * 12.7 + car.y * 7.3) + 1) / 2) * 0.55;
  const flameLen = (2.4 + Math.min(3.2, speed * 0.045)) * flicker;
  for (const side of [-0.62, 0.62]) {
    const grad = ctx.createLinearGradient(-L, side, -L - flameLen, side);
    grad.addColorStop(0, "rgba(220,250,255,1)");
    grad.addColorStop(0.4, "rgba(55,224,255,0.9)");
    grad.addColorStop(1, "rgba(55,120,255,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-L + 0.1, side - 0.44);
    ctx.lineTo(-L - flameLen, side);
    ctx.lineTo(-L + 0.1, side + 0.44);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = "rgba(120,230,255,0.4)";
  ctx.beginPath();
  ctx.ellipse(-L - flameLen * 0.4, 0, flameLen * 0.6, 1.45, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawCarBody(ctx, car) {
  const def = car.def;
  const L = CAR_LENGTH / 2;
  const W = CAR_WIDTH / 2;
  ctx.fillStyle = def.body;
  ctx.strokeStyle = "rgba(0,0,0,0.55)";
  ctx.lineWidth = 0.22;
  ctx.beginPath();
  if (def.silhouette === "prototype") {
    ctx.moveTo(L, 0);
    ctx.quadraticCurveTo(L * 0.75, -W * 0.55, L * 0.2, -W * 0.8);
    ctx.lineTo(-L * 0.55, -W);
    ctx.lineTo(-L, -W * 0.92);
    ctx.lineTo(-L, W * 0.92);
    ctx.lineTo(-L * 0.55, W);
    ctx.lineTo(L * 0.2, W * 0.8);
    ctx.quadraticCurveTo(L * 0.75, W * 0.55, L, 0);
  } else if (def.silhouette === "hatch") {
    ctx.moveTo(L * 0.92, -W * 0.7);
    ctx.quadraticCurveTo(L, 0, L * 0.92, W * 0.7);
    ctx.lineTo(L * 0.3, W);
    ctx.lineTo(-L * 0.85, W);
    ctx.quadraticCurveTo(-L, 0, -L * 0.85, -W);
    ctx.lineTo(L * 0.3, -W);
    ctx.closePath();
  } else if (def.silhouette === "coupe") {
    ctx.moveTo(L, -W * 0.45);
    ctx.quadraticCurveTo(L * 1.02, 0, L, W * 0.45);
    ctx.lineTo(L * 0.1, W * 0.92);
    ctx.lineTo(-L * 0.7, W);
    ctx.quadraticCurveTo(-L, W * 0.4, -L, 0);
    ctx.quadraticCurveTo(-L, -W * 0.4, -L * 0.7, -W);
    ctx.lineTo(L * 0.1, -W * 0.92);
    ctx.closePath();
  } else {
    // GT silhouette
    ctx.moveTo(L, -W * 0.55);
    ctx.quadraticCurveTo(L * 1.02, 0, L, W * 0.55);
    ctx.lineTo(L * 0.35, W * 0.95);
    ctx.lineTo(-L * 0.6, W);
    ctx.lineTo(-L, W * 0.8);
    ctx.lineTo(-L, -W * 0.8);
    ctx.lineTo(-L * 0.6, -W);
    ctx.lineTo(L * 0.35, -W * 0.95);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();
  // Cabin / canopy
  ctx.fillStyle = "#1b2432";
  ctx.beginPath();
  if (def.silhouette === "hatch") ctx.ellipse(-L * 0.18, 0, L * 0.42, W * 0.62, 0, 0, Math.PI * 2);
  else if (def.silhouette === "prototype") ctx.ellipse(-L * 0.05, 0, L * 0.3, W * 0.42, 0, 0, Math.PI * 2);
  else ctx.ellipse(-L * 0.12, 0, L * 0.38, W * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
  // Centre stripe and rear wing
  ctx.fillStyle = def.accent;
  ctx.fillRect(-L * 0.95, -0.22, L * 1.8, 0.44);
  if (def.silhouette === "prototype" || def.silhouette === "gt") {
    ctx.fillStyle = "#20242c";
    ctx.fillRect(-L - 0.25, -W * 1.05, 0.5, W * 2.1);
  }
  // Nose highlight
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.beginPath();
  ctx.ellipse(L * 0.62, -W * 0.3, L * 0.22, W * 0.22, 0.4, 0, Math.PI * 2);
  ctx.fill();
  // Headlights and tail lights so the car's facing reads at a glance.
  ctx.fillStyle = "#fff3b0";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(L * 0.88, side * W * 0.52, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Tail lights flare with a halo while the driver is on the brakes.
  const braking = car.input && car.input.brake > 0.05;
  for (const side of [-1, 1]) {
    if (braking) {
      const glow = ctx.createRadialGradient(-L * 0.95, side * W * 0.55, 0.1, -L * 0.95, side * W * 0.55, 1.5);
      glow.addColorStop(0, "rgba(255,70,55,0.75)");
      glow.addColorStop(1, "rgba(255,70,55,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(-L * 0.95, side * W * 0.55, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = braking ? "#ff5a4a" : "#e33f36";
    ctx.beginPath();
    ctx.arc(-L * 0.92, side * W * 0.55, braking ? 0.34 : 0.26, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawGantry(ctx, track, race) {
  const s = track.samples[0];
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(Math.atan2(s.ty, s.tx));
  const span = ROAD_HALF_WIDTH + 3.4;
  // Truss posts with diagonal braces and foot plates.
  ctx.fillStyle = "#232b38";
  ctx.fillRect(-1.3, -span - 1.6, 2.6, 3.2);
  ctx.fillRect(-1.3, span - 1.6, 2.6, 3.2);
  ctx.strokeStyle = "#3c4a5f";
  ctx.lineWidth = 0.4;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-1.1, side * (span + 1.2));
    ctx.lineTo(1.1, side * (span - 1.2));
    ctx.moveTo(1.1, side * (span + 1.2));
    ctx.lineTo(-1.1, side * (span - 1.2));
    ctx.stroke();
  }
  // Banner beam: dark outline, white face, checkered top band.
  ctx.fillStyle = "#0e1420";
  ctx.fillRect(-3.1, -span - 0.3, 6.2, span * 2 + 0.6);
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(-2.8, -span, 5.6, span * 2);
  const checkCell = (span * 2) / 14;
  for (let c = 0; c < 14; c++) {
    ctx.fillStyle = c % 2 === 0 ? "#101216" : "#ffffff";
    ctx.fillRect(-2.8, -span + c * checkCell, 1.0, checkCell);
  }
  ctx.fillStyle = "#16263f";
  ctx.font = "bold 2.35px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.save();
  ctx.translate(-0.1, 0);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText("APEX HARBOR GP", 0, 0);
  ctx.restore();
  ctx.fillStyle = "#e33f36";
  ctx.fillRect(-2.8, -span, 5.6, 0.8);
  ctx.fillRect(-2.8, span - 0.8, 5.6, 0.8);
  // Start lights row on the banner's leading edge: reds count up during
  // the countdown, flash green at GO, then sit dark while racing.
  ctx.fillStyle = "#141a24";
  ctx.fillRect(1.55, -4.4, 1.2, 8.8);
  for (let i = 0; i < 5; i++) {
    let lamp = "#3a4356";
    if (race && race.phase === "countdown" && i < race.lightsOn) lamp = "#e33f36";
    else if (race && race.goFlash > 0) lamp = "#3ddc78";
    ctx.fillStyle = lamp;
    ctx.beginPath();
    ctx.arc(2.15, -3.2 + i * 1.6, 0.52, 0, Math.PI * 2);
    ctx.fill();
    if (lamp !== "#3a4356") {
      ctx.fillStyle = lamp === "#3ddc78" ? "rgba(61,220,120,0.3)" : "rgba(227,63,54,0.3)";
      ctx.beginPath();
      ctx.arc(2.15, -3.2 + i * 1.6, 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawNightLighting(ctx, race, camera, view) {
  ctx.fillStyle = "rgba(5,8,20,0.34)";
  ctx.fillRect(0, 0, view.width, view.height);
  ctx.save();
  ctx.translate(view.width / 2, view.height / 2);
  ctx.scale(camera.scale, camera.scale);
  ctx.translate(-camera.x, -camera.y);
  ctx.globalCompositeOperation = "lighter";
  for (const car of race.cars) {
    const grad = ctx.createRadialGradient(car.x, car.y, 1, car.x, car.y, 17);
    grad.addColorStop(0, "rgba(255,240,190,0.30)");
    grad.addColorStop(1, "rgba(255,240,190,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(car.x, car.y);
    const spread = 0.42;
    ctx.arc(car.x, car.y, 17, car.heading - spread, car.heading + spread);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function createParticleSystem() {
  return { particles: [] };
}

export function spawnParticle(system, particle) {
  if (system.particles.length < 420) system.particles.push(particle);
}

export function emitCarParticles(system, car, dt) {
  const speed = Math.hypot(car.vx, car.vy);
  if (car.drifting) {
    // Twin plumes from both rear wheels, thick enough to read at a glance.
    const cos = Math.cos(car.heading);
    const sin = Math.sin(car.heading);
    for (const side of [-1.1, 1.1]) {
      spawnParticle(system, {
        x: car.x - cos * 1.9 - sin * side,
        y: car.y - sin * 1.9 + cos * side,
        vx: -car.vx * 0.1 + (Math.random() - 0.5) * 2.4,
        vy: -car.vy * 0.1 + (Math.random() - 0.5) * 2.4,
        life: 0.85, maxLife: 0.85, size: 1.25, grow: 3.8, color: "215,215,220", alpha: 0.46,
      });
    }
  }
  if (car.surface !== "road" && speed > 8) {
    spawnParticle(system, {
      x: car.x, y: car.y,
      vx: -car.vx * 0.2 + (Math.random() - 0.5) * 3,
      vy: -car.vy * 0.2 + (Math.random() - 0.5) * 3,
      life: 0.55, maxLife: 0.55, size: 0.9, grow: 2.6, color: "196,164,110", alpha: 0.45,
    });
  }
  if (speed > 40 && car.isPlayer) {
    for (let i = 0; i < 2; i++) {
      spawnParticle(system, {
        x: car.x + (Math.random() - 0.5) * 34,
        y: car.y + (Math.random() - 0.5) * 34,
        vx: -car.vx * 0.9, vy: -car.vy * 0.9,
        life: 0.24, maxLife: 0.24, size: 0.16, grow: 0, color: "255,255,255", alpha: 0.55, streak: true,
      });
    }
  }
  void dt;
}

export function emitScrapeSparks(system, x, y) {
  for (let i = 0; i < 7; i++) {
    spawnParticle(system, {
      x, y,
      vx: (Math.random() - 0.5) * 14,
      vy: (Math.random() - 0.5) * 14,
      life: 0.3, maxLife: 0.3, size: 0.22, grow: 0, color: "255,196,64", alpha: 0.95,
    });
  }
}

export function updateParticles(system, dt) {
  for (const p of system.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.size += p.grow * dt;
  }
  system.particles = system.particles.filter((p) => p.life > 0);
}

export function drawParticles(ctx, system, camera, view) {
  ctx.save();
  ctx.translate(view.width / 2, view.height / 2);
  ctx.scale(camera.scale, camera.scale);
  ctx.translate(-camera.x, -camera.y);
  for (const p of system.particles) {
    const fade = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = `rgba(${p.color},${(p.alpha * fade).toFixed(3)})`;
    if (p.streak) {
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 0.14;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}
