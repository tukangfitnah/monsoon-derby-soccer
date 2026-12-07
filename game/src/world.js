// The match: state, rules and one fixed step. No drawing and no browser in it.
// step() advances one 1/60 s tick and returns what happened as bit flags, so the
// caller can play sounds and particles without the world knowing about screens.
// Phases: kickoff -> play -> (deadball | goal) -> kickoff ... -> halftime -> play
// -> fulltime. The clock runs only in play; 180 real seconds make a 90-minute match.

import {
  AI, BALL, CENTRE, ECONOMY, GOAL, HALFTIME_AT, MATCH_SECONDS, PITCH, PLAYER, TEAMS,
} from './config.js';
import { choosePassTarget, chooseShotTarget, decidePlayer } from './ai.js';
import { clamp, damp, distSq, moveBallWithPosts, normalize, separateCircles, shotHeight } from './physics.js';

export const EVENT_PASS = 1;
export const EVENT_SHOT = 2;
export const EVENT_GOAL_HOME = 4;
export const EVENT_GOAL_AWAY = 8;
export const EVENT_SAVE = 16;
export const EVENT_TACKLE = 32;
export const EVENT_FOUL = 64;
export const EVENT_WHISTLE = 128;
export const EVENT_COIN = 256;
export const EVENT_HALFTIME = 512;
export const EVENT_FULLTIME = 1024;
export const EVENT_POST = 2048;

const POSTS = [
  { x: PITCH.x, y: CENTRE.y - GOAL.halfMouth, radius: GOAL.post },
  { x: PITCH.x, y: CENTRE.y + GOAL.halfMouth, radius: GOAL.post },
  { x: PITCH.x + PITCH.w, y: CENTRE.y - GOAL.halfMouth, radius: GOAL.post },
  { x: PITCH.x + PITCH.w, y: CENTRE.y + GOAL.halfMouth, radius: GOAL.post },
];

function blankStats() {
  return { shots: 0, onTarget: 0, passes: 0, completed: 0, tackles: 0, saves: 0, fouls: 0 };
}

