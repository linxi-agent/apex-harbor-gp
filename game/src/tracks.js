// Track definitions and spline geometry for Apex Harbor GP.
// A track is a closed Catmull-Rom spline through control points, sampled
// evenly by arc length. Every sample carries position, tangent, normal,
// curvature and a precomputed corner speed limit used by the AI drivers.

export const ROAD_HALF_WIDTH = 7.5;
export const RUNOFF_WIDTH = 4.5;

export const TRACK_DEFS = [
  {
    id: "harbor",
    name: "Harbor Loop",
    tagline: "Coastal sweepers and one tight hairpin",
    theme: {
      ground: "#3f7a4a",
      groundAlt: "#478554",
      runoff: "#c9b98a",
      road: "#3a3f47",
      roadEdge: "#f4f6f8",
      kerbA: "#d83a34",
      kerbB: "#f4f6f8",
      water: "#2e6ea8",
      night: false,
    },
    controlPoints: [
      [140, 420], [330, 418], [480, 398], [565, 325], [578, 228], [522, 140],
      [420, 95], [330, 122], [268, 78], [208, 122], [118, 95], [45, 150],
      [15, 252], [-6, 342], [-2, 395],
    ],
    scenerySeed: 1207,
  },
  {
    id: "canyon",
    name: "Canyon Run",
    tagline: "Sunset S-curves between the mesas",
    theme: {
      ground: "#b07a45",
      groundAlt: "#bc864e",
      runoff: "#d8b07a",
      road: "#4a4038",
      roadEdge: "#f7e8c8",
      kerbA: "#e8e3d8",
      kerbB: "#c2543a",
      water: "#8a5a34",
      night: false,
    },
    controlPoints: [
      [0, 440], [270, 440], [450, 405], [540, 320], [530, 215], [445, 135],
      [340, 108], [250, 150], [165, 102], [80, 140], [20, 228], [5, 338],
    ],
    scenerySeed: 3311,
  },
  {
    id: "neon",
    name: "Neon District",
    tagline: "Technical night streets under the lights",
    theme: {
      ground: "#141a2e",
      groundAlt: "#182036",
      runoff: "#2a3552",
      road: "#313a4e",
      roadEdge: "#9fd8ff",
      kerbA: "#ff4fd8",
      kerbB: "#37e0ff",
      water: "#10182c",
      night: true,
    },
    controlPoints: [
      [0, 440], [250, 440], [420, 415], [520, 340], [545, 240], [490, 150],
      [395, 105], [320, 142], [255, 94], [180, 136], [95, 104], [25, 166],
      [5, 272], [-8, 362],
    ],
    scenerySeed: 9021,
  },
];

export function getTrackDef(trackId) {
  return TRACK_DEFS.find((def) => def.id === trackId) || TRACK_DEFS[0];
}

function catmullRomPoint(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t +
      (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
      (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function buildTrackSpline(def) {
  const pts = def.controlPoints;
  const n = pts.length;
  const dense = [];
  const stepsPerSegment = 40;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let j = 0; j < stepsPerSegment; j++) {
      dense.push(catmullRomPoint(p0, p1, p2, p3, j / stepsPerSegment));
    }
  }
  // Resample evenly by arc length at roughly 2 m spacing.
  const spacing = 2;
  const samples = [];
  let carried = 0;
  let prev = dense[dense.length - 1];
  for (let i = 0; i < dense.length; i++) {
    const cur = dense[i];
    const dx = cur[0] - prev[0];
    const dy = cur[1] - prev[1];
    const segLen = Math.hypot(dx, dy);
    let used = 0;
    while (carried + (segLen - used) >= spacing) {
      const need = spacing - carried;
      used += need;
      const f = segLen === 0 ? 0 : used / segLen;
      samples.push([prev[0] + dx * f, prev[1] + dy * f]);
      carried = 0;
    }
    carried += segLen - used;
    prev = cur;
  }
  const count = samples.length;
  const track = {
    def,
    samples: [],
    length: count * spacing,
    spacing,
    count,
  };
  for (let i = 0; i < count; i++) {
    const a = samples[(i - 1 + count) % count];
    const b = samples[i];
    const c = samples[(i + 1) % count];
    let tx = c[0] - a[0];
    let ty = c[1] - a[1];
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    track.samples.push({
      x: b[0],
      y: b[1],
      tx,
      ty,
      nx: -ty,
      ny: tx,
      s: i * spacing,
      curvature: 0,
      speedLimit: 70,
      lineOffset: 0,
    });
  }
  computeCurvature(track);
  computeSpeedLimits(track);
  computeRacingLine(track);
  computeBounds(track);
  return track;
}

function computeCurvature(track) {
  const { samples, count, spacing } = track;
  for (let i = 0; i < count; i++) {
    const a = samples[(i - 3 + count) % count];
    const b = samples[(i + 3) % count];
    const cross = a.tx * b.ty - a.ty * b.tx;
    const dot = a.tx * b.tx + a.ty * b.ty;
    const angle = Math.atan2(cross, dot);
    samples[i].curvature = angle / (6 * spacing);
  }
  // Smooth curvature so speed limits do not jitter.
  const raw = samples.map((s) => s.curvature);
  for (let i = 0; i < count; i++) {
    let sum = 0;
    for (let k = -4; k <= 4; k++) sum += raw[(i + k + count) % count];
    samples[i].curvature = sum / 9;
  }
}

function computeSpeedLimits(track) {
  const { samples, count } = track;
  const lateralAccel = 19;
  for (let i = 0; i < count; i++) {
    const k = Math.abs(samples[i].curvature);
    let limit = k < 0.0008 ? 72 : Math.sqrt(lateralAccel / k);
    samples[i].speedLimit = Math.max(15, Math.min(72, limit));
  }
  // Propagate braking: a sample's limit must be reachable by braking from
  // the samples before it, so limits fall early before each corner.
  const brakeDecel = 16;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = count - 1; i >= 0; i--) {
      const next = samples[(i + 1) % count];
      const reachable = Math.sqrt(
        next.speedLimit * next.speedLimit + 2 * brakeDecel * track.spacing
      );
      if (samples[i].speedLimit > reachable) samples[i].speedLimit = reachable;
    }
  }
}

