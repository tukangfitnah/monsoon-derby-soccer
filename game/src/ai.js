// Opponent and teammate brains. Three opponent kinds, each with its own counter:
//   Presser     — chases the ball carrier hard; beat it with a quick pass.
//   Interceptor — sits on the passing lane; beat it by dribbling or sprinting past.
//   Keeper      — guards the line and dives at shots; beat it by aiming the far corner.
// Teammates make supporting runs and hold shape; the keeper on your side dives too.
// Every decision returns the same input shape the human player produces, so the world
// steps every player through one code path.

import { AI, BALL, CENTRE, GOAL, PITCH, PLAYER } from './config.js';
import { clamp, distSq, normalize } from './physics.js';

function goalAttackX(team) {
  return team === 'home' ? PITCH.x + PITCH.w : PITCH.x;
}

function goalDefendX(team) {
  return team === 'home' ? PITCH.x : PITCH.x + PITCH.w;
}

function seek(fromX, fromY, toX, toY) {
  return normalize(toX - fromX, toY - fromY);
}

function nearestOpponent(player, world) {
  let best = null;
  let bestD = Infinity;
  for (const other of world.players) {
    if (other.team === player.team) continue;
    const d = distSq(player.x, player.y, other.x, other.y);
    if (d < bestD) {
      bestD = d;
      best = other;
    }
  }
  return best;
}

