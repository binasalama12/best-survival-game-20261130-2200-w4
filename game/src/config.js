// config.js — every tunable number and colour for Ember Dunes lives here.

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const WORLD_W = 2560;
export const WORLD_H = 1440;

export const PLAYER_SPEED = 175;
export const PLAYER_RADIUS = 14;
export const PLAYER_MAX_HP = 100;

export const DAY_SECONDS = 150;
export const DUSK_SECONDS = 30;
export const NIGHT_SECONDS = 90;
export const CYCLE_SECONDS = DAY_SECONDS + DUSK_SECONDS + NIGHT_SECONDS;

// Hunger falls from full to empty over 240 seconds.
export const HUNGER_DRAIN = 100 / 240;
// Thirst falls over 150 seconds by day, 300 at night; shade halves the rate.
export const THIRST_DRAIN_DAY = 100 / 150;
export const THIRST_DRAIN_NIGHT = 100 / 300;
export const STARVE_DAMAGE = 2; // hp per second while hunger or thirst is 0

export const EAT_HUNGER = 38;
export const EAT_THIRST = 30;
export const OASIS_THIRST_PER_SEC = 15;

export const GATHER_RANGE = 46;
export const GATHER_SECONDS = 0.55;

export const SWING_SECONDS = 0.28;
export const SWING_RANGE = 74;
export const SWING_DAMAGE = 12;

export const NODE_COUNTS = { palm: 26, stone: 20, cactus: 22 };
export const NODE_MIN_YIELDS = 3;
export const NODE_MAX_YIELDS = 5;

export const BUILD_COSTS = {
  hearth: { wood: 5, stone: 3 },
  fence: { wood: 2, stone: 0 },
  tent: { wood: 12, stone: 8 },
  blade: { wood: 3, stone: 2 },
};
export const BUILD_DISTANCE = 46;

export const HEARTH_LIGHT_RADIUS = 195;
export const HEARTH_REGEN_RADIUS = 95;
export const HEARTH_KEEP_AWAY = 60;
export const TENT_SHADE_RADIUS = 135;

export const JACKAL_SPEED = 100;
export const JACKAL_HP = 30;
export const JACKAL_SEEK_RANGE = 460;
export const JACKAL_DAMAGE = 9;
export const SCORPION_SPEED = 70;
export const SCORPION_HP = 14;
export const SCORPION_DAMAGE = 6;
export const CONTACT_COOLDOWN = 0.8;

export const PALETTE = {
  sand: "#dcb36a",
  sandDark: "#c69c52",
  sandLight: "#eccd8d",
  palmGreen: "#4e8f3f",
  palmDark: "#35662a",
  skyDay: "#f2d492",
  skyDusk: "#d95f33",
  skyNight: "#131022",
  fire: "#ffab4a",
  fireCore: "#ffd97a",
  water: "#3d9fd6",
  waterDeep: "#2b7fb5",
  jackal: "#9a7a4e",
  jackalDark: "#6e5636",
  scorpion: "#7a2e22",
  scorpionDark: "#4d1d15",
  wrap: "#e6d3a3",
  wrapShade: "#c9ae76",
  skin: "#a06a42",
  wood: "#8a6134",
  stone: "#b09a78",
  cactus: "#3f7d3a",
  fruit: "#d94f3d",
  health: "#e0483e",
  hunger: "#f08c2e",
  thirst: "#37c4e8",
};

export const NAMES = {
  palm: "Palmwood",
  stone: "Sandstone",
  cactus: "Prickly Pear",
  hearth: "Hearth",
  fence: "Palm Fence",
  tent: "Shade Tent",
  blade: "Stone Blade",
};
