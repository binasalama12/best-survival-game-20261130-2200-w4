// render.js — all drawing for Ember Dunes.
// drawScene paints the desert world through the camera; drawHud paints
// the survival bars, day disc, inventory and hints; drawTitle and
// drawGameOver cover the bookend screens. Everything is canvas shapes.

import {
  VIEW_W, VIEW_H, WORLD_W, WORLD_H,
  DAY_SECONDS, DUSK_SECONDS, CYCLE_SECONDS,
  HEARTH_LIGHT_RADIUS, TENT_SHADE_RADIUS,
  GATHER_SECONDS, PALETTE, NAMES,
} from "./config.js";
import { createRng, range } from "./rng.js";
import { cyclePhase, clamp } from "./world.js";
import { isMuted } from "./audio.js";

// Fixed decoration scattered once from its own seeded stream: pebbles,
// dry bones and tufts that give the sand some texture.
const decorRng = createRng(1234);
const DECOR = [];
for (let i = 0; i < 260; i++) {
  DECOR.push({
    x: range(decorRng, 20, WORLD_W - 20),
    y: range(decorRng, 20, WORLD_H - 20),
    kind: i % 9 === 0 ? "bones" : i % 3 === 0 ? "tuft" : "pebble",
    size: range(decorRng, 2, 5),
    rot: range(decorRng, 0, Math.PI),
  });
}
const STARS = [];
for (let i = 0; i < 130; i++) {
  STARS.push({ x: range(decorRng, 0, VIEW_W), y: range(decorRng, 0, VIEW_H * 0.7), r: range(decorRng, 0.6, 1.8) });
}

