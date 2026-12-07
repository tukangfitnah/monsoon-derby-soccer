// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), particles and shake
// run on real time, and the renderer paints what is there. The game moves between
// five screens: title, play, paused, half-time and full-time.
//
// ?seed=N fixes the match. ?shot=title|play|goal|fulltime (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.

import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  createWorld,
  EVENT_COIN, EVENT_FOUL, EVENT_FULLTIME, EVENT_GOAL_AWAY, EVENT_GOAL_HOME,
  EVENT_HALFTIME, EVENT_PASS, EVENT_POST, EVENT_SAVE, EVENT_SHOT, EVENT_TACKLE,
  EVENT_WHISTLE,
} from './world.js';
import { ACTION_CONFIRM, ACTION_DRINK, ACTION_PASS, ACTION_PAUSE, ACTION_SHOOT, ACTION_TACKLE, createInput } from './input.js';
import { createRenderer, SCREEN_HALFTIME, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createParticles } from './particles.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped, not replayed. */
const MAX_FRAME = 0.25;
const HIT_STOP_GOAL = 0.14;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const audio = createAudio();
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas, createRandom(seed + 101));
const particles = createParticles(createRandom(seed + 202));

function readBest() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(BEST_KEY) ?? 'null');
    if (parsed && Number.isInteger(parsed.home) && Number.isInteger(parsed.away)) return parsed;
  } catch {
    // Storage can be off (private windows): the best result lasts this visit only.
  }
  return null;
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, JSON.stringify(value));
  } catch {
    // Best result is kept in memory only when storage is off.
  }
}

function bestLine(best) {
  if (!best) return 'No full-time yet — make this the first';
  return `Best result — Banyan ${best.home} — ${best.away} Coral`;
}

