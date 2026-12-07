// Particles only: monsoon rain, goal confetti, the ball's trail and floating
// feedback text. Everything here is visual; nothing here touches the rules.
// Pools are allocated once at boot, so a frame never allocates.

import { FIELD, PALETTE } from './config.js';

const RAIN_COUNT = 220;
const CONFETTI_COUNT = 160;
const TRAIL_COUNT = 24;
const TEXT_COUNT = 8;

const CONFETTI_COLORS = ['#ffc53d', '#ff6a4d', '#0fa968', '#6ec1ff', '#f4f7f2', '#ff8fb3'];

export function createParticles(random) {
  const rain = [];
  for (let i = 0; i < RAIN_COUNT; i += 1) {
    rain.push({
      x: random() * FIELD.width,
      y: random() * FIELD.height,
      speed: 620 + random() * 260,
      length: 12 + random() * 10,
    });
  }
  const confetti = [];
  for (let i = 0; i < CONFETTI_COUNT; i += 1) {
    confetti.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, size: 0, color: '#fff', spin: 0, angle: 0, life: 0 });
  }
  const trail = [];
  for (let i = 0; i < TRAIL_COUNT; i += 1) {
    trail.push({ active: false, x: 0, y: 0, age: 0 });
  }
  const texts = [];
  for (let i = 0; i < TEXT_COUNT; i += 1) {
    texts.push({ active: false, x: 0, y: 0, text: '', age: 0, color: '#fff' });
  }
  let trailTimer = 0;
  let confettiTimer = 0;

  function burst(x, y, count, colors, power) {
    let placed = 0;
    for (const piece of confetti) {
      if (placed >= count) break;
      if (piece.active) continue;
      piece.active = true;
      piece.x = x;
      piece.y = y;
      const angle = random() * Math.PI * 2;
      const speed = (0.3 + random() * 0.7) * power;
      piece.vx = Math.cos(angle) * speed;
      piece.vy = Math.sin(angle) * speed - power * 0.55;
      piece.size = 4 + random() * 5;
      piece.color = colors[Math.floor(random() * colors.length)];
      piece.spin = (random() - 0.5) * 12;
      piece.angle = random() * Math.PI;
      piece.life = 1.6 + random() * 0.8;
      placed += 1;
    }
  }

  function floatText(x, y, text, color) {
    for (const item of texts) {
      if (item.active) continue;
      item.active = true;
      item.x = x;
      item.y = y;
      item.text = text;
      item.age = 0;
      item.color = color;
      return;
    }
  }

  function update(dt, ball, celebration) {
    for (const drop of rain) {
      drop.y += drop.speed * dt;
      drop.x += drop.speed * 0.16 * dt;
      if (drop.y > FIELD.height + 20) {
        drop.y = -20;
        drop.x = random() * FIELD.width;
      }
      if (drop.x > FIELD.width + 20) drop.x = -20;
    }
    if (celebration > 0) {
      confettiTimer -= dt;
      if (confettiTimer <= 0) {
        confettiTimer = 0.12;
        burst(640 + (random() - 0.5) * 500, 120 + random() * 120, 14, CONFETTI_COLORS, 260);
      }
    }
    for (const piece of confetti) {
      if (!piece.active) continue;
      piece.life -= dt;
      if (piece.life <= 0) {
        piece.active = false;
        continue;
      }
      piece.vy += 520 * dt;
      piece.vx *= 0.995;
      piece.x += piece.vx * dt;
      piece.y += piece.vy * dt;
      piece.angle += piece.spin * dt;
      if (piece.y > FIELD.height - 4) {
        piece.y = FIELD.height - 4;
        piece.vy *= -0.3;
        piece.vx *= 0.7;
      }
    }
    // The ball leaves a fading trail only while it flies fast.
    trailTimer -= dt;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > 420 && trailTimer <= 0) {
      trailTimer = 0.016;
      for (const dot of trail) {
        if (dot.active) continue;
        dot.active = true;
        dot.x = ball.x;
        dot.y = ball.y - ball.z;
        dot.age = 0;
        break;
      }
    }
    for (const dot of trail) {
      if (!dot.active) continue;
      dot.age += dt;
      if (dot.age > 0.28) dot.active = false;
    }
    for (const item of texts) {
      if (!item.active) continue;
      item.age += dt;
      item.y -= 34 * dt;
      if (item.age > 1.1) item.active = false;
    }
  }

  function drawRain(context) {
    context.strokeStyle = PALETTE.rain;
    context.lineWidth = 1;
    context.beginPath();
    for (const drop of rain) {
      context.moveTo(drop.x, drop.y);
      context.lineTo(drop.x - drop.length * 0.16, drop.y + drop.length);
    }
    context.stroke();
  }

  function drawEffects(context) {
    for (const dot of trail) {
      if (!dot.active) continue;
      const alpha = 1 - dot.age / 0.28;
      context.fillStyle = `rgba(244,247,242,${(alpha * 0.5).toFixed(3)})`;
      context.beginPath();
      context.arc(dot.x, dot.y, 5 * alpha + 1, 0, Math.PI * 2);
      context.fill();
    }
    for (const piece of confetti) {
      if (!piece.active) continue;
      context.save();
      context.translate(piece.x, piece.y);
      context.rotate(piece.angle);
      context.globalAlpha = Math.min(1, piece.life);
      context.fillStyle = piece.color;
      context.fillRect(-piece.size / 2, -piece.size / 4, piece.size, piece.size / 2);
      context.restore();
    }
    context.globalAlpha = 1;
    for (const item of texts) {
      if (!item.active) continue;
      const alpha = item.age < 0.7 ? 1 : 1 - (item.age - 0.7) / 0.4;
      context.globalAlpha = alpha;
      context.font = `700 22px ${'system-ui, sans-serif'}`;
      context.textAlign = 'center';
      context.fillStyle = item.color;
      context.fillText(item.text, item.x, item.y);
    }
    context.globalAlpha = 1;
  }

  return { update, burst, floatText, drawRain, drawEffects };
}
