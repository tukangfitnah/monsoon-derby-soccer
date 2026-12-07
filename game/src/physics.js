// Physics only: circles, friction and bounces. No rules live here — the world asks
// these helpers to move bodies and resolve overlaps, then decides what it means.

/** Squared distance between two points (no square root in the hot path). */
export function distSq(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function length(x, y) {
  return Math.hypot(x, y);
}

export function normalize(x, y) {
  const len = Math.hypot(x, y);
  if (len < 0.0001) return { x: 0, y: 0 };
  return { x: x / len, y: y / len };
}

/** Exponential damping: a body keeps `Math.exp(-rate * dt)` of its speed each step. */
export function damp(value, rate, dt) {
  return value * Math.exp(-rate * dt);
}

/**
 * Move a circle, then push it out of the two goal posts (small circles) with a bounce.
 * Returns true when a post was hit.
 */
export function moveBallWithPosts(ball, dt, posts) {
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  let hit = false;
  for (const post of posts) {
    const dx = ball.x - post.x;
    const dy = ball.y - post.y;
    const min = ball.radius + post.radius;
    const dSq = dx * dx + dy * dy;
    if (dSq >= min * min || dSq === 0) continue;
    const d = Math.sqrt(dSq);
    const nx = dx / d;
    const ny = dy / d;
    ball.x = post.x + nx * min;
    ball.y = post.y + ny * min;
    const along = ball.vx * nx + ball.vy * ny;
    if (along < 0) {
      ball.vx -= 1.7 * along * nx;
      ball.vy -= 1.7 * along * ny;
    }
    hit = true;
  }
  return hit;
}

/**
 * Push two circles apart so they no longer overlap, splitting the correction by
 * their inverse masses (a heavier body moves less). Returns the overlap depth.
 */
export function separateCircles(a, b, massA, massB) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const min = a.radius + b.radius;
  const dSq = dx * dx + dy * dy;
  if (dSq >= min * min || dSq === 0) return 0;
  const d = Math.sqrt(dSq);
  const push = (min - d) / d;
  const total = massA + massB;
  const aShare = massB / total;
  const bShare = massA / total;
  a.x -= dx * push * aShare;
  a.y -= dy * push * aShare;
  b.x += dx * push * bShare;
  b.y += dy * push * bShare;
  return min - d;
}

/**
 * A shot's arc: height in pixels over `flight` seconds, peaking at `peak`.
 * The ball is drawn bigger and its shadow stays on the ground while z > 0.
 */
export function shotHeight(t, flight, peak) {
  if (t <= 0) return 0;
  if (t >= flight) return 0;
  const u = t / flight;
  return 4 * peak * u * (1 - u);
}
