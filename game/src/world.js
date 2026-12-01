// Ember Isle: the rules. One fixed-step update of the whole island: the clock,
// hunger and health, gathering, building, wolves, and the win/lose conditions.
// Rendering never mutates state; everything the screen shows comes from here.

import {
  ATTACK_ARC, ATTACK_COOLDOWN, ATTACK_DAMAGE, ATTACK_RANGE, BERRY_FOOD,
  CAMPFIRE_COST, CAMPFIRE_HEAL, CAMPFIRE_LIGHT, CAMPFIRE_SAFE, DAY_FRACTION,
  DAY_LENGTH, GATHER_RANGE, GATHER_TIME, HUNGER_DRAIN, LAND_MARGIN,
  PLAYER_RADIUS, PLAYER_SPEED, REGEN_HUNGER_MIN, REGEN_RATE, SHELTER_COST,
  SHELTER_HEAL, STARVE_DAMAGE, TILE, TRAP_COST, TRAP_DAMAGE, WIN_DAY,
  WOLF_ATTACK_COOLDOWN, WOLF_ATTACK_RANGE, WOLF_DAMAGE, WOLF_HP,
  WOLF_SPAWN_INTERVAL, WOLF_SPEED, WORLD_H, WORLD_W,
} from './config.js';
import { createRandom } from './random.js';

export const EVENT_OVER = 1;
export const EVENT_HIT = 2;
export const EVENT_GATHER = 4;
export const EVENT_BUILT = 8;
export const EVENT_EAT = 16;
export const EVENT_KILL = 32;

export const KIND_TREE = 'tree';
export const KIND_ROCK = 'rock';
export const KIND_BUSH = 'bush';
export const KIND_GRASS = 'grass';

