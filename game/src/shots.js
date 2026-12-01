// The screenshot scenes behind ?shot=start|play|night|end. Each one plays the real
// rules forward from a fresh world, steered by a simple autopilot (walk to the
// nearest thing worth gathering, gather it, build a campfire when it can, swing
// at any wolf close enough), so the frame is what a short game really looks like
// and the same seed always gives the same frame.
import { DAY_FRACTION, DAY_LENGTH, GATHER_RANGE, STEP } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 6;
const PLAY_SECONDS = 55;
const NIGHT_SECONDS = 45;
const END_LIMIT_SECONDS = 300;
const SAMPLE = 1 / 30;

const NAMES = { tree: 'wood', rock: 'stone', bush: 'berries', grass: 'fiber' };

function nearestNode(state) {
  let best = null;
  let bestDist = Infinity;
  for (const node of state.nodes) {
    const d = Math.hypot(node.x - state.player.x, node.y - state.player.y);
    if (d < bestDist) { bestDist = d; best = node; }
  }
  return best;
}

function nearestWolf(state) {
  let best = null;
  let bestDist = Infinity;
  for (const wolf of state.wolves) {
    const d = Math.hypot(wolf.x - state.player.x, wolf.y - state.player.y);
    if (d < bestDist) { bestDist = d; best = wolf; }
  }
  return { wolf: best, dist: bestDist };
}

/** One autopilot decision for this step: move, gather, attack or build. */
function autopilot(world) {
  const state = world.state;
  const player = state.player;
  const input = { mx: 0, my: 0, gather: false, attack: false, eat: false, build: null, aimAngle: null };
  const { wolf, dist } = nearestWolf(state);
  if (wolf && dist < 90) {
    // A wolf is on us: face it and swing.
    input.aimAngle = Math.atan2(wolf.y - player.y, wolf.x - player.x);
    input.attack = true;
    if (dist > 55) {
      input.mx = Math.cos(input.aimAngle);
      input.my = Math.sin(input.aimAngle);
    }
    return input;
  }
  // At night, shelter by the campfire instead of wandering in the dark.
  const fire = state.builds.find((b) => b.kind === 'campfire');
  if (fire && world.isNight()) {
    const dFire = Math.hypot(fire.x - player.x, fire.y - player.y);
    if (dFire > 110) {
      input.mx = (fire.x - player.x) / dFire;
      input.my = (fire.y - player.y) / dFire;
      return input;
    }
  }
  // Build a campfire as soon as the island affords one.
  const hasFire = state.builds.some((b) => b.kind === 'campfire');
  if (!hasFire && state.inv.wood >= 5 && state.inv.stone >= 3) {
    input.build = 'campfire';
    return input;
  }
  if (player.hunger < 45 && state.inv.berry > 0) {
    input.eat = true;
    return input;
  }
  const node = nearestNode(state);
  if (!node) return input;
  const dx = node.x - player.x;
  const dy = node.y - player.y;
  const d = Math.hypot(dx, dy);
  if (d <= GATHER_RANGE - 6) {
    input.gather = true;
    return input;
  }
  input.mx = dx / d;
  input.my = dy / d;
  return input;
}

/** Set `world` to the named scene and return the screen to draw over it. */
export function stageShot(name, world) {
  world.reset();
  const state = world.state;
  if (name !== 'play' && name !== 'night' && name !== 'end') {
    for (let i = 0; i < START_SECONDS / STEP; i += 1) world.step(STEP, { mx: 0, my: 0, gather: false, attack: false, eat: false, build: null, aimAngle: null }, true);
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'end') {
    // A hurried end: the player is hurt, hungry and alone at night with wolves near.
    state.player.hp = 14;
    state.player.hunger = 6;
    state.time = DAY_LENGTH * DAY_FRACTION + 5;
    for (let i = 0; i < 3; i += 1) {
      const angle = (i / 3) * Math.PI * 2;
      state.wolves.push({ x: state.player.x + Math.cos(angle) * 120, y: state.player.y + Math.sin(angle) * 120, hp: 3, attackCd: 0, flashT: 0 });
    }
    for (let i = 0; i < END_LIMIT_SECONDS / STEP; i += 1) {
      const input = { mx: 0, my: 0, gather: false, attack: false, eat: false, build: null, aimAngle: null };
      if (world.step(STEP, input, false) & EVENT_OVER) break;
    }
    return { screen: state.over ? SCREEN_OVER : SCREEN_PLAY, best: state.score };
  }
  const limit = name === 'night' ? NIGHT_SECONDS : PLAY_SECONDS;
  // The night scene fast-forwards to dusk first, with a campfire already built.
  if (name === 'night') {
    state.inv.wood = 12;
    state.inv.stone = 8;
    state.inv.fiber = 4;
    world.step(STEP, { mx: 0, my: 0, gather: false, attack: false, eat: false, build: 'campfire', aimAngle: null }, false);
    state.time = DAY_LENGTH * DAY_FRACTION - 6;
    state.day = 1;
  }
  for (let i = 0; i < limit / STEP; i += 1) {
    if (world.step(STEP, autopilot(world), false) & EVENT_OVER) break;
  }
  return { screen: state.over ? SCREEN_OVER : SCREEN_PLAY, best: state.score };
}