function computeRacingLine(track) {
  const { samples, count } = track;
  for (let i = 0; i < count; i++) {
    // Aim for the inside of the coming corner: offset toward the apex.
    let future = 0;
    for (let k = 4; k <= 16; k++) future += samples[(i + k) % count].curvature;
    future /= 13;
    const offset = Math.max(-1, Math.min(1, future * 55));
    samples[i].lineOffset = offset * (ROAD_HALF_WIDTH - 2.4);
  }
  const raw = samples.map((s) => s.lineOffset);
  for (let i = 0; i < count; i++) {
    let sum = 0;
    for (let k = -3; k <= 3; k++) sum += raw[(i + k + count) % count];
    samples[i].lineOffset = sum / 7;
  }
}

function computeBounds(track) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of track.samples) {
    if (s.x < minX) minX = s.x;
    if (s.y < minY) minY = s.y;
    if (s.x > maxX) maxX = s.x;
    if (s.y > maxY) maxY = s.y;
  }
  const pad = 90;
  track.bounds = { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

export function nearestSampleIndex(track, x, y, hint) {
  const { samples, count } = track;
  let best = hint;
  let bestDist = Infinity;
  const window = 40;
  for (let k = -window; k <= window; k++) {
    const i = ((hint + k) % count + count) % count;
    const dx = x - samples[i].x;
    const dy = y - samples[i].y;
    const d = dx * dx + dy * dy;
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}

export function lateralOffsetAt(track, index, x, y) {
  const s = track.samples[index];
  return (x - s.x) * s.nx + (y - s.y) * s.ny;
}

export function surfaceAt(track, index, x, y) {
  const offset = Math.abs(lateralOffsetAt(track, index, x, y));
  if (offset <= ROAD_HALF_WIDTH) return "road";
  if (offset <= ROAD_HALF_WIDTH + RUNOFF_WIDTH) return "runoff";
  return "offtrack";
}

export function sampleAhead(track, index, metres) {
  const steps = Math.round(metres / track.spacing);
  return track.samples[((index + steps) % track.count + track.count) % track.count];
}

export function gridSlotPosition(track, slot) {
  // Two columns behind the start line, staggered like a grand prix grid.
  const row = Math.floor(slot / 2);
  const col = slot % 2;
  const back = 14 + row * 11;
  const index = ((track.count - Math.round(back / track.spacing)) % track.count + track.count) % track.count;
  const s = track.samples[index];
  const lateral = col === 0 ? -3.4 : 3.4;
  return {
    x: s.x + s.nx * lateral,
    y: s.y + s.ny * lateral,
    heading: Math.atan2(s.ty, s.tx),
    sampleIndex: index,
  };
}

export function checkpointSampleIndices(track) {
  return [
    Math.floor(track.count * 0.25),
    Math.floor(track.count * 0.5),
    Math.floor(track.count * 0.75),
    0,
  ];
}

export function seededRandom(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
