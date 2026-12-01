// world.js — the Ember Dunes simulation.
// Owns the whole game state: Sahn the dune-walker, harvestable nodes,
// built structures, jackals and scorpions, the oasis, and the day cycle.
// stepWorld advances everything by one fixed timestep.

import {
  WORLD_W, WORLD_H, VIEW_W, VIEW_H,
  PLAYER_SPEED, PLAYER_RADIUS, PLAYER_MAX_HP,
  DAY_SECONDS, DUSK_SECONDS, NIGHT_SECONDS, CYCLE_SECONDS,
  HUNGER_DRAIN, THIRST_DRAIN_DAY, THIRST_DRAIN_NIGHT, STARVE_DAMAGE,
  EAT_HUNGER, EAT_THIRST, OASIS_THIRST_PER_SEC,
  GATHER_RANGE, GATHER_SECONDS, SWING_SECONDS, SWING_RANGE, SWING_DAMAGE,
  NODE_COUNTS, NODE_MIN_YIELDS, NODE_MAX_YIELDS,
  BUILD_COSTS, BUILD_DISTANCE,
  HEARTH_REGEN_RADIUS, HEARTH_KEEP_AWAY, TENT_SHADE_RADIUS,
  JACKAL_SPEED, JACKAL_HP, JACKAL_SEEK_RANGE, JACKAL_DAMAGE,
  SCORPION_SPEED, SCORPION_HP, SCORPION_DAMAGE, CONTACT_COOLDOWN,
  NAMES,
} from "./config.js";
import { createRng, range, intRange } from "./rng.js";
import { playChop, playPickup, playHit, playEat, playBuild, playSting } from "./audio.js";

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

// Where are we in the day? Returns {phase, t} with t in 0..1 of the phase.
export function cyclePhase(state) {
  const t = state.cycleT;
  if (t < DAY_SECONDS) return { phase: "day", t: t / DAY_SECONDS };
  if (t < DAY_SECONDS + DUSK_SECONDS) {
    return { phase: "dusk", t: (t - DAY_SECONDS) / DUSK_SECONDS };
  }
  return { phase: "night", t: (t - DAY_SECONDS - DUSK_SECONDS) / NIGHT_SECONDS };
}

export function isNight(state) {
  return cyclePhase(state).phase === "night";
}

export function isDuskOrNight(state) {
  return cyclePhase(state).phase !== "day";
}

function scatterNodes(rng, kind, count, oasis) {
  const nodes = [];
  let guard = 0;
  while (nodes.length < count && guard++ < count * 60) {
    const x = range(rng, 60, WORLD_W - 60);
    const y = range(rng, 60, WORLD_H - 60);
    if (dist(x, y, oasis.x, oasis.y) < oasis.r + 30) continue;
    if (nodes.some((n) => dist(x, y, n.x, n.y) < 70)) continue;
    nodes.push({
      kind, x, y,
      yields: intRange(rng, NODE_MIN_YIELDS, NODE_MAX_YIELDS),
      sway: range(rng, 0, Math.PI * 2),
      scale: range(rng, 0.85, 1.2),
    });
  }
  return nodes;
}

