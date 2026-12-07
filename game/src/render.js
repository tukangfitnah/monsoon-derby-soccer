// Drawing only: the world's state and the current screen in, pixels out. The
// 1280x720 field is scaled to fit the window and centred. The static pitch —
// grass stripes, chalk lines, goals, stands and floodlight glow — is painted once
// onto an offscreen canvas; each frame adds the jumping crowd, players, ball,
// particles, rain and the HUD. Text that holds a number is rebuilt only when the
// number changes, so a frame allocates nothing.

import { CENTRE, FIELD, FONT, FONT_MONO, GOAL, PALETTE, PITCH, TEAMS } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_HALFTIME = 'halftime';
export const SCREEN_OVER = 'over';

const CROWD_COUNT = 520;
const KEEPER_KIT = { home: '#ffc53d', away: '#b388ff' };

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas, random) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const scoreLabel = cachedLabel('');
  const clockLabel = cachedLabel('');
  const coinsLabel = cachedLabel('');
  const comboLabel = cachedLabel('');

  // ---- static pitch layer, painted once -------------------------------------
  const staticLayer = document.createElement('canvas');
  staticLayer.width = FIELD.width;
  staticLayer.height = FIELD.height;
  const layer = staticLayer.getContext('2d');

  function paintStaticLayer() {
    layer.fillStyle = PALETTE.backdrop;
    layer.fillRect(0, 0, FIELD.width, FIELD.height);
    // Stands: dark bands top and bottom with row shading.
    layer.fillStyle = PALETTE.standTop;
    layer.fillRect(0, 0, FIELD.width, PITCH.y - 8);
    layer.fillStyle = PALETTE.standBottom;
    layer.fillRect(0, PITCH.y + PITCH.h + 8, FIELD.width, FIELD.height - PITCH.y - PITCH.h - 8);
    layer.fillStyle = 'rgba(255,255,255,0.04)';
    for (let row = 0; row < 4; row += 1) {
      layer.fillRect(0, 12 + row * 18, FIELD.width, 2);
      layer.fillRect(0, FIELD.height - 14 - row * 18, FIELD.width, 2);
    }
    // Grass: mowed stripes, then a wet sheen.
    for (let stripe = 0; stripe < 12; stripe += 1) {
      layer.fillStyle = stripe % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
      layer.fillRect(PITCH.x + stripe * (PITCH.w / 12), PITCH.y, PITCH.w / 12 + 1, PITCH.h);
    }
    layer.fillStyle = 'rgba(20,60,35,0.18)';
    layer.fillRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
    // Chalk lines.
    layer.strokeStyle = PALETTE.line;
    layer.lineWidth = 3;
    layer.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
    layer.beginPath();
    layer.moveTo(CENTRE.x, PITCH.y);
    layer.lineTo(CENTRE.x, PITCH.y + PITCH.h);
    layer.stroke();
    layer.beginPath();
    layer.arc(CENTRE.x, CENTRE.y, 78, 0, Math.PI * 2);
    layer.stroke();
    layer.fillStyle = PALETTE.line;
    layer.beginPath();
    layer.arc(CENTRE.x, CENTRE.y, 5, 0, Math.PI * 2);
    layer.fill();
    // Penalty boxes and six-yard boxes, both ends.
    for (const side of [0, 1]) {
      const x0 = side === 0 ? PITCH.x : PITCH.x + PITCH.w;
      const dir = side === 0 ? 1 : -1;
      layer.strokeRect(Math.min(x0, x0 + dir * 168), CENTRE.y - 132, 168, 264);
      layer.strokeRect(Math.min(x0, x0 + dir * 72), CENTRE.y - 82, 72, 164);
      layer.beginPath();
      layer.arc(x0 + dir * 118, CENTRE.y, 4, 0, Math.PI * 2);
      layer.fill();
      // Corner arcs.
      for (const cy of [PITCH.y, PITCH.y + PITCH.h]) {
        layer.beginPath();
        layer.arc(x0, cy, 14, 0, Math.PI * 2);
        layer.stroke();
      }
    }
    // Goals: frame posts and a net that hangs outside the pitch.
    for (const side of [0, 1]) {
      const x0 = side === 0 ? PITCH.x : PITCH.x + PITCH.w;
      const dir = side === 0 ? -1 : 1;
      layer.fillStyle = 'rgba(255,255,255,0.10)';
      layer.fillRect(Math.min(x0, x0 + dir * GOAL.depth), CENTRE.y - GOAL.halfMouth, GOAL.depth, GOAL.halfMouth * 2);
      layer.strokeStyle = PALETTE.goalNet;
      layer.lineWidth = 1;
      for (let i = 0; i <= 6; i += 1) {
        const gx = x0 + dir * (GOAL.depth * i / 6);
        layer.beginPath();
        layer.moveTo(gx, CENTRE.y - GOAL.halfMouth);
        layer.lineTo(gx, CENTRE.y + GOAL.halfMouth);
        layer.stroke();
      }
      for (let i = 0; i <= 5; i += 1) {
        const gy = CENTRE.y - GOAL.halfMouth + (GOAL.halfMouth * 2 * i / 5);
        layer.beginPath();
        layer.moveTo(x0, gy);
        layer.lineTo(x0 + dir * GOAL.depth, gy);
        layer.stroke();
      }
      layer.fillStyle = '#f4f7f2';
      layer.beginPath();
      layer.arc(x0, CENTRE.y - GOAL.halfMouth, 6, 0, Math.PI * 2);
      layer.arc(x0, CENTRE.y + GOAL.halfMouth, 6, 0, Math.PI * 2);
      layer.fill();
    }
    // Floodlight glow: warm amber pools from the four corners.
    for (const [gx, gy] of [[0, 0], [FIELD.width, 0], [0, FIELD.height], [FIELD.width, FIELD.height]]) {
      const glow = layer.createRadialGradient(gx, gy, 40, gx, gy, 620);
      glow.addColorStop(0, 'rgba(255,197,61,0.14)');
      glow.addColorStop(1, 'rgba(255,197,61,0)');
      layer.fillStyle = glow;
      layer.fillRect(0, 0, FIELD.width, FIELD.height);
    }
  }

  // ---- crowd: fixed seats, colours and phases; they jump with excitement -----
  const crowd = [];
  for (let i = 0; i < CROWD_COUNT; i += 1) {
    const top = random() < 0.5;
    crowd.push({
      x: 14 + random() * (FIELD.width - 28),
      y: top ? 10 + random() * (PITCH.y - 26) : PITCH.y + PITCH.h + 22 + random() * (FIELD.height - PITCH.y - PITCH.h - 36),
      color: ['#e8e4d8', '#c9d6e2', '#f0b429', '#7fb069', '#e07856', '#8fa8bf'][Math.floor(random() * 6)],
      phase: random() * Math.PI * 2,
      size: 3 + random() * 2.5,
    });
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, mono, weight) {
    const key = `${size}|${mono ? 'm' : ''}|${weight || ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight || 400} ${size}px ${mono ? FONT_MONO : FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function drawCrowd(time, excitement) {
    for (const fan of crowd) {
      const jump = excitement > 0 ? Math.abs(Math.sin(time * 9 + fan.phase)) * 11 * excitement : 0;
      context.fillStyle = fan.color;
      context.beginPath();
      context.arc(fan.x, fan.y - jump, fan.size, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawPlayer(player, isControlled, time) {
    const team = TEAMS[player.team];
    const kit = player.role === 'Keeper' ? KEEPER_KIT[player.team] : team.kit;
    // Shadow.
    context.fillStyle = 'rgba(0,0,0,0.35)';
    context.beginPath();
    context.ellipse(player.x, player.y + 11, 13, 5, 0, 0, Math.PI * 2);
    context.fill();
    // Controlled ring.
    if (isControlled) {
      context.strokeStyle = PALETTE.amber;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(player.x, player.y, 19, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = PALETTE.amber;
      context.beginPath();
      context.moveTo(player.x, player.y - 30);
      context.lineTo(player.x - 6, player.y - 40);
      context.lineTo(player.x + 6, player.y - 40);
      context.closePath();
      context.fill();
    }
    // Body: dark outline first so the kit reads on the grass, then the kit
    // circle, a trim ring and a facing tick.
    context.strokeStyle = 'rgba(6,12,8,0.6)';
    context.lineWidth = 3;
    context.beginPath();
    context.arc(player.x, player.y, player.radius + 2, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = kit;
    context.beginPath();
    context.arc(player.x, player.y, player.radius, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = team.trim;
    context.lineWidth = 2.5;
    context.beginPath();
    context.arc(player.x, player.y, player.radius - 1.5, 0, Math.PI * 2);
    context.stroke();
    context.strokeStyle = 'rgba(0,0,0,0.45)';
    context.lineWidth = 2.5;
    context.beginPath();
    context.moveTo(player.x, player.y);
    context.lineTo(player.x + player.facingX * 11, player.y + player.facingY * 11);
    context.stroke();
    if (player.flash > 0) {
      context.fillStyle = `rgba(255,255,255,${(player.flash * 1.6).toFixed(2)})`;
      context.beginPath();
      context.arc(player.x, player.y, player.radius, 0, Math.PI * 2);
      context.fill();
    }
    // Label: name above, stamina bar for opponents, role tag for the presser kind.
    // A dark pill sits behind an opponent's label so it reads over the grass.
    const labelY = player.y - 24;
    context.textBaseline = 'alphabetic';
    if (player.team === 'away') {
      context.font = `600 12px ${FONT}`;
      const nameW = context.measureText(player.name).width;
      context.fillStyle = 'rgba(8,13,22,0.72)';
      context.fillRect(player.x - nameW / 2 - 5, labelY - 17, nameW + 10, 15);
      text(player.name, player.x, labelY - 6, 12, '#ffd9d0', 'center', false, 600);
      const barW = 34;
      context.fillStyle = 'rgba(0,0,0,0.5)';
      context.fillRect(player.x - barW / 2, labelY - 3, barW, 4);
      context.fillStyle = player.stamina > 30 ? '#ffb199' : PALETTE.red;
      context.fillRect(player.x - barW / 2, labelY - 3, barW * (player.stamina / 100), 4);
      text(player.role, player.x, labelY + 30, 10, 'rgba(255,217,208,0.75)', 'center');
    } else {
      text(player.name, player.x, labelY - 2, 11, 'rgba(232,255,243,0.85)', 'center', false, 600);
    }
  }

  function drawBall(ball, time) {
    const lift = ball.z || 0;
    context.fillStyle = 'rgba(0,0,0,0.4)';
    context.beginPath();
    context.ellipse(ball.x, ball.y + 6, 8, 3.5, 0, 0, Math.PI * 2);
    context.fill();
    const scale = 1 + lift / 160;
    const by = ball.y - lift;
    context.fillStyle = '#f4f7f2';
    context.beginPath();
    context.arc(ball.x, by, ball.radius * scale, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#20242a';
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(ball.x, by, ball.radius * scale, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = '#20242a';
    context.beginPath();
    context.arc(ball.x, by, 2.6 * scale, 0, Math.PI * 2);
    context.fill();
    for (let i = 0; i < 5; i += 1) {
      const angle = (i / 5) * Math.PI * 2 + time * 0.4;
      context.beginPath();
      context.arc(ball.x + Math.cos(angle) * 5 * scale, by + Math.sin(angle) * 5 * scale, 1.4 * scale, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawHud(state, clockText) {
    // Top bar over the north stand.
    context.fillStyle = 'rgba(8,13,22,0.88)';
    context.fillRect(0, 0, FIELD.width, 62);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(0, 62, FIELD.width, 2);
    // Score, centred: BAN 2 — 1 COR, clock beneath it.
    const score = `${TEAMS.home.short} ${state.score.home} — ${state.score.away} ${TEAMS.away.short}`;
    text(scoreLabel(score), FIELD.width / 2, 30, 26, PALETTE.text, 'center', true, 700);
    const half = state.half === 1 ? '1st HALF' : '2nd HALF';
    const clock = state.phase === 'fulltime' ? `FT  ${clockText}` : `${clockText}  ${half}`;
    text(clockLabel(clock), FIELD.width / 2, 54, 15, PALETTE.amber, 'center', true, 600);
    // Left: coins and combo.
    text(coinsLabel(`Coins ${state.coins}`), 24, 30, 20, PALETTE.amber, 'left', true, 700);
    const combo = state.combo > 1 ? `Combo x${state.combo}` : 'Combo —';
    text(comboLabel(combo), 24, 52, 13, state.combo > 1 ? '#8be0a8' : PALETTE.muted, 'left', true, 600);
    // Right: fouls and cards on row one; the controlled player's stamina group
    // (name, bar, label) right-aligned on row two.
    text(`Fouls ${state.fouls.home}  Cards ${state.cards.home}`, FIELD.width - 24, 30, 14, PALETTE.muted, 'right', false, 600);
    const controlled = state.controlled;
    context.font = `600 13px ${FONT}`;
    const nameW = context.measureText(controlled.name).width;
    const barW = 120;
    const groupW = nameW + 10 + barW + 10 + 52;
    const groupX = FIELD.width - 24 - groupW;
    text(controlled.name, groupX, 46, 13, PALETTE.text, 'left', false, 600);
    context.fillStyle = 'rgba(255,255,255,0.16)';
    context.fillRect(groupX + nameW + 10, 38, barW, 9);
    context.fillStyle = controlled.stamina > 30 ? '#8be0a8' : PALETTE.red;
    context.fillRect(groupX + nameW + 10, 38, barW * (controlled.stamina / 100), 9);
    text('Stamina', groupX + nameW + 10 + barW + 10, 46, 13, PALETTE.muted, 'left', false, 600);
  }

  function drawToast(message) {
    if (!message) return;
    context.textBaseline = 'alphabetic';
    context.font = `600 17px ${FONT}`;
    const width = context.measureText(message).width + 36;
    context.fillStyle = 'rgba(8,13,22,0.85)';
    context.fillRect((FIELD.width - width) / 2, 74, width, 34);
    context.strokeStyle = PALETTE.panelEdge;
    context.strokeRect((FIELD.width - width) / 2, 74, width, 34);
    text(message, FIELD.width / 2, 98, 17, PALETTE.text, 'center', false, 600);
  }

  function drawGoalBanner(banner) {
    const progress = 1 - banner.timer / 2.6;
    const scale = progress < 0.12 ? 0.7 + (progress / 0.12) * 0.3 : 1;
    context.save();
    context.translate(FIELD.width / 2, 300);
    context.scale(scale, scale);
    context.fillStyle = 'rgba(8,13,22,0.82)';
    context.fillRect(-330, -58, 660, 116);
    context.strokeStyle = PALETTE.amber;
    context.lineWidth = 3;
    context.strokeRect(-330, -58, 660, 116);
    text('GOAL!', 0, 6, 64, PALETTE.amber, 'center', false, 800);
    text(banner.team === 'home' ? 'Banyan Rovers score in the rain' : 'Coral Strikers score in the rain', 0, 44, 19, PALETTE.text, 'center');
    context.restore();
  }

  function drawPanel(title, lines, prompt, accent) {
    const width = 720;
    const height = 150 + lines.length * 32;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = accent || PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 62, 44, PALETTE.text, 'center', false, 800);
    lines.forEach((line, index) => {
      text(line.text, FIELD.width / 2, y + 108 + index * 32, line.size || 19, line.color || PALETTE.muted, 'center', false, line.weight || 400);
    });
    text(prompt, FIELD.width / 2, y + height - 26, 20, PALETTE.amber, 'center', false, 600);
  }

  function drawShop(state, upgradeCost) {
    const levelMark = (level) => 'I'.repeat(level) + '·'.repeat(3 - level);
    const items = [
      { key: '1', label: 'Power Shot', cost: upgradeCost('powerShot'), level: state.upgrades.powerShot, desc: '+15% shot speed per level' },
      { key: '2', label: 'Sprint Boots', cost: upgradeCost('sprintBoots'), level: state.upgrades.sprintBoots, desc: '+6% sprint speed per level' },
      { key: '3', label: 'Iron Lungs', cost: upgradeCost('ironLungs'), level: state.upgrades.ironLungs, desc: '+30% stamina recovery per level' },
      { key: '4', label: 'Energy Drink', cost: 5, level: 0, desc: `Refills all stamina (own ${state.upgrades.drinks})` },
    ];
    const x = (FIELD.width - 640) / 2;
    const y = 470;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, 640, 168);
    context.strokeStyle = PALETTE.panelEdge;
    context.strokeRect(x, y, 640, 168);
    text(`Team shop — Coins ${state.coins}  (press 1–4 to buy, E drinks in play)`, FIELD.width / 2, y + 30, 17, PALETTE.amber, 'center', false, 700);
    items.forEach((item, index) => {
      const rowY = y + 62 + index * 26;
      const maxed = item.key !== '4' && item.level >= 3;
      const status = maxed ? 'MAX' : `${item.cost} coins`;
      text(`[${item.key}] ${item.label} ${item.key === '4' ? '' : levelMark(item.level)} — ${item.desc}`, x + 24, rowY, 16, maxed ? PALETTE.muted : PALETTE.text, 'left');
      text(status, x + 616, rowY, 15, maxed ? '#8be0a8' : PALETTE.amber, 'right', true, 600);
    });
  }

  function drawTitle(state, best) {
    drawPanel('MONSOON DERBY', [
      { text: 'Banyan Rovers vs Coral Strikers — 5-a-side in the rain', size: 19, color: PALETTE.text },
      { text: 'Move WASD / arrows · Shoot Space or left click · Pass X or right click', size: 17 },
      { text: 'Tackle C · Sprint Shift · Pause P · Shop on pause · Drink E', size: 17 },
      { text: 'Passes, tackles and goals earn Crowd Coins — spend them in the shop', size: 17 },
      { text: best, size: 17, color: PALETTE.amber },
    ], 'Press Enter or click to kick off', PALETTE.amber);
  }

  function drawFulltime(state, best, result) {
    const home = state.stats.home;
    const away = state.stats.away;
    drawPanel(`Full-time  ${state.score.home} — ${state.score.away}`, [
      { text: result, size: 22, color: PALETTE.amber, weight: 700 },
      { text: `Shots ${home.shots} (on target ${home.onTarget}) · Passes ${home.completed}/${home.passes} · Tackles ${home.tackles}`, size: 18, color: PALETTE.text },
      { text: `Coral: shots ${away.shots} · saves ${away.saves} · fouls ${away.fouls}`, size: 17 },
      { text: `Crowd Coins earned ${state.coins} · Best combo x${state.comboBest}`, size: 17 },
      { text: best, size: 17, color: PALETTE.amber },
    ], 'Press R to play again', PALETTE.amber);
  }

  /** Paint one frame. `view` carries the screen, clock text, shake and extras. */
  function draw(state, view) {
    const time = view.time;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    const shakeX = view.shake ? view.shake.x : 0;
    const shakeY = view.shake ? view.shake.y : 0;
    context.save();
    context.translate(shakeX, shakeY);
    context.drawImage(staticLayer, 0, 0);
    const excitement = Math.max(state.celebration > 0 ? 1 : 0, state.shotClock < 0.6 ? 0.4 : 0);
    drawCrowd(time, excitement);
    for (const player of state.players) {
      drawPlayer(player, player === state.controlled, time);
    }
    drawBall(state.ball, time);
    view.particles.drawEffects(context);
    view.particles.drawRain(context);
    context.restore();
    drawHud(state, view.clock);
    drawToast(state.phase === 'play' || state.phase === 'kickoff' || state.phase === 'deadball' ? state.message : '');
    if (state.goalBanner) drawGoalBanner(state.goalBanner);
    if (view.screen === SCREEN_TITLE) drawTitle(state, view.best);
    else if (view.screen === SCREEN_PAUSED) {
      drawPanel('Paused', [
        { text: 'The rain keeps falling. The crowd keeps waiting.', size: 18 },
        { text: 'Move WASD · Shoot Space · Pass X · Tackle C · Sprint Shift', size: 17 },
      ], 'Press P to resume', PALETTE.panelEdge);
      drawShop(state, view.upgradeCost);
    } else if (view.screen === SCREEN_HALFTIME) {
      drawPanel(`Half-time  ${state.score.home} — ${state.score.away}`, [
        { text: 'Catch your breath. Spend your Crowd Coins below.', size: 18, color: PALETTE.text },
        { text: `Shots ${state.stats.home.shots} · Completed passes ${state.stats.home.completed} · Tackles ${state.stats.home.tackles}`, size: 17 },
      ], 'Press Enter for the second half', PALETTE.amber);
      drawShop(state, view.upgradeCost);
    } else if (view.screen === SCREEN_OVER) {
      drawFulltime(state, view.best, view.result);
    }
    // Bottom hint strip during play: controls centred, upgrades right.
    if (view.screen === SCREEN_PLAY) {
      text('WASD move · Space shoot · X pass · C tackle · Shift sprint · P pause', FIELD.width / 2, FIELD.height - 12, 13, 'rgba(244,247,242,0.55)', 'center');
      const owned = [];
      if (state.upgrades.powerShot > 0) owned.push(`Power Shot ${'I'.repeat(state.upgrades.powerShot)}`);
      if (state.upgrades.sprintBoots > 0) owned.push(`Sprint Boots ${'I'.repeat(state.upgrades.sprintBoots)}`);
      if (state.upgrades.ironLungs > 0) owned.push(`Iron Lungs ${'I'.repeat(state.upgrades.ironLungs)}`);
      if (state.upgrades.drinks > 0) owned.push(`Drink x${state.upgrades.drinks}`);
      text(owned.length > 0 ? `Upgrades: ${owned.join(' · ')} — P for shop` : 'No upgrades yet — P for shop', FIELD.width - 16, FIELD.height - 12, 13, 'rgba(255,197,61,0.75)', 'right');
    }
  }

  paintStaticLayer();
  resize();
  window.addEventListener('resize', resize);
  return {
    draw,
    /** Logical-field point for a client pixel (mouse aim). */
    toField(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const px = (clientX - rect.left) * (canvas.width / rect.width);
      const py = (clientY - rect.top) * (canvas.height / rect.height);
      return {
        x: (px - view.x) / view.scale,
        y: (py - view.y) / view.scale,
      };
    },
  };
}
