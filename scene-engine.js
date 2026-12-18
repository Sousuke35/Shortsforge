const W = 540;
const H = 960;

const PALETTES = {
  mystery: { sky1: '#111c35', sky2: '#383052', ground: '#202b42', glow: '#9b8af5' },
  horror: { sky1: '#100d20', sky2: '#4b1d36', ground: '#1b1c2d', glow: '#e56583' },
  friendship: { sky1: '#24435c', sky2: '#e1a47c', ground: '#405c5c', glow: '#f1c17a' },
  betrayal: { sky1: '#182b43', sky2: '#59405b', ground: '#292d42', glow: '#f08464' }
};

function project(x, y, z) {
  return [W / 2 + (x - z) * 38, H * 0.67 + (x + z) * 18 - y * 52];
}

function polygon(ctx, points, fill, stroke = null) {
  ctx.beginPath();
  points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
}

function cuboid(ctx, x, y, z, sx, sy, sz, color, shade = 0.72) {
  const p = (dx, dy, dz) => project(x + dx, y + dy, z + dz);
  const a = p(-sx / 2, 0, -sz / 2), b = p(sx / 2, 0, -sz / 2);
  const c = p(sx / 2, 0, sz / 2), d = p(-sx / 2, 0, sz / 2);
  const A = p(-sx / 2, sy, -sz / 2), B = p(sx / 2, sy, -sz / 2);
  const C = p(sx / 2, sy, sz / 2), D = p(-sx / 2, sy, sz / 2);
  polygon(ctx, [A, B, C, D], color);
  polygon(ctx, [A, D, d, a], shadeColor(color, shade * .8));
  polygon(ctx, [B, C, c, b], shadeColor(color, shade));
  polygon(ctx, [D, C, c, d], shadeColor(color, shade * .62));
  return { A, B, C, D, a, b, c, d };
}