export function createWorld(seed) {
  const rng = createRng(seed);
  const oasis = { x: range(rng, 500, 700), y: range(rng, 350, 550), r: 95 };
  const nodes = [
    ...scatterNodes(rng, "palm", NODE_COUNTS.palm, oasis),
    ...scatterNodes(rng, "stone", NODE_COUNTS.stone, oasis),
    ...scatterNodes(rng, "cactus", NODE_COUNTS.cactus, oasis),
  ];
  // A welcoming palm cluster rings the oasis pool.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.4;
    nodes.push({
      kind: "palm",
      x: oasis.x + Math.cos(a) * (oasis.r + 42),
      y: oasis.y + Math.sin(a) * (oasis.r + 42),
      yields: intRange(rng, NODE_MIN_YIELDS, NODE_MAX_YIELDS),
      sway: range(rng, 0, Math.PI * 2),
      scale: range(rng, 0.9, 1.15),
    });
  }
  const state = {
    seed,
    rng,
    time: 0,
    day: 1,
    cycleT: DAY_SECONDS * 0.25,
    player: {
      x: oasis.x + 190, y: oasis.y + 150,
      hp: PLAYER_MAX_HP, hunger: 100, thirst: 100,
      face: 1, swingT: 0, walkT: 0, moving: false,
      gatherT: 0, gatherNode: null, hurtT: 0,
    },
    inv: { wood: 0, stone: 0, food: 0, blade: false },
    nodes,
    structures: [],
    creatures: [],
    drops: [],
    particles: [],
    floaters: [],
    oasis,
    cam: { x: 0, y: 0 },
    over: false,
    daysSurvived: 0,
    scorpionsSpawned: false,
  };
  updateCamera(state);
  return state;
}

export function updateCamera(state) {
  state.cam.x = clamp(state.player.x - VIEW_W / 2, 0, WORLD_W - VIEW_W);
  state.cam.y = clamp(state.player.y - VIEW_H / 2, 0, WORLD_H - VIEW_H);
}

export function nearestNode(state, maxDist = GATHER_RANGE) {
  const p = state.player;
  let best = null;
  let bestD = maxDist;
  for (const node of state.nodes) {
    if (node.yields <= 0) continue;
    const d = dist(p.x, p.y, node.x, node.y);
    if (d < bestD) { bestD = d; best = node; }
  }
  return best;
}

export function addFloater(state, x, y, text, color = "#fff3d6") {
  state.floaters.push({ x, y, text, color, t: 0, life: 1.4 });
}

export function burstParticles(state, x, y, color, count, speed = 90) {
  for (let i = 0; i < count; i++) {
    const a = state.rng() * Math.PI * 2;
    const v = range(state.rng, speed * 0.3, speed);
    state.particles.push({
      x, y,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30,
      t: 0, life: range(state.rng, 0.35, 0.7),
      color, size: range(state.rng, 2, 4.5),
    });
  }
}

function inTentShade(state, x, y) {
  return state.structures.some(
    (s) => s.kind === "tent" && dist(x, y, s.x, s.y) < TENT_SHADE_RADIUS
  );
}

export function playerInShade(state) {
  const p = state.player;
  if (inTentShade(state, p.x, p.y)) return true;
  return dist(p.x, p.y, state.oasis.x, state.oasis.y) < state.oasis.r;
}

function spawnJackal(state) {
  const side = intRange(state.rng, 0, 3);
  const spots = [
    { x: 40, y: range(state.rng, 40, WORLD_H - 40) },
    { x: WORLD_W - 40, y: range(state.rng, 40, WORLD_H - 40) },
    { x: range(state.rng, 40, WORLD_W - 40), y: 40 },
    { x: range(state.rng, 40, WORLD_W - 40), y: WORLD_H - 40 },
  ];
  const s = spots[side];
  state.creatures.push({
    kind: "jackal", x: s.x, y: s.y, hp: JACKAL_HP,
    hitT: 0, contactT: 0, wob: range(state.rng, 0, Math.PI * 2),
  });
}

function spawnScorpion(state, x, y) {
  state.creatures.push({
    kind: "scorpion",
    x: x ?? range(state.rng, 80, WORLD_W - 80),
    y: y ?? range(state.rng, 80, WORLD_H - 80),
    hp: SCORPION_HP, hitT: 0, contactT: 0,
    wob: range(state.rng, 0, Math.PI * 2),
  });
}

export function tryEat(state) {
  const p = state.player;
  if (state.inv.food <= 0) {
    addFloater(state, p.x, p.y - 30, "No Prickly Pear", "#f2b8a0");
    return false;
  }
  state.inv.food -= 1;
  p.hunger = clamp(p.hunger + EAT_HUNGER, 0, 100);
  p.thirst = clamp(p.thirst + EAT_THIRST, 0, 100);
  burstParticles(state, p.x, p.y - 10, "#d94f3d", 5, 60);
  addFloater(state, p.x, p.y - 30, `+${EAT_HUNGER} food  +${EAT_THIRST} water`, "#ffe9b0");
  playEat();
  return true;
}