/** The most open teammate to pass to: forward first, then the widest lane. */
export function choosePassTarget(player, world) {
  const attackX = goalAttackX(player.team);
  const forward = attackX > player.x ? 1 : -1;
  let best = null;
  let bestScore = -Infinity;
  for (const mate of world.players) {
    if (mate.team !== player.team || mate === player) continue;
    const progress = (mate.x - player.x) * forward;
    const d = Math.sqrt(distSq(player.x, player.y, mate.x, mate.y));
    if (d < 60) continue;
    // How crowded is the lane? Count opponents near the midpoint.
    const midX = (player.x + mate.x) / 2;
    const midY = (player.y + mate.y) / 2;
    let crowd = 0;
    for (const foe of world.players) {
      if (foe.team === player.team) continue;
      if (distSq(midX, midY, foe.x, foe.y) < 120 * 120) crowd += 1;
    }
    const score = progress * 1.4 + d * 0.15 - crowd * 160;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

/** Aim at the far corner from the keeper: the corner farther from the keeper's y. */
export function chooseShotTarget(player, world) {
  const attackX = goalAttackX(player.team);
  const keeper = world.players.find((p) => p.team !== player.team && p.role === 'Keeper');
  const keeperY = keeper ? keeper.y : CENTRE.y;
  const farY = keeperY > CENTRE.y ? CENTRE.y - GOAL.halfMouth + 14 : CENTRE.y + GOAL.halfMouth - 14;
  return { x: attackX, y: farY };
}

function decideKeeper(player, world) {
  const ball = world.ball;
  const defendX = goalDefendX(player.team);
  const lineX = defendX + (player.team === 'home' ? AI.keeperLine : -AI.keeperLine);
  // Track the ball's height, clamped inside the mouth, and step out a little
  // when the ball is far away.
  const ballFar = Math.abs(ball.x - defendX) > 420;
  const guardY = clamp(ball.y, CENTRE.y - GOAL.halfMouth + 10, CENTRE.y + GOAL.halfMouth - 10);
  const targetX = ballFar ? lineX : lineX + (player.team === 'home' ? 14 : -14);
  const dir = seek(player.x, player.y, targetX, guardY);
  const move = { x: dir.x, y: dir.y, sprint: false, shoot: false, pass: false, tackle: false };

  // Dive: a fast ball heading for our goal inside the mouth gets a burst toward
  // where it will cross the line. The keeper only reacts after a short delay,
  // so a well-placed shot still beats it.
  if (!ball.owner && ball.speed > 380) {
    const towardsUs = player.team === 'home' ? ball.vx < 0 : ball.vx > 0;
    if (towardsUs && world.shotClock > AI.keeperReact) {
      const timeToLine = Math.abs((defendX - ball.x) / (ball.vx || 1));
      const crossY = ball.y + ball.vy * timeToLine;
      if (Math.abs(crossY - CENTRE.y) < GOAL.halfMouth + 30 && timeToLine < 0.6) {
        const dive = seek(player.x, player.y, player.x, crossY);
        move.x = dive.x * 0.4;
        move.y = dive.y;
        move.sprint = true;
      }
    }
  }
  return move;
}

function decideOutfield(player, world) {
  const ball = world.ball;
  const attackX = goalAttackX(player.team);
  const defendX = goalDefendX(player.team);
  const myTeamHasBall = ball.owner && ball.owner.team === player.team;
  const iHaveBall = ball.owner === player;
  const move = { x: 0, y: 0, sprint: false, shoot: false, pass: false, tackle: false };

  if (iHaveBall) {
    // With the ball: drive at goal, shoot in range when the far corner is
    // open (or on a hunch), pass when pressed.
    const goalD = Math.abs(attackX - player.x);
    const presser = nearestOpponent(player, world);
    const pressed = presser && distSq(player.x, player.y, presser.x, presser.y) < AI.passPressure * AI.passPressure;
    if (goalD < AI.shotRange && Math.abs(player.y - CENTRE.y) < 220) {
      const target = chooseShotTarget(player, world);
      const keeper = world.players.find((p) => p.team !== player.team && p.role === 'Keeper');
      const farOpen = !keeper || Math.abs(keeper.y - target.y) > 70;
      if (farOpen || world.random() < 0.3) {
        move.shoot = true;
        move.aimX = target.x;
        move.aimY = target.y;
        return move;
      }
    }
    if (pressed && world.random() < 0.6) {
      const target = choosePassTarget(player, world);
      if (target) {
        move.pass = true;
        move.aimX = target.x;
        move.aimY = target.y;
        return move;
      }
    }
    const dir = seek(player.x, player.y, attackX, CENTRE.y + (player.y - CENTRE.y) * 0.4);
    move.x = dir.x;
    move.y = dir.y;
    move.sprint = pressed && player.stamina > 25;
    return move;
  }

  if (myTeamHasBall) {
    // Support: forwards run into space ahead of the ball, defenders hold shape.
    if (player.role === 'Interceptor') {
      const ahead = ball.x + (attackX > ball.x ? 170 : -170);
      const laneY = clamp(ball.y + (player.homeSpot.y - ball.y) * 0.5, PITCH.y + 60, PITCH.y + PITCH.h - 60);
      const dir = seek(player.x, player.y, clamp(ahead, PITCH.x + 40, PITCH.x + PITCH.w - 40), laneY);
      move.x = dir.x;
      move.y = dir.y;
    } else {
      const dir = seek(player.x, player.y, player.homeSpot.x, player.homeSpot.y);
      if (distSq(player.x, player.y, player.homeSpot.x, player.homeSpot.y) > 30 * 30) {
        move.x = dir.x;
        move.y = dir.y;
      }
    }
    return move;
  }

  // Defending: Pressers hunt the carrier, Interceptors cut the lane to goal.
  const carrier = ball.owner;
  if (player.role === 'Presser') {
    const target = carrier || ball;
    const dir = seek(player.x, player.y, target.x, target.y);
    move.x = dir.x;
    move.y = dir.y;
    move.sprint = player.stamina > 30 && distSq(player.x, player.y, target.x, target.y) > 90 * 90;
    if (carrier && carrier.team !== player.team) {
      const d = Math.sqrt(distSq(player.x, player.y, carrier.x, carrier.y));
      if (d < PLAYER.tackleRadius - 6 && player.tackleCooldown <= 0) move.tackle = true;
    }
    return move;
  }

  // Interceptor: stand between the ball and our goal, shading toward the carrier.
  const midX = (ball.x + defendX) / 2;
  const midY = (ball.y + CENTRE.y) / 2;
  const dir = seek(player.x, player.y, midX, midY);
  if (distSq(player.x, player.y, midX, midY) > 24 * 24) {
    move.x = dir.x;
    move.y = dir.y;
  }
  if (carrier && carrier.team !== player.team) {
    const d = Math.sqrt(distSq(player.x, player.y, carrier.x, carrier.y));
    if (d < PLAYER.tackleRadius - 6 && player.tackleCooldown <= 0) move.tackle = true;
  }
  return move;
}

/** One brain for any non-controlled player. */
export function decidePlayer(player, world) {
  if (player.role === 'Keeper') return decideKeeper(player, world);
  return decideOutfield(player, world);
}