function shadeColor(hex, factor) {
  const value = hex.replace('#', '');
  const n = parseInt(value, 16);
  const r = Math.max(0, Math.min(255, Math.round(((n >> 16) & 255) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(((n >> 8) & 255) * factor)));
  const b = Math.max(0, Math.min(255, Math.round((n & 255) * factor)));
  return `rgb(${r},${g},${b})`;
}

function drawAvatar(ctx, x, z, bodyColor, headColor, name, time, action = 0) {
  const bounce = Math.sin(time * 3.1 + action) * 0.035;
  const swing = Math.sin(time * 4 + action) * 0.16;
  cuboid(ctx, x, 0.02, z, .48, .75, .35, '#20263a');
  cuboid(ctx, x - .16, .02 + Math.max(0, swing) * .05, z, .2, .6, .2, '#25304b');
  cuboid(ctx, x + .16, .02 + Math.max(0, -swing) * .05, z, .2, .6, .2, '#25304b');
  cuboid(ctx, x, .68 + bounce, z, .7, .85, .38, bodyColor);
  cuboid(ctx, x - .48, .63 + bounce + swing, z, .19, .65, .21, bodyColor);
  cuboid(ctx, x + .48, .63 + bounce - swing, z, .19, .65, .21, bodyColor);
  cuboid(ctx, x, 1.58 + bounce, z, .64, .64, .58, headColor);
  const [fx, fy] = project(x, 1.82 + bounce, z + .294);
  ctx.fillStyle = '#202235';
  ctx.fillRect(fx - 8, fy - 1, 4, 5); ctx.fillRect(fx + 4, fy - 1, 4, 5);
  ctx.fillStyle = '#fff'; ctx.fillRect(fx - 7, fy, 1.5, 1.5); ctx.fillRect(fx + 5, fy, 1.5, 1.5);
  ctx.strokeStyle = '#553e45'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(fx - 3, fy + 8); ctx.lineTo(fx + 3, fy + 8); ctx.stroke();
  const [nx, ny] = project(x, 2.45 + bounce, z);
  ctx.fillStyle = '#ffffffcb'; ctx.font = '600 10px Arial'; ctx.textAlign = 'center'; ctx.fillText(name, nx, ny - 7);
}

function drawEnvironment(ctx, scene, palette, time) {
  const setting = (scene.setting || '').toLowerCase();
  const glow = palette.glow;
  if (setting.includes('school') || setting.includes('hall')) {
    cuboid(ctx, -4.3, 0, -1.5, 2.4, 3.8, .35, '#4a4c72');
    cuboid(ctx, 4.3, 0, -1.5, 2.4, 3.8, .35, '#4a4c72');
    for (let i = -2; i <= 2; i++) {
      cuboid(ctx, i * 1.15, 0, -1.18, .68, 1.15, .13, i % 2 ? '#69718e' : '#5b6491');
      cuboid(ctx, i * 1.15, 2.5, -1.18, .7, .13, .13, '#c0aaff');
    }
  } else if (setting.includes('room') || setting.includes('corridor')) {
    cuboid(ctx, -3.5, 0, -1, 2.4, 3, .35, '#343c60');
    cuboid(ctx, 3.5, 0, -1, 2.4, 3, .35, '#343c60');
    cuboid(ctx, 0, 0, -2.5, 2.5, 2.9, .2, '#454365');
    cuboid(ctx, 0, 0, -2.3, .9, 2, .13, glow);
  } else if (setting.includes('street') || setting.includes('city')) {
    for (let i = -3; i <= 3; i++) {
      const h = 1.1 + (Math.abs(i) % 3) * .65;
      cuboid(ctx, i * 1.38, 0, -3.2, .95, h, .8, i % 2 ? '#303e62' : '#3b365b');
      for (let j = 0; j < 3; j++) {
        const p = project(i * 1.38 - .2, .35 + j * .38, -2.75);
        ctx.fillStyle = '#f5d58c'; ctx.globalAlpha = .65; ctx.fillRect(p[0], p[1], 7, 9); ctx.globalAlpha = 1;
      }
    }
  } else {
    cuboid(ctx, -3.5, 0, -2.2, 1.5, 2.1, .6, '#364364');
    cuboid(ctx, 3.6, 0, -2.5, 1.7, 2.4, .7, '#3e3a65');
    cuboid(ctx, -3.5, 2.1, -2.2, 1.55, .28, .7, glow);
  }
  // Floating motes and a soft portal glow make the scene feel animated.
  ctx.save(); ctx.globalCompositeOperation = 'screen';
  const [gx, gy] = project(0, 2.7, -3);
  const radial = ctx.createRadialGradient(gx, gy, 2, gx, gy, 125);
  radial.addColorStop(0, `${glow}66`); radial.addColorStop(1, `${glow}00`);
  ctx.fillStyle = radial; ctx.beginPath(); ctx.arc(gx, gy, 125, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 20; i++) {
    const px = (i * 83 + time * (7 + i % 4)) % W;
    const py = (i * 47 + Math.sin(time * .8 + i) * 18 + 110) % 700;
    ctx.globalAlpha = .18 + (i % 3) * .1; ctx.fillStyle = i % 2 ? '#ffffff' : glow;
    ctx.fillRect(px, py, 2, 2);
  }
  ctx.restore();
}

export function drawScene(canvas, scene, sceneIndex = 0, time = 0, totalProgress = 0) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const scale = Math.min(canvas.width / W, canvas.height / H);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const palette = PALETTES[scene?.mood] || PALETTES.mystery;
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, palette.sky1); sky.addColorStop(.54, palette.sky2); sky.addColorStop(1, palette.ground);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  const [moonX, moonY] = project(3.8, 5.5, -4.5);
  ctx.fillStyle = '#ffffff22'; ctx.beginPath(); ctx.arc(moonX, moonY, 48, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f1e8d5'; ctx.beginPath(); ctx.arc(moonX, moonY, 25, 0, Math.PI * 2); ctx.fill();
  drawEnvironment(ctx, scene || {}, palette, time);
  // Ground plane and perspective grid.
  const groundTop = project(-5, 0, -5)[1];
  const ground = ctx.createLinearGradient(0, groundTop, 0, H);
  ground.addColorStop(0, palette.ground); ground.addColorStop(1, '#111622');
  ctx.fillStyle = ground; ctx.fillRect(0, groundTop, W, H - groundTop);
  ctx.strokeStyle = '#ffffff12'; ctx.lineWidth = 1;
  for (let i = -7; i <= 7; i++) {
    let a = project(i, 0, -5), b = project(i, 0, 7), c = project(-7, 0, i), d = project(7, 0, i);
    ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.moveTo(...c); ctx.lineTo(...d); ctx.stroke();
  }
  // Re-draw environment props above the ground plane.
  drawEnvironment(ctx, scene || {}, palette, time);
  const leadX = Math.sin(time * .65) * .28 - .65;
  const partnerX = Math.cos(time * .55) * .22 + .78;
  drawAvatar(ctx, leadX, .1, scene?.accent || '#7769c9', '#f2c7a5', scene?.lead || 'Alex', time, 0);
  drawAvatar(ctx, partnerX, -.8, '#397d89', '#d6a77e', scene?.partner || 'Mia', time + .8, 1);
  // Focus beam / cinematic vignette.
  const vignette = ctx.createRadialGradient(W / 2, H * .48, 170, W / 2, H * .48, 600);
  vignette.addColorStop(0, '#00000000'); vignette.addColorStop(1, '#050711aa');
  ctx.fillStyle = vignette; ctx.fillRect(0, 0, W, H);
  // Story caption is intentionally burned into the video.
  const caption = (scene?.caption || '').toUpperCase();
  if (caption) {
    ctx.save(); ctx.font = '800 26px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const words = caption.split(' '); const lines = []; let line = '';
    for (const word of words) { const next = line ? `${line} ${word}` : word; if (ctx.measureText(next).width > 450 && line) { lines.push(line); line = word; } else line = next; }
    if (line) lines.push(line);
    const baseY = 745 - (lines.length - 1) * 17;
    ctx.fillStyle = '#090b13aa'; ctx.fillRect(23, baseY - 25, 494, lines.length * 37 + 22);
    ctx.strokeStyle = `${palette.glow}99`; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(34, baseY - 15); ctx.lineTo(34, baseY + lines.length * 36 - 10); ctx.stroke();
    ctx.lineWidth = 5; ctx.strokeStyle = '#10101a'; ctx.fillStyle = '#fff';
    lines.forEach((lineText, index) => { ctx.strokeText(lineText, W / 2, baseY + index * 36); ctx.fillText(lineText, W / 2, baseY + index * 36); });
    ctx.restore();
  }
  // Tiny progress motif.
  ctx.fillStyle = '#ffffff55'; ctx.fillRect(28, 35, W - 56, 3);
  ctx.fillStyle = palette.glow; ctx.fillRect(28, 35, (W - 56) * Math.max(0, Math.min(1, totalProgress)), 3);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