export function tryBuild(state, kind) {
  const p = state.player;
  const cost = BUILD_COSTS[kind];
  if (!cost) return false;
  if (kind === "blade" && state.inv.blade) {
    addFloater(state, p.x, p.y - 30, "Blade already made", "#f2b8a0");
    return false;
  }
  if (state.inv.wood < cost.wood || state.inv.stone < cost.stone) {
    const missing = [];
    if (state.inv.wood < cost.wood) missing.push("wood");
    if (state.inv.stone < cost.stone) missing.push("stone");
    addFloater(state, p.x, p.y - 30, `Need more ${missing.join("/")}`, "#f2b8a0");
    return false;
  }
  state.inv.wood -= cost.wood;
  state.inv.stone -= cost.stone;
  if (kind === "blade") {
    state.inv.blade = true;
    addFloater(state, p.x, p.y - 30, `Built: ${NAMES.blade}`, "#ffe9b0");
  } else {
    const x = clamp(p.x + p.face * BUILD_DISTANCE, 24, WORLD_W - 24);
    const y = clamp(p.y + 10, 24, WORLD_H - 24);
    state.structures.push({ kind, x, y, flameT: state.rng() * 10 });
    addFloater(state, x, y - 34, `Built: ${NAMES[kind]}`, "#ffe9b0");
    burstParticles(state, x, y, "#eccd8d", 8, 80);
  }
  playBuild();
  return true;
}

function stepPlayer(state, input, dt) {
  const p = state.player;
  let mx = 0, my = 0;
  if (input.isDown("w") || input.isDown("arrowup")) my -= 1;
  if (input.isDown("s") || input.isDown("arrowdown")) my += 1;
  if (input.isDown("a") || input.isDown("arrowleft")) mx -= 1;
  if (input.isDown("d") || input.isDown("arrowright")) mx += 1;
  p.moving = mx !== 0 || my !== 0;
  if (p.moving) {
    const len = Math.hypot(mx, my);
    p.x += (mx / len) * PLAYER_SPEED * dt;
    p.y += (my / len) * PLAYER_SPEED * dt;
    if (mx !== 0) p.face = Math.sign(mx);
    p.walkT += dt * 9;
  }
  p.x = clamp(p.x, PLAYER_RADIUS, WORLD_W - PLAYER_RADIUS);
  p.y = clamp(p.y, PLAYER_RADIUS, WORLD_H - PLAYER_RADIUS);
  p.swingT = Math.max(0, p.swingT - dt);
  p.hurtT = Math.max(0, p.hurtT - dt);

  // Attack: J key or a mouse click swings the arm / blade.
  if ((input.wasPressed("j") || input.mouse.clicked) && p.swingT <= 0) {
    p.swingT = SWING_SECONDS;
    playChop();
    const reachX = p.x + p.face * SWING_RANGE * 0.6;
    for (const c of state.creatures) {
      if (dist(reachX, p.y, c.x, c.y) < SWING_RANGE * 0.62) {
        c.hp -= SWING_DAMAGE;
        c.hitT = 0.18;
        c.x += p.face * 26;
        burstParticles(state, c.x, c.y, "#e8d9b0", 5, 110);
        playHit();
      }
    }
  }

  // Gather: hold E beside a node; a full progress ring yields one resource.
  const node = nearestNode(state);
  if (input.isDown("e") && node) {
    if (p.gatherNode !== node) { p.gatherNode = node; p.gatherT = 0; }
    const needed = state.inv.blade ? GATHER_SECONDS / 2 : GATHER_SECONDS;
    p.gatherT += dt;
    if (p.gatherT >= needed) {
      p.gatherT = 0;
      node.yields -= 1;
      if (node.kind === "palm") state.inv.wood += 1;
      if (node.kind === "stone") state.inv.stone += 1;
      if (node.kind === "cactus") state.inv.food += 1;
      addFloater(state, node.x, node.y - 44, `+1 ${NAMES[node.kind]}`,
        node.kind === "cactus" ? "#ffb0a0" : "#fff3d6");
      burstParticles(state, node.x, node.y - 16,
        node.kind === "palm" ? "#4e8f3f" : node.kind === "stone" ? "#b09a78" : "#d94f3d",
        6, 90);
      playPickup();
    }
  } else {
    p.gatherNode = null;
    p.gatherT = 0;
  }
  state.gatherTarget = node;
}

