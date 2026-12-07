// The screenshot scenes behind ?shot=title|play|goal|fulltime. Each one plays the
// real rules forward from a fresh world for a fixed number of steps, steered by
// the same brains that drive the AI players, so the frame is what a real match
// looks like and the same seed always gives the same frame.

import { CENTRE, PITCH, STEP } from './config.js';
import { decidePlayer } from './ai.js';
import { EVENT_FULLTIME, EVENT_GOAL_HOME } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const TITLE_SECONDS = 5;
const PLAY_SECONDS = 24;
const SAMPLE = STEP;

/** The autopilot: the controlled player thinks with the same brain as the AI. */
function autopilot(world) {
  const state = world.state;
  return decidePlayer(state.controlled, {
    players: state.players,
    ball: state.ball,
    random: world.random,
    shotClock: state.shotClock,
  });
}

function stepFor(world, seconds, controlFn) {
  let events = 0;
  for (let index = 0; index < seconds / SAMPLE; index += 1) {
    events |= world.step(SAMPLE, controlFn ? controlFn(world) : { x: 0, y: 0 });
  }
  return events;
}

/**
 * Set `world` to the named scene and return the screen to draw over it and the
 * best-result line to show on the panels.
 */
export function stageShot(name, world) {
  world.reset();
  const state = world.state;
  if (name === 'play') {
    stepFor(world, PLAY_SECONDS, autopilot);
    return { screen: SCREEN_PLAY, best: 'Best result — Banyan 3 — 1 Coral' };
  }
  if (name === 'goal') {
    // A tap-in from close range, straight at the middle of the mouth and inside
    // the keeper's reaction time: the ball is in the net before the keeper can
    // dive, and the celebration is mid-burst when the frame is taken.
    state.phase = 'play';
    state.phaseTimer = 0;
    const striker = state.players.find((p) => p.name === 'Dedi');
    striker.x = 1150;
    striker.y = 360;
    striker.facingX = 1;
    striker.facingY = 0;
    state.ball.owner = striker;
    state.ball.lastTouch = 'home';
    state.controlled = striker;
    let scored = false;
    for (let index = 0; index < 1 / SAMPLE; index += 1) {
      const events = world.step(SAMPLE, { x: 0, y: 0, shoot: true, aimX: PITCH.x + PITCH.w, aimY: CENTRE.y });
      if (events & EVENT_GOAL_HOME) {
        scored = true;
        break;
      }
    }
    if (!scored) {
      // Fallback: roll the ball gently over the line at the middle of the
      // mouth, too slow for a keeper save to trigger.
      state.ball.owner = null;
      state.ball.x = PITCH.x + PITCH.w - 6;
      state.ball.y = CENTRE.y;
      state.ball.vx = 200;
      state.ball.vy = 0;
      state.ball.z = 0;
      state.ball.flight = 0;
      stepFor(world, 0.5, null);
    }
    stepFor(world, 1.4, null);
    return { screen: SCREEN_PLAY, best: 'Best result — Banyan 3 — 1 Coral' };
  }
  if (name === 'fulltime') {
    state.phase = 'play';
    state.half = 2; // past the half-time gate, so the clock runs to full-time
    state.elapsed = 178.5;
    state.score = { home: 2, away: 1 };
    state.stats.home.shots = 11;
    state.stats.home.onTarget = 6;
    state.stats.home.passes = 34;
    state.stats.home.completed = 27;
    state.stats.home.tackles = 8;
    state.stats.away.shots = 7;
    state.stats.away.saves = 4;
    state.stats.away.fouls = 3;
    state.coins = 58;
    state.comboBest = 4;
    for (let index = 0; index < 5 / SAMPLE; index += 1) {
      const events = world.step(SAMPLE, { x: 0, y: 0 });
      if (events & EVENT_FULLTIME) break;
    }
    return { screen: SCREEN_OVER, best: 'Best result — Banyan 3 — 1 Coral' };
  }
  // Title: the match idles behind the panel, rain falling, players in shape.
  stepFor(world, TITLE_SECONDS, null);
  return { screen: SCREEN_TITLE, best: 'Best result — Banyan 3 — 1 Coral' };
}