function runShot(name) {
  const scene = stageShot(name, world);
  // Let the rain fall and the confetti burst before the paint, so the frame
  // already holds the celebration.
  for (let index = 0; index < 90; index += 1) {
    particles.update(STEP, world.state.ball, world.state.celebration);
  }
  let painted = 0;
  function paint() {
    renderer.draw(world.state, {
      screen: scene.screen,
      clock: world.clockText(),
      time: 3.2,
      shake: { x: 0, y: 0 },
      particles,
      upgradeCost: world.upgradeCost,
      best: scene.best,
      result: '',
    });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, renderer.toField);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let time = 0;
  let trauma = 0;
  let hitStop = 0;
  let shopFlash = '';

  function announce(message) {
    status.textContent = message;
  }

  function resultLine() {
    const { home, away } = world.state.score;
    if (home > away) return 'Banyan Rovers win it in the rain';
    if (home < away) return 'Coral Strikers take this one';
    return 'Honours even after ninety minutes';
  }

  function finishMatch() {
    screen = SCREEN_OVER;
    const { home, away } = world.state.score;
    const previous = best;
    if (!previous || home > previous.home || (home === previous.home && away < previous.away)) {
      best = { home, away };
      saveBest(best);
    }
    announce(`Full-time. Banyan ${home}, Coral ${away}. ${resultLine()}.`);
  }

  function startMatch() {
    world.reset();
    accumulator = 0;
    trauma = 0;
    hitStop = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Banyan Rovers kick off.');
  }

  function react(events) {
    if (events & EVENT_GOAL_HOME) {
      audio.cheer();
      trauma = Math.min(1, trauma + 0.7);
      hitStop = HIT_STOP_GOAL;
      particles.burst(1080, 300, 60, ['#ffc53d', '#0fa968', '#f4f7f2'], 420);
      particles.floatText(1080, 280, '+10 coins', '#ffc53d');
      announce('Goal! Banyan Rovers score!');
    }
    if (events & EVENT_GOAL_AWAY) {
      audio.cheer();
      trauma = Math.min(1, trauma + 0.5);
      announce('Goal. Coral Strikers score.');
    }
    if (events & EVENT_SAVE) {
      audio.gasp();
      trauma = Math.min(1, trauma + 0.3);
      particles.floatText(world.state.ball.x, world.state.ball.y - 30, 'Saved!', '#6ec1ff');
      announce('Saved by the keeper!');
    }
    if (events & EVENT_TACKLE) {
      audio.tackle();
      announce('Tackle won.');
    }
    if (events & EVENT_FOUL) {
      audio.whistle(false);
      announce('Foul. Free kick.');
    }
    if (events & EVENT_POST) {
      audio.kick(1);
      trauma = Math.min(1, trauma + 0.25);
      announce('Off the post!');
    }
    if (events & EVENT_SHOT) audio.kick(1);
    else if (events & EVENT_PASS) audio.pass();
    if (events & EVENT_COIN) audio.coin();
    if (events & EVENT_HALFTIME) {
      audio.whistle(false);
      screen = SCREEN_HALFTIME;
      announce('Half-time.');
    }
    if (events & EVENT_FULLTIME) {
      audio.whistle(true);
      finishMatch();
    } else if (events & EVENT_WHISTLE) {
      audio.whistle(false);
    }
  }

  function buy(key) {
    const names = { 1: 'powerShot', 2: 'sprintBoots', 3: 'ironLungs', 4: 'energyDrink' };
    const upgrade = names[key];
    if (!upgrade) return;
    if (world.buyUpgrade(upgrade)) {
      audio.coin();
      shopFlash = 'Bought.';
    } else {
      shopFlash = 'Not enough coins, or already owned.';
    }
    setTimeout(() => { shopFlash = ''; }, 1200);
  }

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (event.code === 'KeyM') {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (event.code === 'Digit1' || event.code === 'Digit2' || event.code === 'Digit3' || event.code === 'Digit4') {
      if (screen === SCREEN_PAUSED || screen === SCREEN_HALFTIME) {
        buy(Number(event.code.slice(-1)));
      }
    }
  });

  function frame(now) {
    requestAnimationFrame(frame);
    const realDt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    time += realDt;
    if (hitStop > 0) hitStop -= realDt;
    trauma = Math.max(0, trauma - 1.2 * realDt);
    const shake = {
      x: trauma * trauma * 12 * Math.sin(time * 47),
      y: trauma * trauma * 9 * Math.sin(time * 39 + 1.3),
    };

    const actions = input.takeActions();
    const mouse = input.mouse();
    const usingMouseAim = input.mouseDown();
    if (actions & ACTION_CONFIRM) audio.unlock();
    if (screen === SCREEN_TITLE && (actions & ACTION_CONFIRM)) startMatch();
    else if (screen === SCREEN_OVER && (actions & ACTION_CONFIRM)) startMatch();
    else if (screen === SCREEN_HALFTIME && (actions & ACTION_CONFIRM)) {
      world.startSecondHalf();
      screen = SCREEN_PLAY;
      announce('Second half. Coral Strikers kick off.');
    } else if ((actions & ACTION_PAUSE) && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if ((actions & ACTION_PAUSE) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }

    if (screen === SCREEN_PLAY && hitStop <= 0) {
      accumulator += realDt;
      const controlled = world.state.controlled;
      let firstStep = true;
      while (accumulator >= STEP) {
        const control = {
          ...input.direction(),
          sprint: input.sprintHeld(),
          shoot: firstStep && !!(actions & ACTION_SHOOT),
          pass: firstStep && !!(actions & ACTION_PASS),
          tackle: firstStep && !!(actions & ACTION_TACKLE),
          drink: firstStep && !!(actions & ACTION_DRINK),
          aimX: usingMouseAim ? mouse.x : undefined,
          aimY: usingMouseAim ? mouse.y : undefined,
        };
        // Keyboard shots aim at the goal; mouse shots aim at the cursor.
        if ((actions & ACTION_SHOOT) && !usingMouseAim) {
          control.aimX = world.attackX(controlled.team);
          control.aimY = 360;
        }
        const events = world.step(STEP, control);
        react(events);
        firstStep = false;
        accumulator -= STEP;
        if (screen !== SCREEN_PLAY) break;
      }
    } else if (screen === SCREEN_TITLE) {
      accumulator += realDt;
      while (accumulator >= STEP) {
        world.step(STEP, { x: 0, y: 0 });
        accumulator -= STEP;
      }
      // The attract mode loops: a half or full-time behind the title restarts it.
      if (world.state.phase === 'halftime' || world.state.phase === 'fulltime') world.reset();
    } else {
      accumulator = 0;
    }

    particles.update(realDt, world.state.ball, world.state.celebration);
    renderer.draw(world.state, {
      screen,
      clock: world.clockText(),
      time,
      shake,
      particles,
      upgradeCost: world.upgradeCost,
      best: bestLine(best),
      result: screen === SCREEN_OVER ? resultLine() : '',
    });
    if (shopFlash) {
      // The shop flash is announced, not drawn: the panel already shows the shop.
      void shopFlash;
    }
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Monsoon Derby. Press Enter or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