function stepCreatures(state, dt) {
  const p = state.player;
  const night = isNight(state);
  // Jackals pour in after dark, capped by the day count.
  if (night) {
    const alive = state.creatures.filter((c) => c.kind === "jackal").length;
    if (alive < 3 + state.day && state.rng() < dt * 0.25) spawnJackal(state);
  }
  // Two scorpions wake from dusk onwards.
  if (isDuskOrNight(state) && !state.scorpionsSpawned) {
    spawnScorpion(state);
    spawnScorpion(state);
    state.scorpionsSpawned = true;
  }
  if (!isDuskOrNight(state)) state.scorpionsSpawned = false;

  for (const c of state.creatures) {
    c.hitT = Math.max(0, c.hitT - dt);
    c.contactT = Math.max(0, c.contactT - dt);
    c.wob += dt * 6;
    const d = dist(c.x, c.y, p.x, p.y);
    const speed = c.kind === "jackal" ? JACKAL_SPEED : SCORPION_SPEED;
    const active = c.kind === "jackal" ? night : isDuskOrNight(state);
    let vx = 0, vy = 0;
    if (active && d < JACKAL_SEEK_RANGE && d > 20) {
      vx = ((p.x - c.x) / d) * speed;
      vy = ((p.y - c.y) / d) * speed;
    } else if (!active) {
      vx = Math.cos(c.wob * 0.4) * speed * 0.25;
      vy = Math.sin(c.wob * 0.3) * speed * 0.25;
    }
    let nx = c.x + vx * dt;
    let ny = c.y + vy * dt;
    // Hearths frighten creatures off; fences physically block them.
    for (const s of state.structures) {
      if (s.kind === "hearth" && dist(nx, ny, s.x, s.y) < HEARTH_KEEP_AWAY) {
        const push = Math.atan2(ny - s.y, nx - s.x);
        nx = s.x + Math.cos(push) * HEARTH_KEEP_AWAY;
        ny = s.y + Math.sin(push) * HEARTH_KEEP_AWAY;
      }
      if (s.kind === "tent" && dist(nx, ny, s.x, s.y) < 60) {
        const push = Math.atan2(ny - s.y, nx - s.x);
        nx = s.x + Math.cos(push) * 60;
        ny = s.y + Math.sin(push) * 60;
      }
      if (s.kind === "fence" && dist(nx, ny, s.x, s.y) < 22) {
        const push = Math.atan2(ny - s.y, nx - s.x);
        nx = s.x + Math.cos(push) * 22;
        ny = s.y + Math.sin(push) * 22;
      }
    }
    c.x = clamp(nx, 16, WORLD_W - 16);
    c.y = clamp(ny, 16, WORLD_H - 16);
    c.face = p.x >= c.x ? 1 : -1;

    if (d < 26 && c.contactT <= 0 && active) {
      c.contactT = CONTACT_COOLDOWN;
      p.hp -= c.kind === "jackal" ? JACKAL_DAMAGE : SCORPION_DAMAGE;
      p.hurtT = 0.3;
      burstParticles(state, p.x, p.y, "#e0483e", 6, 100);
      if (c.kind === "scorpion") playSting(); else playHit();
    }
  }
  // Deaths: jackals leave food behind on the sand.
  for (const c of state.creatures) {
    if (c.hp <= 0 && c.kind === "jackal") {
      const n = intRange(state.rng, 1, 2);
      for (let i = 0; i < n; i++) {
        state.drops.push({
          x: c.x + range(state.rng, -14, 14),
          y: c.y + range(state.rng, -10, 10),
          kind: "food",
        });
      }
    }
  }
  state.creatures = state.creatures.filter((c) => c.hp > 0);
}

