// Ember Isle: boot and the one loop. Input is read every frame, the world advances
// in fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between four screens: title, play,
// paused and game over. A tiny WebAudio synth supplies the sounds, made on the
// first gesture, so the game loads with no network request.
//
// ?seed=N fixes the island. ?shot=start|play|night|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady
// for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createWorld, EVENT_EAT, EVENT_GATHER, EVENT_HIT, EVENT_KILL, EVENT_OVER } from './world.js';
import {
  ACTION_ATTACK, ACTION_BUILD_FIRE, ACTION_BUILD_MENU, ACTION_BUILD_SHELTER,
  ACTION_BUILD_TRAP, ACTION_CONFIRM, ACTION_EAT, ACTION_PAUSE, createInput,
} from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(seed);
const renderer = createRenderer(canvas);

/** Tiny synth: short oscillator blips, no audio files, no network. */
let audio = null;
function beep(frequency, duration, type, volume) {
  try {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') void audio.resume();
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + duration);
    osc.connect(gain).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + duration);
  } catch {
    // Sound is garnish: a browser without audio still plays.
  }
}
function soundFor(events) {
  if (events & EVENT_GATHER) beep(520, 0.12, 'triangle', 0.12);
  if (events & EVENT_EAT) beep(660, 0.1, 'sine', 0.1);
  if (events & EVENT_HIT) beep(140, 0.25, 'sawtooth', 0.15);
  if (events & EVENT_KILL) beep(880, 0.15, 'square', 0.08);
}

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  const state = world.state;
  state.nightAlphaValue = world.nightAlpha();
  state.phaseValue = world.phase();
  state.gatherHint = null;
  let painted = 0;
  function paint() {
    renderer.draw(state, scene.screen, scene.best, { buildMenu: false });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let buildMenu = false;
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    buildMenu = false;
    screen = SCREEN_PLAY;
    announce('Playing. Gather, build a campfire before nightfall, and survive 5 days.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    const days = world.state.won ? 5 : world.state.day;
    if (days > best) {
      best = days;
      saveBest(best);
    }
    announce(world.state.won ? `You survived. Score ${world.state.score}.` : `Game over. ${world.state.overReason} Score ${world.state.score}.`);
  }

  /** One fixed step. `actions` is this animation frame's one-shot presses, used once. */
  function step(actions) {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { mx: 0, my: 0, gather: false, attack: false, eat: false, build: null, aimAngle: null }, true);
      return;
    }
    if (actions & ACTION_BUILD_MENU) buildMenu = !buildMenu;
    const move = input.move();
    const mouse = input.mouse();
    let aimAngle = null;
    if (mouse.inside && (actions & ACTION_ATTACK)) {
      const rect = canvas.getBoundingClientRect();
      const camX = Math.max(0, Math.min(2560 - 1280, world.state.player.x - 640));
      const camY = Math.max(0, Math.min(1920 - 720, world.state.player.y - 360));
      const worldX = camX + (mouse.x / rect.width) * 1280;
      const worldY = camY + (mouse.y / rect.height) * 720;
      aimAngle = Math.atan2(worldY - world.state.player.y, worldX - world.state.player.x);
    }
    let build = null;
    if (actions & ACTION_BUILD_FIRE) build = 'campfire';
    else if (actions & ACTION_BUILD_SHELTER) build = 'shelter';
    else if (actions & ACTION_BUILD_TRAP) build = 'trap';
    const events = world.step(STEP, {
      mx: move.x,
      my: move.y,
      gather: input.gathering(),
      attack: Boolean(actions & ACTION_ATTACK),
      eat: Boolean(actions & ACTION_EAT),
      build,
      aimAngle,
    }, false);
    soundFor(events);
    if (events & EVENT_OVER) endGame();
    else if (events & EVENT_HIT) announce(`A wolf bit you. Health ${Math.ceil(world.state.player.hp)}.`);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = input.takeActions();
    // Space / click both confirms (start or restart) and attacks: on the title or
    // game-over screen they start the game; in play they swing the axe.
    if (actions & (ACTION_CONFIRM | ACTION_ATTACK) && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      let first = true;
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(first ? actions : 0);
        first = false;
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    const state = world.state;
    state.nightAlphaValue = world.nightAlpha();
    state.phaseValue = world.phase();
    state.gatherHint = null;
    if (screen === SCREEN_PLAY && !state.gather) {
      let nearest = null;
      let nearestDist = 70;
      for (const node of state.nodes) {
        const d = Math.hypot(node.x - state.player.x, node.y - state.player.y);
        if (d < nearestDist) { nearestDist = d; nearest = node; }
      }
      if (nearest) {
        const names = { tree: 'Hold E to chop wood', rock: 'Hold E to mine stone', bush: 'Hold E to pick berries', grass: 'Hold E to gather fiber' };
        state.gatherHint = names[nearest.kind];
      }
    }
    renderer.draw(state, screen, best, { buildMenu });
  }

  // Leaving the tab pauses a running game rather than letting wolves hunt unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Ember Isle. Press Space or click to start.');
  // Debug handle for headless verification (read-only state inspection).
  window.__ember = { world, get screen() { return screen; } };
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
