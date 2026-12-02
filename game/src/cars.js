// Car catalogue for Apex Harbor GP: four player cars with distinct
// silhouettes and handling stats, plus the AI field's names and liveries.

export const CAR_DEFS = [
  {
    id: "gt",
    name: "Harbor GT",
    maker: "Meridian",
    blurb: "Balanced grand tourer, friendly everywhere",
    body: "#e33f36",
    accent: "#ffffff",
    silhouette: "gt",
    stats: { topSpeed: 60, accel: 15.5, grip: 7.2, drift: 0.55, brake: 24 },
  },
  {
    id: "prototype",
    name: "Vortex P1",
    maker: "Vortex Works",
    blurb: "Huge top speed, nervous in slow corners",
    body: "#f2b21b",
    accent: "#20242c",
    silhouette: "prototype",
    stats: { topSpeed: 68, accel: 17.5, grip: 5.6, drift: 0.35, brake: 26 },
  },
  {
    id: "hatch",
    name: "Sparrow R",
    maker: "Kestrel",
    blurb: "Light hatchback that grips and darts",
    body: "#2fae5f",
    accent: "#eafff2",
    silhouette: "hatch",
    stats: { topSpeed: 55, accel: 14.5, grip: 9.0, drift: 0.45, brake: 25 },
  },
  {
    id: "coupe",
    name: "Driftline S",
    maker: "Driftline",
    blurb: "Rear-drive coupe built to slide",
    body: "#7a4fd0",
    accent: "#ffd7f4",
    silhouette: "coupe",
    stats: { topSpeed: 62, accel: 16.5, grip: 6.0, drift: 0.95, brake: 23 },
  },
];

export const AI_DRIVERS = [
  { name: "K. Aoyama", body: "#2b6fd6", accent: "#ffffff", silhouette: "gt", skill: 0.97 },
  { name: "M. Ferro", body: "#e8762b", accent: "#20242c", silhouette: "prototype", skill: 0.95 },
  { name: "J. Lindqvist", body: "#37b6c9", accent: "#ffffff", silhouette: "hatch", skill: 0.93 },
  { name: "R. Okafor", body: "#d63a7a", accent: "#ffe9f4", silhouette: "coupe", skill: 0.94 },
  { name: "T. Brennan", body: "#8a94a6", accent: "#20242c", silhouette: "gt", skill: 0.90 },
  { name: "S. Petrov", body: "#4d7c3a", accent: "#f2ffd9", silhouette: "hatch", skill: 0.89 },
  { name: "L. Moreau", body: "#f2f2f2", accent: "#d83a34", silhouette: "prototype", skill: 0.92 },
];

export function getCarDef(carId) {
  return CAR_DEFS.find((def) => def.id === carId) || CAR_DEFS[0];
}

export function aiCarStats(driver) {
  // AI cars share the player's physics with skill-scaled limits.
  return {
    topSpeed: 54 + driver.skill * 8,
    accel: 12.5 + driver.skill * 4,
    grip: 6.6 + driver.skill * 1.6,
    drift: 0.5,
    brake: 24,
  };
}

export function statBarFraction(carDef, key) {
  const ranges = {
    topSpeed: [50, 70],
    accel: [12, 19],
    grip: [5, 9.5],
    drift: [0.3, 1.0],
  };
  const [lo, hi] = ranges[key];
  const value = carDef.stats[key];
  return Math.max(0.05, Math.min(1, (value - lo) / (hi - lo)));
}