export function createWorld(random) {
  const players = [];
  for (const teamKey of ['home', 'away']) {
    const team = TEAMS[teamKey];
    team.players.forEach((spot, index) => {
      players.push({
        id: `${teamKey}-${index}`,
        team: teamKey,
        name: spot.name,
        role: spot.role,
        x: spot.x,
        y: spot.y,
        vx: 0,
        vy: 0,
        radius: PLAYER.radius,
        stamina: PLAYER.staminaMax,
        facingX: teamKey === 'home' ? 1 : -1,
        facingY: 0,
        homeSpot: { x: spot.x, y: spot.y },
        tackleTimer: 0,
        tackleCooldown: 0,
        trapCooldown: 0,
        sprinting: false,
        flash: 0,
      });
    });
  }

  const state = {
    players,
    ball: {
      x: CENTRE.x, y: CENTRE.y, vx: 0, vy: 0, z: 0, vz: 0,
      radius: BALL.radius,
      flight: 0, flightT: 0, peak: 0,
      owner: null, lastTouch: 'home', speed: 0,
    },
    phase: 'kickoff',
    phaseTimer: 1.0,
    elapsed: 0,
    half: 1,
    score: { home: 0, away: 0 },
    coins: 0,
    combo: 0,
    comboBest: 0,
    upgrades: { powerShot: 0, sprintBoots: 0, ironLungs: 0, drinks: 0 },
    fouls: { home: 0, away: 0 },
    cards: { home: 0, away: 0 },
    stats: { home: blankStats(), away: blankStats() },
    controlled: players.find((p) => p.team === 'home' && p.role === 'Interceptor'),
    celebration: 0,
    shotClock: 99,
    goalBanner: null,
    deadBall: null,
    message: '',
    switchTimer: 0,
    passCredit: null, // { passer, team } while a pass is in the air
  };

  function attackX(team) {
    return team === 'home' ? PITCH.x + PITCH.w : PITCH.x;
  }

  function defendX(team) {
    return team === 'home' ? PITCH.x : PITCH.x + PITCH.w;
  }

  function resetPositions(kickoffTeam) {
    for (const player of players) {
      player.x = player.homeSpot.x;
      player.y = player.homeSpot.y;
      player.vx = 0;
      player.vy = 0;
      player.tackleTimer = 0;
      player.tackleCooldown = 0;
      player.trapCooldown = 0;
      player.facingX = player.team === 'home' ? 1 : -1;
      player.facingY = 0;
    }
    const ball = state.ball;
    ball.x = CENTRE.x;
    ball.y = CENTRE.y;
    ball.vx = 0;
    ball.vy = 0;
    ball.z = 0;
    ball.flight = 0;
    ball.flightT = 0;
    ball.owner = players.find((p) => p.team === kickoffTeam && p.role === 'Interceptor');
    ball.lastTouch = kickoffTeam;
    state.controlled = ball.owner.team === 'home' ? ball.owner : state.controlled;
    state.phase = 'kickoff';
    state.phaseTimer = 1.0;
    state.message = kickoffTeam === 'home' ? 'Kick-off — Banyan Rovers' : 'Kick-off — Coral Strikers';
  }

  function reset() {
    state.elapsed = 0;
    state.half = 1;
    state.score = { home: 0, away: 0 };
    state.coins = 0;
    state.combo = 0;
    state.comboBest = 0;
    state.upgrades = { powerShot: 0, sprintBoots: 0, ironLungs: 0, drinks: 0 };
    state.fouls = { home: 0, away: 0 };
    state.cards = { home: 0, away: 0 };
    state.stats = { home: blankStats(), away: blankStats() };
    state.celebration = 0;
    state.shotClock = 99;
    state.goalBanner = null;
    state.deadBall = null;
    state.passCredit = null;
    for (const player of players) player.stamina = PLAYER.staminaMax;
    resetPositions('home');
  }

  function addCoins(amount) {
    state.coins += amount;
    return EVENT_COIN;
  }

  function kickBall(player, targetX, targetY, speed, arc) {
    const ball = state.ball;
    const dir = normalize(targetX - ball.x, targetY - ball.y);
    ball.owner = null;
    ball.vx = dir.x * speed;
    ball.vy = dir.y * speed;
    ball.flight = arc ? 0.55 : 0;
    ball.flightT = 0;
    ball.peak = arc ? 46 : 0;
    ball.lastTouch = player.team;
    player.trapCooldown = 0.35;
    player.facingX = dir.x;
    player.facingY = dir.y;
  }

  function shoot(player, aimX, aimY) {
    // Power Shot levels add 15% shot speed each; only the home team buys them.
    const speed = player.team === 'home'
      ? BALL.shootSpeed * (1 + 0.15 * state.upgrades.powerShot)
      : BALL.shootSpeed;
    const targetX = aimX !== undefined ? aimX : attackX(player.team);
    const targetY = aimY !== undefined ? aimY : CENTRE.y;
    // On target? The shot's line crosses the goal line inside the mouth.
    const vx = targetX - state.ball.x;
    const vy = targetY - state.ball.y;
    let onTarget = false;
    if (vx !== 0) {
      const t = (attackX(player.team) - state.ball.x) / vx;
      if (t > 0) {
        const yAt = state.ball.y + vy * t;
        onTarget = Math.abs(yAt - CENTRE.y) < GOAL.halfMouth;
      }
    }
    state.stats[player.team].shots += 1;
    if (onTarget) {
      state.stats[player.team].onTarget += 1;
      if (player.team === 'home') addCoins(ECONOMY.shotOnTargetCoin);
    }
    state.shotClock = 0;
    kickBall(player, targetX, targetY, speed, true);
    return EVENT_SHOT;
  }

  function passBall(player, aimX, aimY) {
    let target = null;
    if (player.team === 'home' && aimX !== undefined) {
      // Human: the teammate best aligned with the aim direction.
      const dir = normalize(aimX - player.x, aimY - player.y);
      let bestScore = -Infinity;
      for (const mate of players) {
        if (mate.team !== player.team || mate === player) continue;
        const toMate = normalize(mate.x - player.x, mate.y - player.y);
        const align = toMate.x * dir.x + toMate.y * dir.y;
        const d = Math.sqrt(distSq(player.x, player.y, mate.x, mate.y));
        const score = align * 2 - d / 900;
        if (align > 0.2 && score > bestScore) {
          bestScore = score;
          target = mate;
        }
      }
    }
    if (!target) target = choosePassTarget(player, { players, ball: state.ball, random });
    if (!target) return 0;
    state.stats[player.team].passes += 1;
    state.passCredit = { passer: player, team: player.team };
    // Lead the receiver a little so the ball arrives at their feet.
    const leadX = target.x + target.vx * 0.18;
    const leadY = target.y + target.vy * 0.18;
    kickBall(player, leadX, leadY, BALL.passSpeed, false);
    return EVENT_PASS;
  }

  function tackle(player) {
    if (player.tackleCooldown > 0 || player.tackleTimer > 0) return 0;
    player.tackleTimer = PLAYER.tackleTime;
    player.tackleCooldown = PLAYER.tackleCooldown;
    // The lunge is aimed at the ball carrier when there is one, else at the
    // nearest opponent: a tackle that misses the ball is a foul, so aiming it
    // at the carrier keeps bystanders out of the way.
    let target = null;
    if (state.ball.owner && state.ball.owner.team !== player.team) {
      target = state.ball.owner;
    } else {
      let bestD = Infinity;
      for (const other of players) {
        if (other.team === player.team) continue;
        const d = distSq(player.x, player.y, other.x, other.y);
        if (d < bestD) {
          bestD = d;
          target = other;
        }
      }
    }
    if (target) {
      const dir = normalize(target.x - player.x, target.y - player.y);
      player.vx = dir.x * PLAYER.tackleLunge;
      player.vy = dir.y * PLAYER.tackleLunge;
      player.facingX = dir.x;
      player.facingY = dir.y;
    }
    return 0;
  }

  function stealBall(tackler, carrier) {
    const ball = state.ball;
    ball.owner = null;
    const dir = normalize(tackler.x - carrier.x, tackler.y - carrier.y);
    ball.vx = dir.x * 260 + (random() - 0.5) * 120;
    ball.vy = dir.y * 260 + (random() - 0.5) * 120;
    ball.lastTouch = tackler.team;
    ball.flight = 0;
    carrier.trapCooldown = 0.4;
    tackler.trapCooldown = 0;
    state.stats[tackler.team].tackles += 1;
    state.passCredit = null;
    if (tackler.team === 'home') addCoins(ECONOMY.tackleCoin);
    return EVENT_TACKLE;
  }

  function awardFoul(offender, victim) {
    const team = offender.team;
    state.stats[team].fouls += 1;
    state.fouls[team] += 1;
    if (state.fouls[team] === 2 || state.fouls[team] === 4) state.cards[team] += 1;
    state.combo = 0;
    state.passCredit = null;
    startDeadBall('freekick', victim.team, victim.x, victim.y);
    return EVENT_FOUL | EVENT_WHISTLE;
  }

  function startDeadBall(kind, team, x, y) {
    state.phase = 'deadball';
    state.phaseTimer = 1.2;
    state.deadBall = { kind, team, x: clamp(x, PITCH.x + 20, PITCH.x + PITCH.w - 20), y: clamp(y, PITCH.y + 20, PITCH.y + PITCH.h - 20) };
    state.message = kind === 'throwin' ? 'Throw-in' : kind === 'corner' ? 'Corner' : kind === 'goalkick' ? 'Goal kick' : 'Free kick';
    state.ball.owner = null;
    state.ball.vx = 0;
    state.ball.vy = 0;
    state.ball.flight = 0;
    state.ball.z = 0;
  }

  function resumeDeadBall() {
    const dead = state.deadBall;
    const ball = state.ball;
    ball.x = dead.x;
    ball.y = dead.y;
    ball.vx = 0;
    ball.vy = 0;
    // Nearest player of the entitled team takes it, stepping to the ball.
    let taker = null;
    let bestD = Infinity;
    for (const player of players) {
      if (player.team !== dead.team) continue;
      const d = distSq(player.x, player.y, dead.x, dead.y);
      if (d < bestD) {
        bestD = d;
        taker = player;
      }
    }
    if (taker) {
      taker.x = dead.x;
      taker.y = dead.y;
      taker.vx = 0;
      taker.vy = 0;
      ball.owner = taker;
      ball.lastTouch = dead.team;
      if (dead.team === 'home') state.controlled = taker;
    }
    state.deadBall = null;
    state.phase = 'play';
    state.message = '';
  }

  function goalScored(team) {
    state.score[team] += 1;
    state.phase = 'goal';
    state.phaseTimer = 2.6;
    state.celebration = 2.6;
    state.goalBanner = { team, timer: 2.6 };
    state.combo = 0;
    state.passCredit = null;
    if (team === 'home') addCoins(ECONOMY.goalCoin);
    state.message = team === 'home' ? 'GOAL! Banyan Rovers!' : 'GOAL! Coral Strikers!';
    return team === 'home' ? EVENT_GOAL_HOME : EVENT_GOAL_AWAY;
  }

  function checkBallOut() {
    const ball = state.ball;
    if (ball.owner) return 0;
    const inMouth = Math.abs(ball.y - CENTRE.y) < GOAL.halfMouth && ball.z < 34;
    const cornerY = ball.y < CENTRE.y ? PITCH.y + 16 : PITCH.y + PITCH.h - 16;
    if (ball.x < PITCH.x) {
      if (inMouth) return goalScored('away');
      if (ball.lastTouch === 'home') startDeadBall('corner', 'away', PITCH.x + 16, cornerY);
      else startDeadBall('goalkick', 'home', PITCH.x + 150, CENTRE.y);
      return EVENT_WHISTLE;
    }
    if (ball.x > PITCH.x + PITCH.w) {
      if (inMouth) return goalScored('home');
      if (ball.lastTouch === 'away') startDeadBall('corner', 'home', PITCH.x + PITCH.w - 16, cornerY);
      else startDeadBall('goalkick', 'away', PITCH.x + PITCH.w - 150, CENTRE.y);
      return EVENT_WHISTLE;
    }
    if (ball.y < PITCH.y || ball.y > PITCH.y + PITCH.h) {
      const spotY = ball.y < PITCH.y ? PITCH.y + 12 : PITCH.y + PITCH.h - 12;
      startDeadBall('throwin', ball.lastTouch === 'home' ? 'away' : 'home', ball.x, spotY);
      return EVENT_WHISTLE;
    }
    return 0;
  }

  function trapBall(player) {
    const ball = state.ball;
    if (ball.owner) return;
    if (player.trapCooldown > 0) return;
    const dSq = distSq(player.x, player.y, ball.x, ball.y);
    if (dSq > BALL.controlRadius * BALL.controlRadius) return;
    if (ball.speed > BALL.controlSpeed) return;
    const previousTeam = ball.lastTouch;
    ball.owner = player;
    ball.lastTouch = player.team;
    ball.vx = 0;
    ball.vy = 0;
    ball.flight = 0;
    ball.z = 0;
    if (previousTeam !== player.team) state.combo = 0;
    if (state.passCredit && state.passCredit.team === player.team && state.passCredit.passer !== player) {
      state.stats[player.team].completed += 1;
      state.combo = Math.min(state.combo + 1, ECONOMY.comboMax);
      state.comboBest = Math.max(state.comboBest, state.combo);
      if (player.team === 'home') addCoins(ECONOMY.passCoin * state.combo);
      state.passCredit = null;
    }
    if (player.team === 'home') state.controlled = player;
  }

  function movePlayer(player, input, dt) {
    // Tackle lunge overrides steering for a beat.
    if (player.tackleTimer > 0) {
      player.tackleTimer -= dt;
      player.x += player.vx * dt;
      player.y += player.vy * dt;
    } else {
      const sprinting = input.sprint && player.stamina > 1 && (input.x !== 0 || input.y !== 0);
      let speed = sprinting ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
      if (state.upgrades.sprintBoots > 0 && player.team === 'home' && sprinting) {
        speed *= 1 + 0.06 * state.upgrades.sprintBoots;
      }
      if (state.ball.owner === player) speed *= PLAYER.carrierFactor;
      if (player.stamina < PLAYER.lowStamina) speed *= 0.82;
      player.sprinting = sprinting;
      const targetVx = input.x * speed;
      const targetVy = input.y * speed;
      const blend = Math.min(1, dt * 14);
      player.vx += (targetVx - player.vx) * blend;
      player.vy += (targetVy - player.vy) * blend;
      player.x += player.vx * dt;
      player.y += player.vy * dt;
      if (input.x !== 0 || input.y !== 0) {
        const dir = normalize(input.x, input.y);
        player.facingX = dir.x;
        player.facingY = dir.y;
      }
    }
    player.x = clamp(player.x, PITCH.x + player.radius, PITCH.x + PITCH.w - player.radius);
    player.y = clamp(player.y, PITCH.y + player.radius, PITCH.y + PITCH.h - player.radius);
    // Stamina: sprint drains, everything else recovers (Iron Lungs recover faster).
    if (player.sprinting && player.tackleTimer <= 0) {
      player.stamina = Math.max(0, player.stamina - PLAYER.sprintDrain * dt);
    } else {
      const regen = PLAYER.staminaRegen * (player.team === 'home' ? 1 + 0.3 * state.upgrades.ironLungs : 1);
      player.stamina = Math.min(PLAYER.staminaMax, player.stamina + regen * dt);
    }
    if (player.tackleCooldown > 0) player.tackleCooldown -= dt;
    if (player.trapCooldown > 0) player.trapCooldown -= dt;
    if (player.flash > 0) player.flash -= dt;
  }

  function applyControl(player, control) {
    let events = 0;
    const ball = state.ball;
    const hasBall = ball.owner === player;
    if (control.shoot && hasBall) events |= shoot(player, control.aimX, control.aimY);
    else if (control.pass && hasBall) events |= passBall(player, control.aimX, control.aimY);
    if (control.tackle) events |= tackle(player);
    if (control.drink) events |= useDrink();
    return events;
  }

  function useDrink() {
    if (state.upgrades.drinks <= 0) return 0;
    state.upgrades.drinks -= 1;
    for (const player of players) {
      if (player.team === 'home') player.stamina = PLAYER.staminaMax;
    }
    return 0;
  }

  /** Cost of the next level of an upgrade (levels cost more each time). */
  function upgradeCost(key) {
    const item = ECONOMY.upgrades[key];
    if (!item || item.base === undefined) return item ? item.cost : Infinity;
    return Math.round(item.base * ECONOMY.upgradeGrowth ** state.upgrades[key]);
  }

  function buyUpgrade(key) {
    const item = ECONOMY.upgrades[key];
    if (!item) return false;
    if (key === 'energyDrink') {
      if (state.coins < item.cost) return false;
      state.coins -= item.cost;
      state.upgrades.drinks += 1;
      return true;
    }
    if (state.upgrades[key] >= ECONOMY.upgradeMaxLevel) return false;
    const cost = upgradeCost(key);
    if (state.coins < cost) return false;
    state.coins -= cost;
    state.upgrades[key] += 1;
    return true;
  }

  function startSecondHalf() {
    state.half = 2;
    resetPositions('away');
  }

  function step(dt, control) {
    let events = 0;
    state.shotClock += dt;
    if (state.celebration > 0) state.celebration -= dt;
    if (state.goalBanner) {
      state.goalBanner.timer -= dt;
      if (state.goalBanner.timer <= 0) state.goalBanner = null;
    }

    if (state.phase === 'kickoff') {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) {
        state.phase = 'play';
        state.message = '';
      }
      return events;
    }
    if (state.phase === 'deadball') {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) resumeDeadBall();
      return events;
    }
    if (state.phase === 'goal') {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) {
        // The team that conceded kicks off.
        resetPositions(state.ball.lastTouch === 'home' ? 'away' : 'home');
      }
      return events;
    }
    if (state.phase === 'halftime' || state.phase === 'fulltime') return events;

    // Play: the clock runs.
    state.elapsed += dt;
    if (state.half === 1 && state.elapsed >= HALFTIME_AT) {
      state.phase = 'halftime';
      state.message = 'Half-time';
      return EVENT_HALFTIME | EVENT_WHISTLE;
    }
    if (state.elapsed >= MATCH_SECONDS) {
      state.phase = 'fulltime';
      state.message = 'Full-time';
      return EVENT_FULLTIME | EVENT_WHISTLE;
    }

    const ball = state.ball;
    const controlInput = {
      x: control.x || 0,
      y: control.y || 0,
      sprint: !!control.sprint,
      shoot: !!control.shoot,
      pass: !!control.pass,
      tackle: !!control.tackle,
      drink: !!control.drink,
      aimX: control.aimX,
      aimY: control.aimY,
    };

    // Decide every player, then move them.
    for (const player of players) {
      const isControlled = player === state.controlled;
      const input = isControlled
        ? controlInput
        : decidePlayer(player, { players, ball, random, shotClock: state.shotClock });
      if (isControlled) events |= applyControl(player, controlInput);
      else {
        if (input.shoot && ball.owner === player) events |= shoot(player, input.aimX, input.aimY);
        else if (input.pass && ball.owner === player) events |= passBall(player, input.aimX, input.aimY);
        if (input.tackle) events |= tackle(player);
      }
      movePlayer(player, input, dt);
    }

    // Players push each other apart (soft bodies, no stacking).
    for (let i = 0; i < players.length; i += 1) {
      for (let j = i + 1; j < players.length; j += 1) {
        separateCircles(players[i], players[j], 1, 1);
      }
    }

    // Tackle contact: a lunging player either steals the ball or fouls. The
    // carrier is checked first across every opponent, so a lunge that reaches
    // the ball never fouls a bystander it brushed on the way.
    for (const player of players) {
      if (player.tackleTimer <= 0) continue;
      let carrierHit = null;
      let foulHit = null;
      for (const other of players) {
        if (other.team === player.team) continue;
        const d = Math.sqrt(distSq(player.x, player.y, other.x, other.y));
        if (d > PLAYER.tackleRadius) continue;
        if (ball.owner === other) carrierHit = other;
        else if (other.role !== 'Keeper' && !foulHit) foulHit = other;
      }
      if (carrierHit) {
        events |= stealBall(player, carrierHit);
        player.tackleTimer = 0;
      } else if (foulHit && ball.owner && ball.owner.team !== player.team) {
        // A lunge that takes the man instead of the ball, while the other
        // team has it, is a foul. On a loose ball it is just a bump.
        events |= awardFoul(player, foulHit);
        player.tackleTimer = 0;
      } else if (foulHit) {
        player.tackleTimer = 0;
      }
    }
    if (state.phase !== 'play') return events;

    // The ball: glued to its owner, or free physics with posts and trapping.
    if (ball.owner) {
      const owner = ball.owner;
      ball.x = owner.x + owner.facingX * BALL.dribbleOffset;
      ball.y = owner.y + owner.facingY * BALL.dribbleOffset;
      ball.vx = owner.vx;
      ball.vy = owner.vy;
      ball.speed = Math.hypot(owner.vx, owner.vy);
      ball.z = 0;
    } else {
      ball.vx = damp(ball.vx, BALL.friction, dt);
      ball.vy = damp(ball.vy, BALL.friction, dt);
      if (ball.flight > 0) {
        ball.flightT += dt;
        ball.z = shotHeight(ball.flightT, ball.flight, ball.peak);
        if (ball.flightT >= ball.flight) {
          ball.flight = 0;
          ball.z = 0;
        }
      }
      const postHit = moveBallWithPosts(ball, dt, POSTS);
      if (postHit) events |= EVENT_POST;
      ball.speed = Math.hypot(ball.vx, ball.vy);
      // Keeper save: a fast ball into the keeper's reach is parried away.
      for (const keeper of players) {
        if (keeper.role !== 'Keeper') continue;
        if (ball.speed < 380) continue;
        const d = Math.sqrt(distSq(keeper.x, keeper.y, ball.x, ball.y));
        if (d < keeper.radius + ball.radius + 3) {
          const away = keeper.team === 'home' ? 1 : -1;
          ball.vx = away * (260 + random() * 160);
          ball.vy = (random() - 0.5) * 520;
          ball.flight = 0;
          ball.z = 0;
          ball.lastTouch = keeper.team;
          state.stats[keeper.team].saves += 1;
          keeper.flash = 0.4;
          events |= EVENT_SAVE;
          break;
        }
      }
      // Body block: a fast ball bounces off a player who cannot trap it.
      for (const player of players) {
        if (ball.owner) break;
        const d = Math.sqrt(distSq(player.x, player.y, ball.x, ball.y));
        if (d < player.radius + ball.radius && ball.speed >= BALL.controlSpeed) {
          const nx = (ball.x - player.x) / (d || 1);
          const ny = (ball.y - player.y) / (d || 1);
          ball.x = player.x + nx * (player.radius + ball.radius + 1);
          ball.y = player.y + ny * (player.radius + ball.radius + 1);
          const along = ball.vx * nx + ball.vy * ny;
          if (along < 0) {
            ball.vx -= 1.6 * along * nx;
            ball.vy -= 1.6 * along * ny;
            ball.vx *= 0.7;
            ball.vy *= 0.7;
          }
        }
      }
      // Trapping: the slowest, closest player takes a tame ball.
      for (const player of players) {
        trapBall(player);
        if (ball.owner) break;
      }
      events |= checkBallOut();
    }

    // Auto-switch: the controlled player follows the ball.
    state.switchTimer -= dt;
    if (state.switchTimer <= 0) {
      state.switchTimer = 0.4;
      if (ball.owner && ball.owner.team === 'home') {
        state.controlled = ball.owner;
      } else if (!ball.owner || ball.owner.team === 'away') {
        let best = null;
        let bestD = Infinity;
        for (const player of players) {
          if (player.team !== 'home' || player.role === 'Keeper') continue;
          const d = distSq(player.x, player.y, ball.x, ball.y);
          if (d < bestD) {
            bestD = d;
            best = player;
          }
        }
        if (best && best !== state.controlled) {
          const currentD = distSq(state.controlled.x, state.controlled.y, ball.x, ball.y);
          if (bestD < currentD - 60 * 60) state.controlled = best;
        }
      }
    }

    return events;
  }

  /** Match clock as MM:SS of a 90-minute match. */
  function clockText() {
    const total = Math.min(state.elapsed * 30, 90 * 60);
    const minutes = Math.floor(total / 60);
    const seconds = Math.floor(total % 60);
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  reset();
  return {
    state,
    random,
    reset,
    step,
    clockText,
    buyUpgrade,
    upgradeCost,
    useDrink,
    startSecondHalf,
    attackX,
    defendX,
  };
}