function mixColor(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const c = pa.map((v, i) => Math.round(v + (pb[i] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

function skyColors(state) {
  const { phase, t } = cyclePhase(state);
  if (phase === "day") return { top: PALETTE.skyDay, bottom: "#f7e3ae" };
  if (phase === "dusk") {
    return {
      top: mixColor(PALETTE.skyDusk, "#5a2a4a", t * 0.7),
      bottom: mixColor("#f2a65e", PALETTE.skyDusk, t),
    };
  }
  return { top: PALETTE.skyNight, bottom: "#241a3d" };
}

function darknessAlpha(state) {
  const { phase, t } = cyclePhase(state);
  if (phase === "day") return 0;
  if (phase === "dusk") return t * 0.45;
  return 0.78;
}

function drawSky(ctx, state) {
  const { top, bottom } = skyColors(state);
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, top);
  grad.addColorStop(1, bottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const { phase, t } = cyclePhase(state);
  if (phase === "night") {
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    for (const s of STARS) {
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // The sun: high and pale by day, huge and low at dusk.
  if (phase !== "night") {
    const sunX = VIEW_W * (0.2 + 0.6 * (state.cycleT / (DAY_SECONDS + DUSK_SECONDS)));
    const sunY = phase === "dusk" ? VIEW_H * 0.52 : VIEW_H * (0.3 - 0.14 * t);
    const sunR = phase === "dusk" ? 74 : 40;
    const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, sunR * 3);
    glow.addColorStop(0, "rgba(255,220,140,0.55)");
    glow.addColorStop(1, "rgba(255,220,140,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - sunR * 3, sunY - sunR * 3, sunR * 6, sunR * 6);
    ctx.fillStyle = phase === "dusk" ? "#ffb35e" : "#fff3c4";
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawGround(ctx, state) {
  const cam = state.cam;
  ctx.fillStyle = PALETTE.sand;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Dune shading bands sweep diagonally across the world.
  ctx.save();
  ctx.fillStyle = PALETTE.sandDark;
  for (let i = -2; i < 9; i++) {
    const y = i * 210 - (cam.y % 210) + Math.sin((i * 210 + cam.x) * 0.004) * 24;
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.ellipse(VIEW_W / 2 - (cam.x % 300), y, 900, 42, -0.06, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = PALETTE.sandLight;
  for (let i = -2; i < 9; i++) {
    const y = i * 210 + 90 - (cam.y % 210);
    ctx.globalAlpha = 0.3;
    ctx.beginPath();
    ctx.ellipse(VIEW_W / 2 - (cam.x % 300) + 140, y, 800, 26, -0.06, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // Pebbles, bones and dry tufts.
  for (const d of DECOR) {
    const x = d.x - cam.x, y = d.y - cam.y;
    if (x < -30 || y < -30 || x > VIEW_W + 30 || y > VIEW_H + 30) continue;
    if (d.kind === "pebble") {
      ctx.fillStyle = "rgba(140,110,60,0.6)";
      ctx.beginPath();
      ctx.arc(x, y, d.size, 0, Math.PI * 2);
      ctx.fill();
    } else if (d.kind === "tuft") {
      ctx.strokeStyle = "rgba(150,124,62,0.8)";
      ctx.lineWidth = 1.6;
      for (let k = -1; k <= 1; k++) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + k * 4, y - 8 - Math.abs(k));
        ctx.stroke();
      }
    } else {
      ctx.strokeStyle = "rgba(238,228,205,0.9)";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x - 7, y);
      ctx.lineTo(x + 7, y);
      ctx.moveTo(x, y - 5);
      ctx.lineTo(x, y + 5);
      ctx.stroke();
    }
  }
}

function drawOasis(ctx, state) {
  const o = state.oasis;
  const x = o.x - state.cam.x, y = o.y - state.cam.y;
  if (x < -o.r - 80 || y < -o.r - 80 || x > VIEW_W + o.r + 80 || y > VIEW_H + o.r + 80) return;
  ctx.fillStyle = "rgba(120,95,50,0.35)";
  ctx.beginPath();
  ctx.ellipse(x, y + 8, o.r + 26, (o.r + 26) * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.waterDeep;
  ctx.beginPath();
  ctx.ellipse(x, y, o.r, o.r * 0.52, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.water;
  ctx.beginPath();
  ctx.ellipse(x, y - 3, o.r * 0.82, o.r * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.5)";
  ctx.lineWidth = 2;
  const wob = Math.sin(state.time * 1.6) * 4;
  ctx.beginPath();
  ctx.ellipse(x + wob, y - 2, o.r * 0.5, o.r * 0.22, 0, 0.15 * Math.PI, 0.7 * Math.PI);
  ctx.stroke();
}

function drawPalm(ctx, node, x, y, time) {
  const s = node.scale;
  const sway = Math.sin(time * 1.2 + node.sway) * 3;
  ctx.strokeStyle = "#8a6134";
  ctx.lineWidth = 7 * s;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + 6 * s, y - 22 * s, x + 14 * s + sway, y - 42 * s);
  ctx.stroke();
  const topX = x + 14 * s + sway, topY = y - 42 * s;
  ctx.strokeStyle = PALETTE.palmGreen;
  ctx.lineWidth = 3.4 * s;
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI * (0.12 + i * 0.15);
    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.quadraticCurveTo(
      topX + Math.cos(a) * 20 * s, topY + Math.sin(a) * 16 * s - 4,
      topX + Math.cos(a) * 30 * s, topY + Math.sin(a) * 22 * s + 8 * s
    );
    ctx.stroke();
  }
  ctx.fillStyle = "#a9803e";
  ctx.beginPath();
  ctx.arc(topX - 4, topY + 4, 3.4 * s, 0, Math.PI * 2);
  ctx.arc(topX + 4, topY + 5, 3 * s, 0, Math.PI * 2);
  ctx.fill();
}

function drawStoneNode(ctx, node, x, y) {
  const s = node.scale;
  ctx.fillStyle = "rgba(120,90,40,0.35)";
  ctx.beginPath();
  ctx.ellipse(x, y + 4, 26 * s, 8 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.stone;
  ctx.fillRect(x - 22 * s, y - 12 * s, 44 * s, 15 * s);
  ctx.fillStyle = "#c2ab84";
  ctx.fillRect(x - 15 * s, y - 25 * s, 31 * s, 14 * s);
  ctx.fillStyle = "#a8906c";
  ctx.fillRect(x - 8 * s, y - 36 * s, 18 * s, 12 * s);
  ctx.strokeStyle = "rgba(90,70,40,0.5)";
  ctx.lineWidth = 1.4;
  ctx.strokeRect(x - 22 * s, y - 12 * s, 44 * s, 15 * s);
  ctx.strokeRect(x - 15 * s, y - 25 * s, 31 * s, 14 * s);
}

function drawCactus(ctx, node, x, y) {
  const s = node.scale;
  ctx.fillStyle = "rgba(120,90,40,0.35)";
  ctx.beginPath();
  ctx.ellipse(x, y + 4, 18 * s, 6 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.cactus;
  ctx.beginPath();
  ctx.roundRect(x - 7 * s, y - 46 * s, 14 * s, 48 * s, 7 * s);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(x - 19 * s, y - 34 * s, 9 * s, 18 * s, 4 * s);
  ctx.roundRect(x + 10 * s, y - 28 * s, 9 * s, 15 * s, 4 * s);
  ctx.fill();
  ctx.strokeStyle = "rgba(20,60,20,0.45)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x, y - 44 * s);
  ctx.lineTo(x, y - 4 * s);
  ctx.stroke();
  // The prickly pears themselves: bright red fruit dots.
  ctx.fillStyle = PALETTE.fruit;
  const fruitSpots = [[-3, -40], [4, -30], [-14, -30], [13, -22], [0, -18]];
  for (const [fx, fy] of fruitSpots) {
    ctx.beginPath();
    ctx.arc(x + fx * s, y + fy * s, 3.4 * s, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawNode(ctx, state, node) {
  const x = node.x - state.cam.x, y = node.y - state.cam.y;
  if (x < -70 || y < -80 || x > VIEW_W + 70 || y > VIEW_H + 70) return;
  if (node.yields <= 0) {
    // A depleted stump or rubble patch remains.
    ctx.fillStyle = "rgba(120,95,55,0.55)";
    ctx.beginPath();
    ctx.ellipse(x, y, 13, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (node.kind === "palm") drawPalm(ctx, node, x, y, state.time);
  else if (node.kind === "stone") drawStoneNode(ctx, node, x, y);
  else drawCactus(ctx, node, x, y);
}

function drawHearth(ctx, state, s, x, y) {
  const flick = Math.sin(state.time * 11 + s.flameT) * 0.16 + 1;
  const glow = ctx.createRadialGradient(x, y - 6, 4, x, y - 6, 90 * flick);
  glow.addColorStop(0, "rgba(255,171,74,0.4)");
  glow.addColorStop(1, "rgba(255,171,74,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(x - 100, y - 106, 200, 200);
  ctx.fillStyle = "#8d8272";
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * 17, y + Math.sin(a) * 8, 5.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = PALETTE.fire;
  ctx.beginPath();
  ctx.ellipse(x, y - 12 * flick, 7, 13 * flick, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.fireCore;
  ctx.beginPath();
  ctx.ellipse(x, y - 8 * flick, 3.6, 7 * flick, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawFence(ctx, s, x, y) {
  ctx.strokeStyle = "#7d5527";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x - 14, y + 8);
  ctx.lineTo(x + 12, y - 16);
  ctx.moveTo(x + 14, y + 8);
  ctx.lineTo(x - 12, y - 16);
  ctx.stroke();
  ctx.strokeStyle = PALETTE.palmGreen;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(x - 12, y - 16);
  ctx.lineTo(x - 20, y - 22);
  ctx.moveTo(x + 12, y - 16);
  ctx.lineTo(x + 20, y - 22);
  ctx.stroke();
}

function drawTent(ctx, s, x, y) {
  // The shaded ground patch comes first: this is where thirst slows.
  ctx.fillStyle = "rgba(105,80,40,0.4)";
  ctx.beginPath();
  ctx.ellipse(x, y + 12, TENT_SHADE_RADIUS * 0.62, TENT_SHADE_RADIUS * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#6e4f26";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x - 30, y + 14);
  ctx.lineTo(x - 24, y - 26);
  ctx.moveTo(x + 30, y + 14);
  ctx.lineTo(x + 24, y - 26);
  ctx.stroke();
  ctx.fillStyle = "#d9c08a";
  ctx.beginPath();
  ctx.moveTo(x - 38, y + 12);
  ctx.lineTo(x, y - 40);
  ctx.lineTo(x + 38, y + 12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#b99f68";
  ctx.beginPath();
  ctx.moveTo(x, y - 40);
  ctx.lineTo(x + 38, y + 12);
  ctx.lineTo(x + 8, y + 12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#4a3418";
  ctx.beginPath();
  ctx.moveTo(x - 9, y + 12);
  ctx.lineTo(x, y - 16);
  ctx.lineTo(x + 9, y + 12);
  ctx.closePath();
  ctx.fill();
}

function drawStructure(ctx, state, s) {
  const x = s.x - state.cam.x, y = s.y - state.cam.y;
  if (x < -160 || y < -160 || x > VIEW_W + 160 || y > VIEW_H + 160) return;
  if (s.kind === "hearth") drawHearth(ctx, state, s, x, y);
  else if (s.kind === "fence") drawFence(ctx, s, x, y);
  else if (s.kind === "tent") drawTent(ctx, s, x, y);
}

// A soft pulsing ring marks the node Sahn can gather from right now,
// so the E key's target is never a guess.
function drawGatherHint(ctx, state) {
  const node = state.gatherTarget;
  if (!node || node.yields <= 0) return;
  const x = node.x - state.cam.x, y = node.y - state.cam.y;
  const pulse = 26 + Math.sin(state.time * 5) * 3;
  ctx.strokeStyle = "rgba(255,233,176,0.85)";
  ctx.lineWidth = 2.2;
  ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.ellipse(x, y + 2, pulse, pulse * 0.42, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = "bold 12px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = "#fff3d6";
  ctx.fillText("E", x, y - 52);
}

function drawDrop(ctx, state, drop) {
  const x = drop.x - state.cam.x, y = drop.y - state.cam.y;
  const bob = Math.sin(state.time * 3 + drop.x) * 2;
  ctx.fillStyle = PALETTE.fruit;
  ctx.beginPath();
  ctx.arc(x, y + bob, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.palmGreen;
  ctx.fillRect(x - 1.4, y - 9 + bob, 2.8, 4);
}

function drawJackal(ctx, state, c, x, y) {
  const f = c.face || 1;
  const run = Math.sin(c.wob * 2.2) * 2.4;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(f, 1);
  ctx.fillStyle = "rgba(120,90,40,0.35)";
  ctx.beginPath();
  ctx.ellipse(0, 10, 22, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = c.hitT > 0 ? "#e8e0cc" : PALETTE.jackal;
  ctx.beginPath();
  ctx.ellipse(0, 0, 20, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(19, -5, 8, 0, Math.PI * 2);
  ctx.fill();
  // Long ears.
  ctx.beginPath();
  ctx.moveTo(15, -11);
  ctx.lineTo(17, -21);
  ctx.lineTo(20, -11);
  ctx.closePath();
  ctx.moveTo(20, -11);
  ctx.lineTo(24, -20);
  ctx.lineTo(25, -10);
  ctx.closePath();
  ctx.fill();
  // Legs and a thin tail.
  ctx.strokeStyle = PALETTE.jackalDark;
  ctx.lineWidth = 3;
  for (const lx of [-12, -6, 10, 16]) {
    ctx.beginPath();
    ctx.moveTo(lx, 7);
    ctx.lineTo(lx + (lx < 0 ? run : -run), 15);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-19, -2);
  ctx.quadraticCurveTo(-30, 2, -33, -7 + run);
  ctx.stroke();
  ctx.restore();
  if (cyclePhase(state).phase === "night") {
    ctx.fillStyle = "#ffd94a";
    ctx.beginPath();
    ctx.arc(x + f * 21, y - 6, 1.9, 0, Math.PI * 2);
    ctx.arc(x + f * 16, y - 6, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawScorpion(ctx, state, c, x, y) {
  const f = c.face || 1;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(f, 1);
  ctx.fillStyle = c.hitT > 0 ? "#e8c9b8" : PALETTE.scorpion;
  ctx.beginPath();
  ctx.ellipse(0, 0, 11, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  // Claw arcs up front.
  ctx.strokeStyle = PALETTE.scorpionDark;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(13, -3, 4.4, -0.4, 2.2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(12, 4, 4, -2.2, 0.6);
  ctx.stroke();
  // Legs skittering.
  for (let i = 0; i < 3; i++) {
    const lx = -6 + i * 6;
    const wig = Math.sin(c.wob * 3 + i) * 2;
    ctx.beginPath();
    ctx.moveTo(lx, 3);
    ctx.lineTo(lx - 3, 8 + wig);
    ctx.moveTo(lx, -3);
    ctx.lineTo(lx - 3, -8 - wig);
    ctx.stroke();
  }
  // The curled tail with its sting.
  ctx.beginPath();
  ctx.moveTo(-10, 0);
  ctx.quadraticCurveTo(-18, -4, -16, -12);
  ctx.quadraticCurveTo(-15, -17, -10, -16);
  ctx.stroke();
  ctx.fillStyle = PALETTE.scorpionDark;
  ctx.beginPath();
  ctx.arc(-10, -16, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCreature(ctx, state, c) {
  const x = c.x - state.cam.x, y = c.y - state.cam.y;
  if (x < -60 || y < -60 || x > VIEW_W + 60 || y > VIEW_H + 60) return;
  if (c.kind === "jackal") drawJackal(ctx, state, c, x, y);
  else drawScorpion(ctx, state, c, x, y);
  if (c.hitT > 0) {
    ctx.fillStyle = "rgba(224,72,62,0.8)";
    ctx.fillRect(x - 14, y - 30, 28, 3.6);
    ctx.fillStyle = "#7ee08a";
    const maxHp = c.kind === "jackal" ? 30 : 14;
    ctx.fillRect(x - 14, y - 30, 28 * clamp(c.hp / maxHp, 0, 1), 3.6);
  }
}

function drawPlayer(ctx, state) {
  const p = state.player;
  const x = p.x - state.cam.x, y = p.y - state.cam.y;
  const bob = p.moving ? Math.abs(Math.sin(p.walkT)) * 3 : Math.sin(state.time * 2) * 0.8;
  ctx.fillStyle = "rgba(120,90,40,0.4)";
  ctx.beginPath();
  ctx.ellipse(x, y + 15, 15, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(x, y - bob);
  ctx.scale(p.face, 1);
  // Sand-coloured wrap: a simple robe with a shade sash.
  ctx.fillStyle = p.hurtT > 0 ? "#e88a7a" : PALETTE.wrap;
  ctx.beginPath();
  ctx.moveTo(-9, 14);
  ctx.lineTo(-6, -8);
  ctx.lineTo(6, -8);
  ctx.lineTo(9, 14);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PALETTE.wrapShade;
  ctx.fillRect(-7, 2, 14, 3.4);
  // Head with a wrapped headscarf and a trailing tail of cloth.
  ctx.fillStyle = PALETTE.skin;
  ctx.beginPath();
  ctx.arc(1, -14, 6.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.wrap;
  ctx.beginPath();
  ctx.arc(0, -16, 7.2, Math.PI * 0.95, Math.PI * 2.05);
  ctx.fill();
  ctx.fillRect(-7, -17, 14, 3);
  ctx.beginPath();
  ctx.moveTo(-6, -15);
  ctx.lineTo(-12, -4 + bob);
  ctx.lineTo(-7, -3);
  ctx.closePath();
  ctx.fill();
  // Swinging arm, holding the stone blade once it is crafted.
  if (p.swingT > 0) {
    const swing = 1 - p.swingT / 0.28;
    const a = -1.9 + swing * 2.4;
    ctx.strokeStyle = PALETTE.skin;
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(5, -6);
    ctx.lineTo(5 + Math.cos(a) * 13, -6 + Math.sin(a) * 13);
    ctx.stroke();
    const hx = 5 + Math.cos(a) * 15, hy = -6 + Math.sin(a) * 15;
    if (state.inv.blade) {
      ctx.strokeStyle = "#cfc4ae";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(hx + Math.cos(a) * 12, hy + Math.sin(a) * 12);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(4, -4, 26, a - 0.5, a + 0.35);
    ctx.stroke();
  }
  ctx.restore();
  // Gather progress ring above the head.
  if (p.gatherNode && p.gatherT > 0) {
    const needed = state.inv.blade ? GATHER_SECONDS / 2 : GATHER_SECONDS;
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y - 34, 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "#ffe9b0";
    ctx.beginPath();
    ctx.arc(x, y - 34, 10, -Math.PI / 2, -Math.PI / 2 + (p.gatherT / needed) * Math.PI * 2);
    ctx.stroke();
  }
}

function drawParticles(ctx, state) {
  for (const pt of state.particles) {
    const x = pt.x - state.cam.x, y = pt.y - state.cam.y;
    ctx.globalAlpha = clamp(1 - pt.t / pt.life, 0, 1);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(x, y, pt.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFloaters(ctx, state) {
  ctx.textAlign = "center";
  ctx.font = "bold 15px system-ui, sans-serif";
  for (const f of state.floaters) {
    const x = f.x - state.cam.x, y = f.y - state.cam.y;
    ctx.globalAlpha = clamp(1 - f.t / f.life, 0, 1);
    ctx.fillStyle = "rgba(20,14,8,0.65)";
    ctx.fillText(f.text, x + 1, y + 1);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, x, y);
  }
  ctx.globalAlpha = 1;
}

function drawHeatShimmer(ctx, state) {
  // Subtle wavy strokes when the midday sun is at its hardest.
  const { phase, t } = cyclePhase(state);
  if (phase !== "day" || t < 0.3 || t > 0.75) return;
  ctx.strokeStyle = "rgba(255,244,200,0.16)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    const baseY = 120 + i * 74 + Math.sin(state.time * 0.7 + i) * 6;
    ctx.beginPath();
    for (let x = 0; x <= VIEW_W; x += 64) {
      const y = baseY + Math.sin(x * 0.02 + state.time * 2.2 + i * 1.7) * 5;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

// The darkness layer is painted on its own canvas so light holes can be
// erased with destination-out: overlapping lights then merge softly
// instead of cancelling each other out the way even-odd fills do.
let shadeCanvas = null;

function getShadeCanvas() {
  if (!shadeCanvas) {
    shadeCanvas = document.createElement("canvas");
    shadeCanvas.width = VIEW_W;
    shadeCanvas.height = VIEW_H;
  }
  return shadeCanvas;
}

function drawDarkness(ctx, state) {
  const alpha = darknessAlpha(state);
  if (alpha <= 0) return;
  const shade = getShadeCanvas();
  const sctx = shade.getContext("2d");
  sctx.clearRect(0, 0, VIEW_W, VIEW_H);
  sctx.globalCompositeOperation = "source-over";
  sctx.fillStyle = `rgba(10,8,26,${alpha})`;
  sctx.fillRect(0, 0, VIEW_W, VIEW_H);
  sctx.globalCompositeOperation = "destination-out";
  // Erase warm light around hearths and a small pool around the player,
  // each with a soft radial falloff so the edges feather into the dark.
  const holes = state.structures
    .filter((s) => s.kind === "hearth")
    .map((s) => ({ x: s.x - state.cam.x, y: s.y - state.cam.y, r: HEARTH_LIGHT_RADIUS }));
  holes.push({
    x: state.player.x - state.cam.x,
    y: state.player.y - state.cam.y,
    r: 78,
  });
  for (const h of holes) {
    const grad = sctx.createRadialGradient(h.x, h.y, h.r * 0.3, h.x, h.y, h.r);
    grad.addColorStop(0, "rgba(0,0,0,1)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    sctx.fillStyle = grad;
    sctx.beginPath();
    sctx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
    sctx.fill();
  }
  ctx.drawImage(shade, 0, 0);
  // Stars prick through wherever the night is deepest.
  if (cyclePhase(state).phase === "night") {
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    for (const s of STARS) {
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Soften each hearth hole with a warm rim of firelight.
  for (const s of state.structures) {
    if (s.kind !== "hearth") continue;
    const x = s.x - state.cam.x, y = s.y - state.cam.y;
    const grad = ctx.createRadialGradient(x, y, HEARTH_LIGHT_RADIUS * 0.4, x, y, HEARTH_LIGHT_RADIUS);
    grad.addColorStop(0, "rgba(255,171,74,0)");
    grad.addColorStop(1, "rgba(255,171,74,0.14)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, HEARTH_LIGHT_RADIUS, 0, Math.PI * 2);
    ctx.fill();
  }
}

// At dusk the low sun floods the whole scene with orange light and its
// disc sits huge on the horizon line at the top of the view.
function drawDuskLight(ctx, state) {
  const { phase, t } = cyclePhase(state);
  if (phase !== "dusk") return;
  ctx.fillStyle = `rgba(217,95,51,${0.16 + t * 0.1})`;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const sunX = VIEW_W * (0.55 + 0.2 * t);
  const glow = ctx.createRadialGradient(sunX, -30, 10, sunX, -30, 320);
  glow.addColorStop(0, "rgba(255,179,94,0.5)");
  glow.addColorStop(1, "rgba(255,179,94,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = "#ffb35e";
  ctx.beginPath();
  ctx.arc(sunX, -6, 72, 0, Math.PI * 2);
  ctx.fill();
}

// Jackal eyes shine through the dark even where their bodies cannot be
// seen — the first warning a survivor gets at night.
function drawNightEyes(ctx, state) {
  if (cyclePhase(state).phase !== "night") return;
  ctx.fillStyle = "#ffd94a";
  for (const c of state.creatures) {
    if (c.kind !== "jackal") continue;
    const x = c.x - state.cam.x, y = c.y - state.cam.y;
    if (x < -20 || y < -20 || x > VIEW_W + 20 || y > VIEW_H + 20) continue;
    const f = c.face || 1;
    ctx.beginPath();
    ctx.arc(x + f * 21, y - 6, 2.1, 0, Math.PI * 2);
    ctx.arc(x + f * 16, y - 6, 2.1, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawScene(ctx, state) {
  drawSky(ctx, state);
  drawGround(ctx, state);
  drawDuskLight(ctx, state);
  drawOasis(ctx, state);
  const sorted = [...state.nodes].sort((a, b) => a.y - b.y);
  for (const node of sorted) drawNode(ctx, state, node);
  for (const s of state.structures) drawStructure(ctx, state, s);
  for (const drop of state.drops) drawDrop(ctx, state, drop);
  drawGatherHint(ctx, state);
  for (const c of state.creatures) drawCreature(ctx, state, c);
  drawPlayer(ctx, state);
  drawParticles(ctx, state);
  drawHeatShimmer(ctx, state);
  drawDarkness(ctx, state);
  drawNightEyes(ctx, state);
  drawFloaters(ctx, state);
}

function drawBar(ctx, x, y, w, value, color, label) {
  ctx.fillStyle = "rgba(12,10,18,0.72)";
  ctx.beginPath();
  ctx.roundRect(x - 6, y - 5, w + 12, 27, 6);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.16)";
  ctx.fillRect(x, y, w, 10);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, (w * clamp(value, 0, 100)) / 100, 10);
  ctx.font = "bold 11px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillStyle = "#f5ead2";
  ctx.fillText(`${label} ${Math.ceil(value)}`, x, y + 22);
}

function drawSlot(ctx, x, y, drawIcon, count, keyHint, affordable) {
  ctx.fillStyle = "rgba(12,10,18,0.72)";
  ctx.beginPath();
  ctx.roundRect(x, y, 62, 58, 8);
  ctx.fill();
  ctx.strokeStyle = affordable ? "rgba(255,233,176,0.5)" : "rgba(255,255,255,0.14)";
  ctx.lineWidth = 1.4;
  ctx.stroke();
  drawIcon(x + 31, y + 24);
  ctx.font = "bold 14px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = "#f5ead2";
  ctx.fillText(count, x + 31, y + 50);
  ctx.font = "bold 10px system-ui, sans-serif";
  ctx.fillStyle = "rgba(245,234,210,0.65)";
  ctx.fillText(keyHint, x + 8, y + 13);
}

export function drawHud(ctx, state) {
  const p = state.player;
  drawBar(ctx, 18, 16, 190, p.hp, PALETTE.health, "HEALTH");
  drawBar(ctx, 18, 52, 190, p.hunger, PALETTE.hunger, "HUNGER");
  drawBar(ctx, 18, 88, 190, p.thirst, PALETTE.thirst, "THIRST");

  // Day disc, top-right: a little sun/moon dial with the day number.
  const frac = state.cycleT / CYCLE_SECONDS;
  ctx.fillStyle = "rgba(12,10,18,0.72)";
  ctx.beginPath();
  ctx.arc(VIEW_W - 52, 52, 36, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,233,176,0.5)";
  ctx.lineWidth = 1.6;
  ctx.stroke();
  const a = -Math.PI / 2 + frac * Math.PI * 2;
  const isDay = cyclePhase(state).phase !== "night";
  ctx.fillStyle = isDay ? "#ffd94a" : "#cfd6ff";
  ctx.beginPath();
  ctx.arc(VIEW_W - 52 + Math.cos(a) * 22, 52 + Math.sin(a) * 22, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = "bold 15px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = "#f5ead2";
  ctx.fillText(`Day ${state.day}`, VIEW_W - 52, 108);

  // Bottom-centre inventory: three resources, then the three builds + blade.
  const slotY = VIEW_H - 74;
  const startX = VIEW_W / 2 - (6 * 70 - 8) / 2;
  const inv = state.inv;
  const icons = [
    (cx, cy) => { // Palmwood log
      ctx.strokeStyle = "#a97c46"; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(cx - 10, cy + 6); ctx.lineTo(cx + 10, cy - 6); ctx.stroke();
    },
    (cx, cy) => { // Sandstone block
      ctx.fillStyle = PALETTE.stone; ctx.fillRect(cx - 10, cy - 7, 20, 14);
    },
    (cx, cy) => { // Prickly pear
      ctx.fillStyle = PALETTE.fruit;
      ctx.beginPath(); ctx.arc(cx, cy, 8, 0, Math.PI * 2); ctx.fill();
    },
    (cx, cy) => { // Hearth
      ctx.fillStyle = PALETTE.fire;
      ctx.beginPath(); ctx.ellipse(cx, cy, 5, 9, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#8d8272"; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(cx, cy + 4, 10, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    },
    (cx, cy) => { // Palm fence
      ctx.strokeStyle = "#a97c46"; ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx - 9, cy + 8); ctx.lineTo(cx + 9, cy - 8);
      ctx.moveTo(cx + 9, cy + 8); ctx.lineTo(cx - 9, cy - 8);
      ctx.stroke();
    },
    (cx, cy) => { // Shade tent
      ctx.fillStyle = "#d9c08a";
      ctx.beginPath();
      ctx.moveTo(cx - 11, cy + 8); ctx.lineTo(cx, cy - 9); ctx.lineTo(cx + 11, cy + 8);
      ctx.closePath(); ctx.fill();
    },
  ];
  const counts = [
    String(inv.wood), String(inv.stone), String(inv.food),
    inv.wood >= 5 && inv.stone >= 3 ? "5w 3s" : "5w 3s",
    "2w", "12w 8s",
  ];
  const hints = ["", "", "Q eat", "1", "2", "3"];
  for (let i = 0; i < 6; i++) {
    drawSlot(ctx, startX + i * 70, slotY, icons[i], counts[i], hints[i], true);
  }
  // The blade gets its own marker once crafted.
  if (inv.blade) {
    ctx.font = "bold 12px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffe9b0";
    ctx.fillText(`${NAMES.blade} ready (4)`, startX, slotY - 10);
  } else {
    ctx.font = "bold 12px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(245,234,210,0.75)";
    ctx.fillText("4: Stone Blade (3w 2s)", startX, slotY - 10);
  }

  ctx.font = "13px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(245,234,210,0.85)";
  ctx.fillText(
    "WASD move · E gather · J/click attack · Q eat · 1-4 build · M mute" + (isMuted() ? " (muted)" : ""),
    16, VIEW_H - 14
  );
}

function drawCentredPanel(ctx, title, lines, accent) {
  ctx.fillStyle = "rgba(10,8,20,0.78)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = "center";
  ctx.fillStyle = accent;
  ctx.font = "bold 64px system-ui, sans-serif";
  ctx.fillText(title, VIEW_W / 2, 250);
  ctx.font = "19px system-ui, sans-serif";
  ctx.fillStyle = "#f5ead2";
  lines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, 320 + i * 32));
}

export function drawTitle(ctx, state) {
  drawScene(ctx, state);
  drawCentredPanel(ctx, "EMBER DUNES", [
    "Cross the sand by day. Huddle by the fire at night.",
    "Watch your THIRST — the oasis and prickly pears are life.",
    "",
    "Press Enter or click to start walking",
  ], "#ffcf7a");
}

export function drawGameOver(ctx, state) {
  drawScene(ctx, state);
  drawCentredPanel(ctx, "THE DUNES KEEP YOU", [
    `You survived ${state.daysSurvived} day${state.daysSurvived === 1 ? "" : "s"}.`,
    "The jackals howl over the empty camp.",
    "",
    "Press Enter to walk again",
  ], "#e0483e");
}
