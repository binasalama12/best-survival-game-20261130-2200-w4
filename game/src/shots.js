// shots.js — deterministic staging for the four hand-in screenshots.
// Each scene resets the world from its seed, then places the player,
// nodes, structures and creatures by hand so every required element is
// in frame at thumbnail size. No simulation is run.

import { DAY_SECONDS, DUSK_SECONDS, NAMES } from "./config.js";
import { createWorld, updateCamera, addFloater, burstParticles } from "./world.js";

function placeNode(state, kind, x, y) {
  const node = state.nodes.find(
    (n) => n.kind === kind && n.yields > 0 &&
      Math.hypot(n.x - state.player.x, n.y - state.player.y) > 200
  );
  if (node) { node.x = x; node.y = y; }
  return node;
}

function setVitals(state, hp, hunger, thirst) {
  state.player.hp = hp;
  state.player.hunger = hunger;
  state.player.thirst = thirst;
}

function setInv(state, wood, stone, food) {
  state.inv.wood = wood;
  state.inv.stone = stone;
  state.inv.food = food;
}

function addCreature(state, kind, x, y, face) {
  state.creatures.push({
    kind, x, y,
    hp: kind === "jackal" ? 30 : 14,
    hitT: 0, contactT: 0, wob: 1.3, face,
  });
}

function stageCover(state) {
  state.cycleT = DAY_SECONDS * 0.3;
  const p = state.player;
  // Stand just south-east of the oasis so the pool edge fills a corner.
  p.x = state.oasis.x + 330;
  p.y = state.oasis.y + 235;
  p.face = -1;
  placeNode(state, "palm", p.x - 90, p.y - 55);
  placeNode(state, "stone", p.x + 95, p.y - 20);
  placeNode(state, "cactus", p.x - 40, p.y + 80);
  setInv(state, 6, 2, 3);
  setVitals(state, 96, 78, 85);
  state.day = 1;
}

function stageGather(state) {
  state.cycleT = DAY_SECONDS * 0.68;
  const p = state.player;
  p.x = 1500;
  p.y = 800;
  p.face = 1;
  p.swingT = 0.16; // caught mid-swing beside the cactus
  const cactus = placeNode(state, "cactus", p.x + 52, p.y + 6);
  placeNode(state, "palm", p.x - 210, p.y - 120);
  placeNode(state, "stone", p.x + 240, p.y + 130);
  if (cactus) {
    for (let i = 0; i < 6; i++) {
      state.particles.push({
        x: cactus.x + (i - 3) * 7, y: cactus.y - 26 + (i % 3) * 8,
        vx: 0, vy: 0, t: 0, life: 99,
        color: i % 2 ? "#d94f3d" : "#7fae56", size: 3.6,
      });
    }
    addFloater(state, cactus.x, cactus.y - 58, `+1 ${NAMES.cactus}`, "#ffb0a0");
  }
  addCreature(state, "scorpion", p.x + 215, p.y - 70, -1);
  setInv(state, 9, 3, 4);
  setVitals(state, 92, 66, 58);
  state.day = 1;
}

function stageBuilt(state) {
  state.cycleT = DAY_SECONDS + DUSK_SECONDS * 0.45;
  const p = state.player;
  p.x = 1280;
  p.y = 720;
  p.face = 1;
  const hearth = { kind: "hearth", x: p.x + 58, y: p.y + 16, flameT: 2 };
  state.structures.push(hearth);
  state.structures.push({ kind: "tent", x: p.x - 175, y: p.y - 55, flameT: 0 });
  state.structures.push({ kind: "fence", x: p.x + 165, y: p.y - 60, flameT: 0 });
  state.structures.push({ kind: "fence", x: p.x + 185, y: p.y + 55, flameT: 0 });
  placeNode(state, "palm", p.x - 330, p.y + 90);
  placeNode(state, "cactus", p.x + 330, p.y - 130);
  // A little hearth smoke, frozen mid-drift.
  for (let i = 0; i < 4; i++) {
    state.particles.push({
      x: hearth.x + i * 3 - 5, y: hearth.y - 26 - i * 13,
      vx: 0, vy: 0, t: 0, life: 99,
      color: "rgba(90,80,80,0.5)", size: 4 + i,
    });
  }
  addFloater(state, hearth.x, hearth.y - 52, `Built: ${NAMES.hearth}`, "#ffe9b0");
  setInv(state, 3, 1, 5);
  setVitals(state, 88, 54, 47);
  state.day = 1;
}

function stageNight(state) {
  state.cycleT = DAY_SECONDS + DUSK_SECONDS + 34;
  const p = state.player;
  p.x = 1280;
  p.y = 720;
  p.face = 1;
  const hearth = { kind: "hearth", x: p.x - 40, y: p.y + 30, flameT: 4 };
  state.structures.push(hearth);
  state.structures.push({ kind: "fence", x: p.x + 95, y: p.y + 70, flameT: 0 });
  // One jackal waits at the edge of the firelight, eyes glowing.
  addCreature(state, "jackal", p.x + 240, p.y - 30, -1);
  addCreature(state, "jackal", p.x - 420, p.y - 190, 1);
  // A scorpion silhouette lurks closer, on the dark side of the camp.
  addCreature(state, "scorpion", p.x - 185, p.y + 95, 1);
  burstParticles(state, hearth.x, hearth.y - 12, "#ffab4a", 3, 30);
  setInv(state, 2, 0, 2);
  setVitals(state, 57, 31, 22);
  state.day = 1;
}

const SCENES = {
  cover: stageCover,
  gather: stageGather,
  built: stageBuilt,
  night: stageNight,
};

export function stageShot(name, world) {
  const fresh = createWorld(world.seed);
  Object.assign(world, fresh);
  const stage = SCENES[name];
  if (stage) stage(world);
  world.time = 12; // settle swaying palms and water into a lively pose
  updateCamera(world);
  return world;
}
