// Ember Isle: everything drawn. A camera follows the player across the island;
// the HUD (health, hunger, day clock, inventory, build menu) is drawn on top.
// Night is a darkness layer with campfire light punched out of it.

import {
  CAMPFIRE_LIGHT, CAMPFIRE_SAFE, DAY_FRACTION, GATHER_RANGE, TILE,
  VIEW_H, VIEW_W, WORLD_H, WORLD_W,
} from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const GRASS = ['#5d8a44', '#547e3e', '#63924a', '#4f7a3b'];
const SAND = ['#d9c184', '#d2b878', '#e0c98f'];
const WATER = ['#2e6f8e', '#2a6582', '#337a9c'];

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function bar(ctx, x, y, w, h, fraction, fill, label) {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  roundRect(ctx, x - 2, y - 2, w + 4, h + 4, 6);
  ctx.fill();
  ctx.fillStyle = '#222';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w * Math.max(0, Math.min(1, fraction)), h);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 6, y + h / 2 + 0.5);
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const light = document.createElement('canvas');
  light.width = VIEW_W;
  light.height = VIEW_H;
  const lctx = light.getContext('2d');

  function resize() {
    const scale = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
    canvas.width = Math.floor(VIEW_W * scale);
    canvas.height = Math.floor(VIEW_H * scale);
    canvas.style.width = `${canvas.width}px`;
    canvas.style.height = `${canvas.height}px`;
  }
  resize();
  window.addEventListener('resize', resize);

  function camera(state) {
    const p = state.player;
    return {
      x: Math.max(0, Math.min(WORLD_W - VIEW_W, p.x - VIEW_W / 2)),
      y: Math.max(0, Math.min(WORLD_H - VIEW_H, p.y - VIEW_H / 2)),
    };
  }

  function drawTiles(state, cam) {
    const col0 = Math.max(0, Math.floor(cam.x / TILE));
    const row0 = Math.max(0, Math.floor(cam.y / TILE));
    const col1 = Math.min(Math.floor(WORLD_W / TILE) - 1, Math.ceil((cam.x + VIEW_W) / TILE));
    const row1 = Math.min(Math.floor(WORLD_H / TILE) - 1, Math.ceil((cam.y + VIEW_H) / TILE));
    for (let row = row0; row <= row1; row += 1) {
      for (let col = col0; col <= col1; col += 1) {
        const tile = state.tiles[row * Math.floor(WORLD_W / TILE) + col];
        if (!tile) continue;
        const x = col * TILE - cam.x;
        const y = row * TILE - cam.y;
        if (tile.type === 'water') ctx.fillStyle = WATER[Math.floor(tile.shade * WATER.length)];
        else if (tile.type === 'sand') ctx.fillStyle = SAND[Math.floor(tile.shade * SAND.length)];
        else ctx.fillStyle = GRASS[Math.floor(tile.shade * GRASS.length)];
        ctx.fillRect(x, y, TILE + 1, TILE + 1);
        if (tile.type === 'grass' && tile.shade > 0.72) {
          ctx.fillStyle = 'rgba(0,0,0,0.12)';
          ctx.fillRect(x + 8, y + 10, 3, 12);
          ctx.fillRect(x + 16, y + 8, 3, 14);
          ctx.fillRect(x + 24, y + 12, 3, 10);
        }
      }
    }
  }

  function drawNode(state, cam, node, time) {
    const x = node.x - cam.x;
    const y = node.y - cam.y;
    const sway = Math.sin(time * 1.4 + node.wobble) * 2;
    if (node.kind === 'tree') {
      ctx.fillStyle = '#6b4a2b';
      ctx.fillRect(x - 4, y - 6, 8, 22);
      ctx.fillStyle = '#2f6b2a';
      ctx.beginPath(); ctx.arc(x + sway, y - 16, 22, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3a7d33';
      ctx.beginPath(); ctx.arc(x - 8 + sway, y - 8, 14, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 9 + sway, y - 10, 13, 0, Math.PI * 2); ctx.fill();
    } else if (node.kind === 'rock') {
      ctx.fillStyle = '#8d8d94';
      ctx.beginPath();
      ctx.moveTo(x - 18, y + 10); ctx.lineTo(x - 12, y - 12); ctx.lineTo(x + 6, y - 16);
      ctx.lineTo(x + 18, y + 2); ctx.lineTo(x + 12, y + 12); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#a9a9b0';
      ctx.beginPath();
      ctx.moveTo(x - 12, y - 12); ctx.lineTo(x + 6, y - 16); ctx.lineTo(x + 10, y - 4); ctx.lineTo(x - 4, y - 2);
      ctx.closePath(); ctx.fill();
    } else if (node.kind === 'bush') {
      ctx.fillStyle = '#2f6b2a';
      ctx.beginPath(); ctx.arc(x, y, 18, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3a7d33';
      ctx.beginPath(); ctx.arc(x - 9, y + 4, 11, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 10, y + 3, 11, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d23c3c';
      for (const [dx, dy] of [[-6, -4], [5, -6], [0, 5], [9, 6], [-10, 5]]) {
        ctx.beginPath(); ctx.arc(x + dx, y + dy, 3.5, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      ctx.strokeStyle = '#7fae56';
      ctx.lineWidth = 2;
      for (const [dx, h] of [[-8, 14], [0, 18], [8, 13]]) {
        ctx.beginPath(); ctx.moveTo(x + dx, y + 8); ctx.lineTo(x + dx + 2, y + 8 - h); ctx.stroke();
      }
    }
    if (node.amount < 3 && node.kind !== 'grass') {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${node.amount}`, x, y - 34);
    }
  }

  function drawBuild(state, cam, build, time) {
    const x = build.x - cam.x;
    const y = build.y - cam.y;
    if (build.kind === 'campfire') {
      ctx.fillStyle = '#7a7a80';
      ctx.beginPath(); ctx.arc(x, y + 6, 16, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#5d5d63';
      ctx.beginPath(); ctx.arc(x, y + 6, 11, 0, Math.PI * 2); ctx.fill();
      const flicker = Math.sin(time * 9) * 3 + Math.sin(time * 23) * 2;
      const flame = 16 + flicker;
      const grad = ctx.createRadialGradient(x, y - 6, 2, x, y - 6, 26);
      grad.addColorStop(0, '#ffe08a');
      grad.addColorStop(0.5, '#ff9a3c');
      grad.addColorStop(1, 'rgba(255,80,20,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(x, y - 6, 26, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ff7a2a';
      ctx.beginPath();
      ctx.moveTo(x - 7, y + 2);
      ctx.quadraticCurveTo(x - 8, y - flame, x, y - flame - 6);
      ctx.quadraticCurveTo(x + 8, y - flame, x + 7, y + 2);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd23c';
      ctx.beginPath();
      ctx.moveTo(x - 4, y + 2);
      ctx.quadraticCurveTo(x - 4, y - flame * 0.55, x, y - flame * 0.7);
      ctx.quadraticCurveTo(x + 4, y - flame * 0.55, x + 4, y + 2);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#8a5a2b';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x - 12, y + 8); ctx.lineTo(x + 12, y + 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + 12, y + 8); ctx.lineTo(x - 12, y + 2); ctx.stroke();
    } else if (build.kind === 'shelter') {
      ctx.fillStyle = '#a8763e';
      ctx.beginPath();
      ctx.moveTo(x - 26, y + 14); ctx.lineTo(x, y - 22); ctx.lineTo(x + 26, y + 14);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#8a5f30';
      ctx.beginPath();
      ctx.moveTo(x - 10, y + 14); ctx.lineTo(x, y - 8); ctx.lineTo(x + 10, y + 14);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#5d3f1e';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x, y - 22); ctx.lineTo(x, y + 14); ctx.stroke();
    } else {
      ctx.fillStyle = '#c9a86a';
      for (const dx of [-14, 0, 14]) {
        ctx.beginPath();
        ctx.moveTo(x + dx - 5, y + 12); ctx.lineTo(x + dx, y - 14); ctx.lineTo(x + dx + 5, y + 12);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#8a6d3b';
      ctx.fillRect(x - 18, y + 10, 36, 4);
    }
  }

  function drawWolf(state, cam, wolf, time) {
    const x = wolf.x - cam.x;
    const y = wolf.y - cam.y;
    const bob = Math.sin(time * 8 + wolf.x) * 2;
    ctx.fillStyle = wolf.flashT > 0 ? '#e8e8e8' : '#3c3f4a';
    ctx.beginPath(); ctx.ellipse(x, y + bob, 20, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 18, y - 6 + bob, 9, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + 13, y - 12 + bob); ctx.lineTo(x + 16, y - 22 + bob); ctx.lineTo(x + 20, y - 12 + bob);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + 21, y - 12 + bob); ctx.lineTo(x + 24, y - 22 + bob); ctx.lineTo(x + 27, y - 11 + bob);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ff5a3c';
    ctx.beginPath(); ctx.arc(x + 21, y - 7 + bob, 2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3c3f4a';
    ctx.lineWidth = 3;
    for (const [dx, dy] of [[-14, 8], [-6, 10], [8, 10], [14, 8]]) {
      ctx.beginPath(); ctx.moveTo(x + dx, y + dy + bob); ctx.lineTo(x + dx, y + dy + 8 + bob); ctx.stroke();
    }
    if (wolf.hp < 3) {
      ctx.fillStyle = '#111';
      ctx.fillRect(x - 14, y - 32, 28, 4);
      ctx.fillStyle = '#e33';
      ctx.fillRect(x - 14, y - 32, 28 * (wolf.hp / 3), 4);
    }
  }

  function drawPlayer(state, cam, time) {
    const p = state.player;
    const x = p.x - cam.x;
    const y = p.y - cam.y;
    const hurt = state.time - p.lastHurtT < 0.25;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(0, 12, 14, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = hurt ? '#ff6b5e' : '#3f7d3a';
    ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8b98a';
    ctx.beginPath(); ctx.arc(0, -2, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5a3a1e';
    ctx.beginPath(); ctx.arc(0, -6, 10, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#222';
    ctx.beginPath(); ctx.arc(-4, -3, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(4, -3, 1.8, 0, Math.PI * 2); ctx.fill();
    // Axe, held toward where the player faces.
    ctx.rotate(p.face);
    ctx.strokeStyle = '#8a5a2b';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(10, 6); ctx.lineTo(26, 6); ctx.stroke();
    ctx.fillStyle = '#c7ccd6';
    ctx.beginPath(); ctx.moveTo(26, 0); ctx.lineTo(34, 6); ctx.lineTo(26, 12); ctx.closePath(); ctx.fill();
    ctx.restore();
    if (p.swingT > 0) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(p.swingAngle);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 58, -0.9, 0.9);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    // Gathering progress ring over the player.
    if (state.gather) {
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(x, y, 24, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#ffd23c';
      ctx.beginPath(); ctx.arc(x, y, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * state.gather.progress); ctx.stroke();
    }
  }

  function drawNight(state) {
    const alpha = state.nightAlphaValue ?? 0;
    if (alpha <= 0.01) return;
    const cam = camera(state);
    lctx.clearRect(0, 0, VIEW_W, VIEW_H);
    lctx.fillStyle = `rgba(6,10,34,${0.62 * alpha})`;
    lctx.fillRect(0, 0, VIEW_W, VIEW_H);
    lctx.globalCompositeOperation = 'destination-out';
    for (const build of state.builds) {
      if (build.kind !== 'campfire') continue;
      const x = build.x - cam.x;
      const y = build.y - cam.y;
      const grad = lctx.createRadialGradient(x, y, 10, x, y, CAMPFIRE_LIGHT);
      grad.addColorStop(0, 'rgba(0,0,0,0.95)');
      grad.addColorStop(0.6, 'rgba(0,0,0,0.55)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = grad;
      lctx.beginPath(); lctx.arc(x, y, CAMPFIRE_LIGHT, 0, Math.PI * 2); lctx.fill();
    }
    const p = state.player;
    const px = p.x - cam.x;
    const py = p.y - cam.y;
    const pgrad = lctx.createRadialGradient(px, py, 5, px, py, 90);
    pgrad.addColorStop(0, 'rgba(0,0,0,0.5)');
    pgrad.addColorStop(1, 'rgba(0,0,0,0)');
    lctx.fillStyle = pgrad;
    lctx.beginPath(); lctx.arc(px, py, 90, 0, Math.PI * 2); lctx.fill();
    lctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(light, 0, 0, VIEW_W, VIEW_H);
  }

  function drawHud(state, ui) {
    const p = state.player;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    roundRect(ctx, 12, 10, 330, 86, 10);
    ctx.fill();
    bar(ctx, 24, 20, 200, 16, p.hp / 100, '#e33f2e', `HP ${Math.ceil(p.hp)}`);
    bar(ctx, 24, 44, 200, 16, p.hunger / 100, '#e8a13c', `Food ${Math.ceil(p.hunger)}`);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`Day ${state.day}  •  Score ${state.score}`, 24, 78);
    // Day clock: a sun/moon dial at the top right.
    const cx = VIEW_W - 46;
    const cy = 40;
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath(); ctx.arc(cx, cy, 26, 0, Math.PI * 2); ctx.fill();
    const p01 = state.phaseValue ?? 0;
    const angle = -Math.PI / 2 + p01 * Math.PI * 2;
    const isNightNow = p01 >= DAY_FRACTION;
    ctx.fillStyle = isNightNow ? '#dfe6ff' : '#ffd23c';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(angle) * 15, cy + Math.sin(angle) * 15, isNightNow ? 7 : 9, 0, Math.PI * 2);
    ctx.fill();
    if (isNightNow) {
      ctx.fillStyle = 'rgba(6,10,34,0.9)';
      ctx.beginPath(); ctx.arc(cx + Math.cos(angle) * 15 + 3, cy + Math.sin(angle) * 15 - 2, 6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(isNightNow ? 'NIGHT' : 'DAY', cx, cy + 40);
    // Inventory chips, bottom left.
    const inv = state.inv;
    const items = [
      ['🪵 Wood', inv.wood],
      ['🪨 Stone', inv.stone],
      ['🫐 Berry', inv.berry],
      ['🌾 Fiber', inv.fiber],
    ];
    let ix = 12;
    ctx.font = 'bold 14px system-ui, sans-serif';
    for (const [label, count] of items) {
      const w = ctx.measureText(`${label} ${count}`).width + 18;
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      roundRect(ctx, ix, VIEW_H - 44, w, 32, 8);
      ctx.fill();
      ctx.fillStyle = count > 0 ? '#fff' : 'rgba(255,255,255,0.45)';
      ctx.textAlign = 'left';
      ctx.fillText(`${label} ${count}`, ix + 9, VIEW_H - 28);
      ix += w + 8;
    }
    // Build menu, bottom right.
    if (ui.buildMenu) {
      const lines = [
        'B — Build:  [1] Campfire  5 wood + 3 stone',
        '              [2] Shelter    8 wood + 4 fiber',
        '              [3] Spike trap 4 wood + 2 stone',
      ];
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      roundRect(ctx, VIEW_W - 392, VIEW_H - 118, 380, 106, 10);
      ctx.fill();
      ctx.fillStyle = '#ffd23c';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'left';
      lines.forEach((line, i) => ctx.fillText(line, VIEW_W - 380, VIEW_H - 96 + i * 26));
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      roundRect(ctx, VIEW_W - 262, VIEW_H - 44, 250, 32, 8);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '13px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('WASD move · E gather · Q eat · B build', VIEW_W - 252, VIEW_H - 28);
    }
    // Transient messages, centre top.
    ctx.textAlign = 'center';
    ctx.font = 'bold 15px system-ui, sans-serif';
    state.messages.forEach((message, i) => {
      ctx.fillStyle = `rgba(255,255,255,${Math.max(0, 1 - message.t / 4)})`;
      ctx.fillText(message.text, VIEW_W / 2, 118 + i * 22);
    });
    // Nearest gatherable hint.
    if (state.gatherHint) {
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.fillText(state.gatherHint, VIEW_W / 2, VIEW_H - 60);
    }
    ctx.restore();
  }

  function overlay(title, lines, footnote) {
    ctx.save();
    ctx.fillStyle = 'rgba(4,8,20,0.72)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.fillStyle = '#ffd23c';
    ctx.font = 'bold 54px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, VIEW_W / 2, VIEW_H / 2 - 90);
    ctx.fillStyle = '#fff';
    ctx.font = '20px system-ui, sans-serif';
    lines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, VIEW_H / 2 - 30 + i * 32));
    if (footnote) {
      ctx.fillStyle = '#ffd23c';
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.fillText(footnote, VIEW_W / 2, VIEW_H / 2 + 120);
    }
    ctx.restore();
  }

  function draw(state, screen, best, ui) {
    const scaleX = canvas.width / VIEW_W;
    const scaleY = canvas.height / VIEW_H;
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    const cam = camera(state);
    ctx.fillStyle = '#2e6f8e';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    drawTiles(state, cam);
    // Gather range ring around the player.
    if (screen === SCREEN_PLAY && state.gather) {
      ctx.strokeStyle = 'rgba(255,210,60,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(state.player.x - cam.x, state.player.y - cam.y, GATHER_RANGE, 0, Math.PI * 2); ctx.stroke();
    }
    const sorted = [
      ...state.nodes.map((n) => ({ y: n.y, draw: () => drawNode(state, cam, n, state.time) })),
      ...state.builds.map((b) => ({ y: b.y, draw: () => drawBuild(state, cam, b, state.time) })),
      ...state.wolves.map((w) => ({ y: w.y, draw: () => drawWolf(state, cam, w, state.time) })),
      { y: state.player.y, draw: () => drawPlayer(state, cam, state.time) },
    ].sort((a, b) => a.y - b.y);
    for (const item of sorted) item.draw();
    drawNight(state);
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) drawHud(state, ui);
    if (screen === SCREEN_TITLE) {
      overlay('EMBER ISLE', [
        'You wash up on a wild island. Survive 5 days.',
        'Gather wood, stone, berries and fiber. Build a campfire',
        'before nightfall — the wolves come out after dark.',
        `Best so far: ${best} day${best === 1 ? '' : 's'} survived.`,
      ], 'Press Space or click to begin');
    } else if (screen === SCREEN_PAUSED) {
      overlay('PAUSED', ['The island waits for no one. Well — right now it does.'], 'Press P to keep surviving');
    } else if (screen === SCREEN_OVER) {
      overlay(state.won ? 'YOU SURVIVED!' : 'THE ISLE CLAIMS YOU', [
        state.overReason,
        `Days survived: ${state.day - (state.won ? 1 : 0)}   •   Wolves driven off: ${state.kills}`,
        `Gathered: ${state.gathered}   •   Built: ${state.builtCount}   •   Score: ${state.score}`,
        `Best: ${best} day${best === 1 ? '' : 's'}.`,
      ], 'Press Space to try again');
    }
  }

  return { draw };
}
