// main.js — boot and the main loop for Ember Dunes.
// Parses the URL (shot scenes for screenshots, seed for the world),
// then either freezes a staged scene or runs the fixed-step game:
// title screen, Enter/click to start, Enter to restart after death.

import { createWorld, stepWorld } from "./world.js";
import { drawScene, drawHud, drawTitle, drawGameOver } from "./render.js";
import { createInput } from "./input.js";
import { stageShot } from "./shots.js";
import { ensureAudio, toggleMute } from "./audio.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const params = new URLSearchParams(window.location.search);
const seed = Number.parseInt(params.get("seed") ?? "41", 10) || 41;
const shotName = params.get("shot");

const input = createInput(canvas);
let world = createWorld(seed);
let started = false;
let currentSeed = seed;

if (shotName) {
  stageShot(shotName, world);
  const renderFrozen = () => {
    drawScene(ctx, world);
    drawHud(ctx, world);
    requestAnimationFrame(renderFrozen);
  };
  requestAnimationFrame(renderFrozen);
} else {
  let last = performance.now();
  let accumulator = 0;
  const STEP = 1 / 60;

  const frame = (now) => {
    requestAnimationFrame(frame);
    let elapsed = (now - last) / 1000;
    last = now;
    if (elapsed > 0.25) elapsed = 0.25;
    accumulator += elapsed;

    if (input.wasPressed("m")) {
      ensureAudio();
      toggleMute();
    }
    if (!started) {
      if (input.wasPressed("enter") || input.mouse.clicked) {
        ensureAudio();
        started = true;
      }
    } else if (world.over) {
      if (input.wasPressed("enter")) {
        currentSeed += 1;
        world = createWorld(currentSeed);
      }
    } else {
      while (accumulator >= STEP) {
        stepWorld(world, input, STEP);
        accumulator -= STEP;
      }
    }
    if (accumulator > STEP * 4) accumulator = 0;

    if (!started) drawTitle(ctx, world);
    else if (world.over) drawGameOver(ctx, world);
    else {
      drawScene(ctx, world);
      drawHud(ctx, world);
    }
    input.endFrame();
  };
  requestAnimationFrame(frame);
}