const COSTS = { campfire: CAMPFIRE_COST, shelter: SHELTER_COST, trap: TRAP_COST };
const NAMES = { campfire: 'Campfire', shelter: 'Shelter', trap: 'Spike trap' };
const YIELDS = {
  [KIND_TREE]: { wood: 2 },
  [KIND_ROCK]: { stone: 2 },
  [KIND_BUSH]: { berry: 3, fiber: 1 },
  [KIND_GRASS]: { fiber: 2 },
};
const NODE_HITS = { [KIND_TREE]: 3, [KIND_ROCK]: 3, [KIND_BUSH]: 2, [KIND_GRASS]: 1 };

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function createWorld(seed) {
  const random = createRandom(seed);
  const state = {
    seed,
    time: 0,
    day: 1,
    player: { x: WORLD_W / 2, y: WORLD_H / 2, face: -Math.PI / 2, hp: 100, hunger: 100, attackCd: 0, swingT: 0, swingAngle: 0, lastHurtT: -99 },
    inv: { wood: 0, stone: 0, berry: 2, fiber: 0 },
    nodes: [],
    builds: [],
    wolves: [],
    gather: null,
    score: 0,
    kills: 0,
    gathered: 0,
    builtCount: 0,
    messages: [],
    over: false,
    won: false,
    overReason: '',
    spawnTimer: WOLF_SPAWN_INTERVAL,
    tiles: [],
  };

  function landRect() {
    return { x: LAND_MARGIN, y: LAND_MARGIN, w: WORLD_W - LAND_MARGIN * 2, h: WORLD_H - LAND_MARGIN * 2 };
  }

  function buildTiles() {
    const tiles = [];
    const cols = Math.floor(WORLD_W / TILE);
    const rows = Math.floor(WORLD_H / TILE);
    const land = landRect();
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const cx = col * TILE + TILE / 2;
        const cy = row * TILE + TILE / 2;
        let type = 'water';
        let shade = random.next();
        if (cx > land.x && cx < land.x + land.w && cy > land.y && cy < land.y + land.h) {
          const edge = Math.min(cx - land.x, land.x + land.w - cx, cy - land.y, land.y + land.h - cy);
          type = edge < TILE * 1.2 ? 'sand' : 'grass';
        }
        tiles.push({ col, row, type, shade });
      }
    }
    return tiles;
  }

  function scatter(kind, count, minSpawnDist) {
    const land = landRect();
    let placed = 0;
    let guard = 0;
    while (placed < count && guard < count * 40) {
      guard += 1;
      const x = random.range(land.x + 60, land.x + land.w - 60);
      const y = random.range(land.y + 60, land.y + land.h - 60);
      if (dist(x, y, WORLD_W / 2, WORLD_H / 2) < minSpawnDist) continue;
      let clear = true;
      for (const node of state.nodes) {
        if (dist(x, y, node.x, node.y) < 95) { clear = false; break; }
      }
      if (!clear) continue;
      state.nodes.push({ kind, x, y, amount: NODE_HITS[kind], wobble: random.range(0, Math.PI * 2) });
      placed += 1;
    }
  }

  function say(text) {
    state.messages.push({ text, t: 0 });
    if (state.messages.length > 3) state.messages.shift();
  }

  function phase() {
    return (state.time % DAY_LENGTH) / DAY_LENGTH;
  }

  function isNight() {
    return phase() >= DAY_FRACTION;
  }

  /** 0 in full daylight, 1 in the deep night, ramping through dusk and dawn. */
  function nightAlpha() {
    const p = phase();
    if (p < DAY_FRACTION) {
      const dayPortion = p / DAY_FRACTION;
      return dayPortion < 0.85 ? 0 : (dayPortion - 0.85) / 0.15;
    }
    const nightPortion = (p - DAY_FRACTION) / (1 - DAY_FRACTION);
    return nightPortion < 0.88 ? 1 : 1 - (nightPortion - 0.88) / 0.12;
  }

  function nearestNode(maxRange) {
    let best = null;
    let bestDist = maxRange;
    for (const node of state.nodes) {
      const d = dist(state.player.x, state.player.y, node.x, node.y);
      if (d < bestDist) { bestDist = d; best = node; }
    }
    return best;
  }

  function nearestBuild(kind, maxRange) {
    let best = null;
    let bestDist = maxRange;
    for (const build of state.builds) {
      if (build.kind !== kind) continue;
      const d = dist(state.player.x, state.player.y, build.x, build.y);
      if (d < bestDist) { bestDist = d; best = build; }
    }
    return best;
  }

  function canAfford(cost) {
    return Object.entries(cost).every(([item, n]) => state.inv[item] >= n);
  }

  function pay(cost) {
    for (const [item, n] of Object.entries(cost)) state.inv[item] -= n;
  }

  function costText(cost) {
    return Object.entries(cost).map(([item, n]) => `${n} ${item}`).join(' + ');
  }

  function updateScore() {
    state.score = (state.day - 1) * 100 + state.kills * 15 + state.gathered;
  }

  function endGame(won, reason) {
    state.over = true;
    state.won = won;
    state.overReason = reason;
    updateScore();
  }

  function reset() {
    const fresh = createWorld(seed);
    for (const key of Object.keys(state)) state[key] = fresh.state[key];
    state.tiles = buildTiles();
  }

  // The island is fixed at creation: tiles, then the things on it.
  state.tiles = buildTiles();
  scatter(KIND_TREE, 26, 150);
  scatter(KIND_ROCK, 14, 150);
  scatter(KIND_BUSH, 12, 150);
  scatter(KIND_GRASS, 20, 130);

  function step(dt, input, titleMode) {
    let events = 0;
    const player = state.player;
    if (state.over) return events;
    if (titleMode) {
      state.time += dt * 0.4;
      return events;
    }

    const previousDay = state.day;
    state.time += dt;
    state.day = Math.floor(state.time / DAY_LENGTH) + 1;
    if (state.day >= WIN_DAY) {
      endGame(true, `You survived ${WIN_DAY - 1} days on Ember Isle.`);
      return EVENT_OVER;
    }
    // Dawn regrowth: the island replenishes a little each morning.
    if (state.day !== previousDay) {
      scatter(KIND_TREE, 2, 200);
      scatter(KIND_BUSH, 2, 200);
      scatter(KIND_GRASS, 3, 200);
      say(`Day ${state.day} dawns. The island regrows a little.`);
    }

    for (const message of state.messages) message.t += dt;
    state.messages = state.messages.filter((message) => message.t < 4);

    // Movement, clamped to the island.
    const land = landRect();
    const speed = PLAYER_SPEED * (state.gather ? 0.45 : 1);
    player.x = clamp(player.x + input.mx * speed * dt, land.x + PLAYER_RADIUS, land.x + land.w - PLAYER_RADIUS);
    player.y = clamp(player.y + input.my * speed * dt, land.y + PLAYER_RADIUS, land.y + land.h - PLAYER_RADIUS);
    if (input.mx !== 0 || input.my !== 0) player.face = Math.atan2(input.my, input.mx);
    if (input.aimAngle !== null && input.aimAngle !== undefined) player.face = input.aimAngle;

    // Hunger and health.
    const nearShelter = nearestBuild('shelter', 80) !== null;
    if (!nearShelter) player.hunger = Math.max(0, player.hunger - HUNGER_DRAIN * dt);
    if (player.hunger <= 0) player.hp -= STARVE_DAMAGE * dt;
    const nearFire = nearestBuild('campfire', CAMPFIRE_SAFE) !== null;
    if (nearFire) player.hp = Math.min(100, player.hp + CAMPFIRE_HEAL * dt);
    if (nearShelter) player.hp = Math.min(100, player.hp + SHELTER_HEAL * dt);
    if (player.hunger > REGEN_HUNGER_MIN && state.time - player.lastHurtT > 3) {
      player.hp = Math.min(100, player.hp + REGEN_RATE * dt);
    }
    if (player.hp <= 0) {
      player.hp = 0;
      endGame(false, player.hunger <= 0 ? 'Starved on Ember Isle.' : 'Taken by the wolves.');
      return EVENT_OVER;
    }

    // Gathering: hold E beside a tree, rock, bush or tuft.
    const node = nearestNode(GATHER_RANGE);
    if (input.gather && node) {
      if (!state.gather || state.gather.node !== node) state.gather = { node, progress: 0 };
      state.gather.progress += dt / GATHER_TIME;
      if (state.gather.progress >= 1) {
        const yields = YIELDS[node.kind];
        for (const [item, n] of Object.entries(yields)) {
          state.inv[item] += n;
          state.gathered += n;
        }
        node.amount -= 1;
        if (node.amount <= 0) {
          state.nodes.splice(state.nodes.indexOf(node), 1);
        }
        state.gather = null;
        events |= EVENT_GATHER;
        updateScore();
      }
    } else {
      state.gather = null;
    }

    // Eating: Q spends a berry for hunger.
    if (input.eat) {
      if (state.inv.berry > 0 && player.hunger < 100) {
        state.inv.berry -= 1;
        player.hunger = Math.min(100, player.hunger + BERRY_FOOD);
        events |= EVENT_EAT;
        say('Ate a berry. Hunger restored.');
      } else if (state.inv.berry <= 0) {
        say('No berries. Gather from a berry bush.');
      }
    }

    // Building: 1 campfire, 2 shelter, 3 spike trap, placed ahead of the player.
    if (input.build) {
      const kind = input.build;
      const cost = COSTS[kind];
      if (!cost) {
        say('Nothing to build.');
      } else if (!canAfford(cost)) {
        say(`${NAMES[kind]} needs ${costText(cost)}.`);
      } else {
        const bx = player.x + Math.cos(player.face) * 52;
        const by = player.y + Math.sin(player.face) * 52;
        const blocked = state.builds.some((b) => dist(bx, by, b.x, b.y) < 56)
          || state.nodes.some((n) => dist(bx, by, n.x, n.y) < 44);
        if (bx < land.x + 30 || bx > land.x + land.w - 30 || by < land.y + 30 || by > land.y + land.h - 30 || blocked) {
          say('No room to build here. Step aside.');
        } else {
          pay(cost);
          state.builds.push({ kind, x: bx, y: by });
          state.builtCount += 1;
          events |= EVENT_BUILT;
          say(`${NAMES[kind]} built.`);
        }
      }
    }

    // Attack: Space or click swings the axe toward where the player faces.
    player.attackCd = Math.max(0, player.attackCd - dt);
    player.swingT = Math.max(0, player.swingT - dt);
    if (input.attack && player.attackCd <= 0) {
      player.attackCd = ATTACK_COOLDOWN;
      player.swingT = 0.22;
      player.swingAngle = player.face;
      for (let i = state.wolves.length - 1; i >= 0; i -= 1) {
        const wolf = state.wolves[i];
        const d = dist(player.x, player.y, wolf.x, wolf.y);
        if (d > ATTACK_RANGE + 18) continue;
        const angle = Math.atan2(wolf.y - player.y, wolf.x - player.x);
        if (Math.abs(angleDiff(angle, player.swingAngle)) > ATTACK_ARC / 2) continue;
        wolf.hp -= ATTACK_DAMAGE;
        wolf.flashT = 0.15;
        const push = 130;
        wolf.x += Math.cos(angle) * push * 0.12;
        wolf.y += Math.sin(angle) * push * 0.12;
        if (wolf.hp <= 0) {
          state.wolves.splice(i, 1);
          state.kills += 1;
          events |= EVENT_KILL;
          say('Wolf driven off.');
          updateScore();
        }
      }
    }

    // Wolves: they come out at night, keep clear of campfire light, and leave at dawn.
    const night = isNight();
    if (night) {
      state.spawnTimer -= dt;
      const cap = Math.min(2 + state.day, 6);
      if (state.spawnTimer <= 0 && state.wolves.length < cap) {
        state.spawnTimer = WOLF_SPAWN_INTERVAL;
        const angle = random.range(0, Math.PI * 2);
        const d = random.range(520, 680);
        const x = clamp(player.x + Math.cos(angle) * d, land.x + 40, land.x + land.w - 40);
        const y = clamp(player.y + Math.sin(angle) * d, land.y + 40, land.y + land.h - 40);
        state.wolves.push({ x, y, hp: WOLF_HP, attackCd: 0, flashT: 0 });
        if (state.wolves.length === 1) say('Something howls in the dark. Wolves!');
      }
    } else {
      state.spawnTimer = WOLF_SPAWN_INTERVAL;
    }
    for (let i = state.wolves.length - 1; i >= 0; i -= 1) {
      const wolf = state.wolves[i];
      wolf.attackCd = Math.max(0, wolf.attackCd - dt);
      wolf.flashT = Math.max(0, wolf.flashT - dt);
      const dPlayer = dist(wolf.x, wolf.y, player.x, player.y);
      if (!night) {
        // Dawn: flee from the player and vanish off the island's edge.
        const away = Math.atan2(wolf.y - player.y, wolf.x - player.x);
        wolf.x += Math.cos(away) * WOLF_SPEED * 1.4 * dt;
        wolf.y += Math.sin(away) * WOLF_SPEED * 1.4 * dt;
        if (dPlayer > 850) state.wolves.splice(i, 1);
        continue;
      }
      const fire = state.builds.find((b) => b.kind === 'campfire' && dist(wolf.x, wolf.y, b.x, b.y) < CAMPFIRE_LIGHT);
      let moveAngle;
      if (fire) {
        // A wolf will not cross the firelight: it circles just outside it.
        const fromFire = Math.atan2(wolf.y - fire.y, wolf.x - fire.x);
        const toPlayer = Math.atan2(player.y - wolf.y, player.x - wolf.x);
        moveAngle = Math.abs(angleDiff(toPlayer, fromFire)) < Math.PI / 2 ? fromFire + Math.PI / 2 : fromFire - Math.PI / 2;
        if (dist(wolf.x, wolf.y, fire.x, fire.y) < CAMPFIRE_SAFE) moveAngle = fromFire;
      } else {
        moveAngle = Math.atan2(player.y - wolf.y, player.x - wolf.x);
      }
      wolf.x += Math.cos(moveAngle) * WOLF_SPEED * dt;
      wolf.y += Math.sin(moveAngle) * WOLF_SPEED * dt;
      wolf.x = clamp(wolf.x, land.x + 20, land.x + land.w - 20);
      wolf.y = clamp(wolf.y, land.y + 20, land.y + land.h - 20);
      // Spike traps bite anything that steps on them.
      for (let j = state.builds.length - 1; j >= 0; j -= 1) {
        const build = state.builds[j];
        if (build.kind !== 'trap') continue;
        if (dist(wolf.x, wolf.y, build.x, build.y) < 30) {
          wolf.hp -= TRAP_DAMAGE;
          wolf.flashT = 0.2;
          wolf.x += Math.cos(moveAngle) * -60;
          wolf.y += Math.sin(moveAngle) * -60;
          state.builds.splice(j, 1);
          if (wolf.hp <= 0) {
            state.wolves.splice(i, 1);
            state.kills += 1;
            events |= EVENT_KILL;
            updateScore();
          }
          break;
        }
      }
      if (state.wolves[i] !== wolf) continue;
      if (dPlayer < WOLF_ATTACK_RANGE && wolf.attackCd <= 0) {
        wolf.attackCd = WOLF_ATTACK_COOLDOWN;
        player.hp -= WOLF_DAMAGE;
        player.lastHurtT = state.time;
        const away = Math.atan2(player.y - wolf.y, player.x - wolf.x);
        player.x = clamp(player.x + Math.cos(away) * 14, land.x + PLAYER_RADIUS, land.x + land.w - PLAYER_RADIUS);
        player.y = clamp(player.y + Math.sin(away) * 14, land.y + PLAYER_RADIUS, land.y + land.h - PLAYER_RADIUS);
        events |= EVENT_HIT;
        if (player.hp <= 0) {
          player.hp = 0;
          endGame(false, 'Taken by the wolves.');
          return EVENT_OVER | events;
        }
      }
    }

    updateScore();
    return events;
  }

  return {
    state,
    step,
    reset,
    phase,
    isNight,
    nightAlpha,
    landRect,
  };
}