function stepDrops(state) {
  const p = state.player;
  state.drops = state.drops.filter((drop) => {
    if (dist(p.x, p.y, drop.x, drop.y) < 22) {
      state.inv.food += 1;
      addFloater(state, drop.x, drop.y - 20, "+1 Prickly Pear", "#ffb0a0");
      playPickup();
      return false;
    }
    return true;
  });
}

function stepVitals(state, dt) {
  const p = state.player;
  const { phase } = cyclePhase(state);
  p.hunger = clamp(p.hunger - HUNGER_DRAIN * dt, 0, 100);
  let thirstRate = phase === "night" ? THIRST_DRAIN_NIGHT : THIRST_DRAIN_DAY;
  if (playerInShade(state)) thirstRate *= 0.5;
  p.thirst = clamp(p.thirst - thirstRate * dt, 0, 100);
  // Standing in the oasis pool is the fastest way back from dehydration.
  if (dist(p.x, p.y, state.oasis.x, state.oasis.y) < state.oasis.r * 0.8) {
    p.thirst = clamp(p.thirst + OASIS_THIRST_PER_SEC * dt, 0, 100);
  }
  if (p.hunger <= 0 || p.thirst <= 0) {
    p.hp -= STARVE_DAMAGE * dt;
    p.hurtT = Math.max(p.hurtT, 0.1);
  }
  // A lit hearth mends a fed survivor.
  if (p.hunger > 50) {
    for (const s of state.structures) {
      if (s.kind === "hearth" && dist(p.x, p.y, s.x, s.y) < HEARTH_REGEN_RADIUS) {
        p.hp = clamp(p.hp + dt, 0, PLAYER_MAX_HP);
      }
    }
  }
  if (p.hp <= 0 && !state.over) {
    p.hp = 0;
    state.over = true;
    state.daysSurvived = state.day;
  }
}

function stepFx(state, dt) {
  for (const pt of state.particles) {
    pt.t += dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += 160 * dt;
  }
  state.particles = state.particles.filter((pt) => pt.t < pt.life);
  for (const f of state.floaters) {
    f.t += dt;
    f.y -= 26 * dt;
  }
  state.floaters = state.floaters.filter((f) => f.t < f.life);
  // Hearth smoke drifts upward now and then.
  for (const s of state.structures) {
    if (s.kind === "hearth" && state.rng() < dt * 2.2) {
      state.particles.push({
        x: s.x + range(state.rng, -4, 4), y: s.y - 14,
        vx: range(state.rng, -6, 6), vy: -34,
        t: 0, life: range(state.rng, 0.8, 1.4),
        color: "rgba(90,80,80,0.5)", size: range(state.rng, 3, 6),
      });
    }
  }
}

export function stepWorld(state, input, dt) {
  if (state.over) return;
  state.time += dt;
  state.cycleT += dt;
  if (state.cycleT >= CYCLE_SECONDS) {
    state.cycleT -= CYCLE_SECONDS;
    state.day += 1;
  }
  if (input.wasPressed("q")) tryEat(state);
  if (input.wasPressed("1")) tryBuild(state, "hearth");
  if (input.wasPressed("2")) tryBuild(state, "fence");
  if (input.wasPressed("3")) tryBuild(state, "tent");
  if (input.wasPressed("4")) tryBuild(state, "blade");
  stepPlayer(state, input, dt);
  stepCreatures(state, dt);
  stepDrops(state);
  stepVitals(state, dt);
  stepFx(state, dt);
  updateCamera(state);
}
