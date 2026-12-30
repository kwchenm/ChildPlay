// ===== 豆豆下樓梯：遊戲核心（物理、平台、道具、繪圖） =====
const Game = (() => {
  const W = 480, H = 800;
  const WALL = 14;                 // 左右牆寬
  const CEIL_Y = 92, SPIKE_H = 22; // 頂部尖刺
  const HEAD_R = 30, HEAD_DY = 68, TOTAL_H = 106, HERO_H = 116; // 主角尺寸（從腳底算起）
  const FOOT_HALF = 14;            // 站立/落地判定的左右寬容度（兩者共用，避免卡空中閃爍）
  const MOVE = 240, GRAV = 1500, MAX_FALL = 560;
  const SPRING_V = -650, CONVEYOR_V = 70;
  const EXPR_DUR = 0.9, INV_DUR = 1.2, MAX_HEARTS = 5, REVIVE_HEARTS = 3;

  const MODES = {
    easy: {
      speed: f => Math.min(30 + f * 0.25, 50),
      gap: 110, width: f => [140, 175],
      weights: f => ({ normal: 56, spring: 12, conveyor: 12, cloud: 12, spike: 4 }),
      heart: 0.30, cloudTime: 0.8, floorScore: 10,
      ceilInv: 2.5, rescueMin: 250, revives: 1, // 頂刺：無敵秒數；救援時至少往下放 250 像素（放太近會馬上又撞到）；復活次數
    },
    normal: {
      speed: f => Math.min(66 + f * 0.9, 175),
      gap: 100, width: f => { const k = Math.min(f, 80) * 0.3; return [102 - k, 135 - k]; },
      weights: f => ({ normal: 40, spring: 12, conveyor: 16, cloud: 14, spike: 16 + Math.min(f * 0.15, 12) }),
      heart: 0.08, cloudTime: 0.45, floorScore: 10,
      ceilInv: 2, revives: 0,
    },
  };

  let canvas, g, cfg, modeName = 'easy';
  let state = 'idle'; // idle | play | dying | over
  let paused = false;
  let platforms = [], particles = [], texts = [], deco = [];
  let player = null, input = { left: false, right: false };
  let floor = 0, score = 0, hearts = MAX_HEARTS, time = 0, nextId = 0, lastSpike = false;
  let shakeT = 0, dyingT = 0, bgOff = 0, revivesLeft = 0;
  const cb = { hud: () => {}, over: () => {} };

  const rand = (a, b) => a + Math.random() * (b - a);

  // ---------- 平台產生 ----------
  function pickType() {
    if (nextId < 5) return 'normal';
    const w = cfg.weights(floor);
    if (lastSpike) { w.spike = 0; if (modeName === 'easy') return 'normal'; }
    let tot = 0; for (const k in w) tot += w[k];
    let r = Math.random() * tot;
    for (const k in w) { r -= w[k]; if (r <= 0) return k; }
    return 'normal';
  }

  function makePlatform(y, opts = {}) {
    const [w0, w1] = cfg.width(floor);
    const w = opts.w || rand(w0, w1);
    const type = opts.type || pickType();
    lastSpike = type === 'spike';
    const p = {
      id: nextId++, y, prevY: y, w, type,
      x: opts.x || rand(WALL + w / 2 + 4, W - WALL - w / 2 - 4),
      h: 18, dir: Math.random() < 0.5 ? -1 : 1, timer: -1, gone: false, alpha: 1,
      squish: 0, smile: 0, variant: Math.random() < 0.5 ? 'cloud' : 'cookie', heart: null,
    };
    if ((type === 'normal' || type === 'conveyor') && p.id > 2 && Math.random() < cfg.heart) {
      p.heart = { ox: rand(-w / 2 + 22, w / 2 - 22), ph: Math.random() * 6 };
    }
    platforms.push(p);
    return p;
  }

  function resetWorld() {
    platforms = []; particles = []; texts = []; nextId = 0; lastSpike = false;
    makePlatform(380, { x: W / 2, w: 210, type: 'normal' });
    let y = 380;
    while (y < H + 140) { y += cfg.gap; makePlatform(y); }
    deco = [];
    for (let i = 0; i < 14; i++) deco.push({ x: rand(30, W - 30), y: rand(0, H), k: i % 3, s: rand(0.6, 1.2) });
  }

  // ---------- 開始 / 結束 ----------
  function start(mode) {
    modeName = mode; cfg = MODES[mode];
    floor = 0; score = 0; hearts = MAX_HEARTS; time = 0; shakeT = 0; paused = false;
    revivesLeft = cfg.revives;
    resetWorld();
    const first = platforms[0];
    player = {
      x: first.x, y: first.y, vy: 0, onP: first, facing: 1, walkT: 0,
      expr: 'normal', exprT: 0, inv: 0, moving: false, dance: null,
    };
    state = 'play';
    emitHud();
  }

  function emitHud(pop) { cb.hud({ floor, score, hearts, maxHearts: MAX_HEARTS, pop }); }

  function setExpr(e) { player.expr = e; player.exprT = 0; }

  function hurt(inv = INV_DUR) {
    if (player.inv > 0 || state !== 'play') return;
    hearts = Math.max(0, hearts - 1);
    player.inv = inv;
    setExpr('hurt');
    shakeT = 0.35;
    Sound.sfx.hurt();
    for (let i = 0; i < 8; i++) particles.push({ type: 'star', x: player.x, y: player.y - HEAD_DY, vx: rand(-160, 160), vy: rand(-220, -60), life: 0.7, max: 0.7, size: rand(6, 10), rot: 0 });
    if (hearts <= 0 && revivesLeft > 0) revive();
    emitHud('hurt');
    if (hearts <= 0) { state = 'dying'; dyingT = 0; }
  }

  // 輕鬆模式：第一次心扣光時復活，回滿 3 顆心
  function revive() {
    revivesLeft--;
    hearts = REVIVE_HEARTS;
    player.inv = Math.max(player.inv, 2.5);
    Sound.sfx.heart();
    texts.push({ x: W / 2, y: H * 0.4, vy: -25, life: 2.2, max: 2.2, text: '復活！再加油！', color: '#ff4d94', size: 42 });
  }

  // 輕鬆模式撞到頂部尖刺：直接放到下方的安全平台
  function rescueBelow() {
    const P = player;
    const below = platforms.filter(p => !p.gone && p.y >= P.y + Math.max(cfg.rescueMin, 1) && p.y < H - 40)
      .sort((a, b) => a.y - b.y);
    const target = below.find(p => p.type === 'normal') || below[0];
    if (!target) return false;
    if (target.type !== 'normal') target.type = 'normal'; // 下方剛好沒有安全平台時，把最近的變成安全的
    target.heart = null;
    P.x = target.x; P.y = target.y; P.vy = 0; P.onP = target;
    if (target.id > floor) { floor = target.id; score += cfg.floorScore; emitHud(); }
    for (let i = 0; i < 12; i++) particles.push({ type: 'spark', x: P.x, y: P.y - 40, vx: rand(-120, 120), vy: rand(-160, 40), life: 0.6, max: 0.6, size: rand(4, 8), rot: 0 });
    return true;
  }

  // 跳一段目前裝備的舞（只是動畫，不影響移動）
  function startDance(dur = 2) {
    if (state !== 'play' || paused || !player) return false;
    player.dance = { t: 0, dur };
    return true;
  }

  function collectHeart(hx, hy) {
    let gain;
    if (hearts < MAX_HEARTS) { hearts++; gain = 10; } else { gain = 30; }
    score += gain;
    setExpr('happy');
    startDance(1.2);
    Sound.sfx.heart();
    for (let i = 0; i < 16; i++) {
      particles.push({ type: 'heart', x: player.x + rand(-20, 20), y: player.y - HEAD_DY + rand(-10, 10),
        vx: rand(-110, 110), vy: rand(-260, -90), life: rand(0.8, 1.3), max: 1.3, size: rand(8, 15), rot: rand(-0.5, 0.5) });
    }
    for (let i = 0; i < 6; i++) particles.push({ type: 'spark', x: hx, y: hy, vx: rand(-150, 150), vy: rand(-150, 50), life: 0.5, max: 0.5, size: rand(4, 8), rot: 0 });
    texts.push({ x: player.x - 30, y: player.y - TOTAL_H - 10, vy: -70, life: 1.2, max: 1.2, text: '+' + gain, color: '#ff4d94', size: 34 });
    texts.push({ x: player.x + 34, y: player.y - TOTAL_H + 14, vy: -55, life: 1.3, max: 1.3, text: '好棒！', color: '#ff9f1c', size: 28 });
    emitHud('heart');
  }

  function respawnAfterFall() {
    // 掉出畫面：扣 1 顆心，放回畫面中間的安全平台（幼兒友善，不直接結束）
    hurt();
    if (state !== 'play') { player.y = H + 200; return; }
    let target = platforms.filter(p => !p.gone && p.type !== 'spike' && p.type !== 'cloud' && p.y > H * 0.35 && p.y < H * 0.7)
      .sort((a, b) => Math.abs(a.y - H * 0.5) - Math.abs(b.y - H * 0.5))[0];
    if (!target) target = makePlatform(H * 0.5, { type: 'normal', x: W / 2, w: 170 });
    target.heart = null;
    player.x = target.x; player.y = target.y; player.vy = 0; player.onP = target;
    for (let i = 0; i < 12; i++) particles.push({ type: 'spark', x: player.x, y: player.y - 40, vx: rand(-120, 120), vy: rand(-160, 40), life: 0.6, max: 0.6, size: rand(4, 8), rot: 0 });
  }

  function land(p) {
    player.onP = p; player.y = p.y; player.vy = 0;
    if (p.id > floor) {
      floor = p.id; score += cfg.floorScore; emitHud();
    }
    switch (p.type) {
      case 'spike': hurt(); break;
      case 'spring':
        player.onP = null; player.vy = SPRING_V; p.squish = 1; p.smile = 0.8;
        Sound.sfx.spring();
        break;
      case 'cloud':
        if (p.timer < 0) p.timer = cfg.cloudTime;
        Sound.sfx.land();
        break;
      default: Sound.sfx.land();
    }
  }

  // ---------- 更新 ----------
  function updateWorld(dt, speed) {
    bgOff += speed * dt * 0.35;
    for (const d of deco) { d.y -= speed * dt * 0.35 * d.s; if (d.y < -30) { d.y = H + 30; d.x = rand(30, W - 30); } }
    for (const p of platforms) {
      p.prevY = p.y; p.y -= speed * dt;
      p.squish = Math.max(0, p.squish - dt * 4);
      p.smile = Math.max(0, p.smile - dt);
      if (p.timer >= 0 && !p.gone) {
        p.timer -= dt;
        if (p.timer <= 0) {
          p.gone = true; Sound.sfx.poof();
          for (let i = 0; i < 12; i++) particles.push({ type: 'crumb', x: p.x + rand(-p.w / 2, p.w / 2), y: p.y + rand(0, 10),
            vx: rand(-60, 60), vy: rand(-80, 20), life: 0.8, max: 0.8, size: rand(5, 10), rot: 0, color: p.variant === 'cloud' ? '#ffffff' : '#e0a060' });
        }
      }
      if (p.gone) p.alpha = Math.max(0, p.alpha - dt * 4);
    }
    platforms = platforms.filter(p => p.y > CEIL_Y - 40 && !(p.gone && p.alpha <= 0));
    let lastY = platforms.reduce((m, p) => Math.max(m, p.y), 0);
    while (lastY < H + 140) { lastY += cfg.gap; makePlatform(lastY); }
  }

  function updatePlayer(dt) {
    const P = player;
    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    let vx = dir * MOVE;
    if (dir) P.facing = dir;
    if (P.onP && P.onP.type === 'conveyor') vx += P.onP.dir * CONVEYOR_V;
    P.moving = dir !== 0;
    P.x = Math.max(WALL + 14, Math.min(W - WALL - 14, P.x + vx * dt));
    if (P.moving) P.walkT += dt;

    if (P.onP) {
      const p = P.onP;
      if (p.gone || Math.abs(P.x - p.x) > p.w / 2 + FOOT_HALF) { P.onP = null; P.vy = 0; }
      else P.y = p.y;
    }
    if (!P.onP) {
      const prevFeet = P.y;
      P.vy = Math.min(P.vy + GRAV * dt, MAX_FALL);
      P.y += P.vy * dt;
      let best = null;
      for (const p of platforms) {
        if (p.gone) continue;
        if (prevFeet - p.prevY <= 0.5 && P.y - p.y >= 0 && Math.abs(P.x - p.x) <= p.w / 2 + FOOT_HALF) {
          if (!best || p.y < best.y) best = p;
        }
      }
      if (best) land(best);
    }

    // 頂部尖刺
    if (P.y - TOTAL_H < CEIL_Y + SPIKE_H - 4) {
      hurt(cfg.ceilInv);
      if (state !== 'play' || cfg.rescueMin === undefined || !rescueBelow()) {
        P.onP = null;
        P.y = CEIL_Y + SPIKE_H + TOTAL_H + 2;
        P.vy = Math.max(P.vy, 160);
      }
    }

    // 吃愛心
    for (const p of platforms) {
      if (!p.heart) continue;
      const hx = p.x + p.heart.ox, hy = p.y - 26;
      if (Math.hypot(hx - P.x, hy - (P.y - 50)) < 46) { p.heart = null; collectHeart(hx, hy); }
    }

    // 掉出畫面底部
    if (P.y - TOTAL_H > H + 10) respawnAfterFall();

    P.inv = Math.max(0, P.inv - dt);
    if (P.dance && (P.dance.t += dt) >= P.dance.dur) P.dance = null;
    if (P.expr !== 'normal') { P.exprT += dt; if (P.exprT >= EXPR_DUR) P.expr = 'normal'; }
  }

  function updateFx(dt) {
    for (const q of particles) {
      q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt;
      if (q.type === 'heart') { q.vy -= 40 * dt; q.vx *= 0.98; } else q.vy += 400 * dt;
      q.rot += dt * 3;
    }
    particles = particles.filter(q => q.life > 0);
    for (const t of texts) { t.life -= dt; t.y += t.vy * dt; }
    texts = texts.filter(t => t.life > 0);
    shakeT = Math.max(0, shakeT - dt);
  }

  function update(dt) {
    time += dt;
    if (state === 'idle' || state === 'over') {
      updateWorld(dt, 40); updateFx(dt);
      return;
    }
    if (state === 'play') {
      updateWorld(dt, cfg.speed(floor));
      updatePlayer(dt);
    } else if (state === 'dying') {
      dyingT += dt;
      if (player.expr !== 'normal') player.exprT = Math.min(player.exprT + dt, EXPR_DUR - 0.01);
      if (dyingT > 1.1) {
        state = 'over';
        Sound.sfx.over();
        cb.over({ floor, score, mode: modeName });
      }
    }
    updateFx(dt);
  }

  // ---------- 繪圖 ----------
  function roundRect(x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }

  function heartPath(x, y, s) {
    g.beginPath();
    g.moveTo(x, y + s * 0.35);
    g.bezierCurveTo(x - s * 1.1, y - s * 0.4, x - s * 0.5, y - s * 1.1, x, y - s * 0.45);
    g.bezierCurveTo(x + s * 0.5, y - s * 1.1, x + s * 1.1, y - s * 0.4, x, y + s * 0.35);
    g.closePath();
  }

  function drawBackground() {
    const bg = Art.img.bg;
    if (bg) {
      const h = W * bg.height / bg.width;
      for (let y = -(bgOff % h); y < H; y += h) g.drawImage(bg, 0, y, W, h + 1);
      g.fillStyle = 'rgba(255,250,235,.24)'; g.fillRect(0, 0, W, H);
    } else {
      const grd = g.createLinearGradient(0, 0, 0, H);
      grd.addColorStop(0, '#cfe6e2'); grd.addColorStop(1, '#f5ead2');
      g.fillStyle = grd; g.fillRect(0, 0, W, H);
    }
    // 飄落的桃花瓣
    for (const d of deco) {
      g.save(); g.translate(d.x + Math.sin(time * 1.2 + d.s * 9) * 14, d.y); g.rotate(time * d.s + d.k);
      g.fillStyle = 'rgba(255,170,195,.85)';
      g.beginPath(); g.ellipse(0, 0, 7 * d.s, 4 * d.s, 0, 0, 7); g.fill();
      g.restore();
    }
  }

  function drawCeiling() {
    // 上方遮底（深藍 + 金邊，HUD 放在這裡）
    g.fillStyle = 'rgba(20,28,48,.9)'; g.fillRect(0, 0, W, CEIL_Y - 8);
    g.fillStyle = '#c9a45c'; g.fillRect(0, CEIL_Y - 10, W, 3);
    const sp = Art.img.spike;
    if (sp) {
      g.save(); g.translate(0, CEIL_Y + SPIKE_H); g.scale(1, -1);   // 倒過來讓刺朝下
      for (let i = 0; i < 2; i++) g.drawImage(sp, i * W / 2 - 3, 0, W / 2 + 6, SPIKE_H + 9);
      g.restore();
      return;
    }
    const n = 20, sw = W / n;
    g.fillStyle = '#6b7280';
    for (let i = 0; i < n; i++) {
      g.beginPath(); g.moveTo(i * sw + 1, CEIL_Y - 8); g.lineTo(i * sw + sw / 2, CEIL_Y + SPIKE_H); g.lineTo((i + 1) * sw - 1, CEIL_Y - 8); g.fill();
    }
  }

  // 手繪平台：top 是「站立面」在圖片高度中的比例
  const SKIN = {
    wood: { h: 42, top: 0.3 }, stone: { h: 40, top: 0.22 }, conveyor: { h: 36, top: 0.3 },
    cloud: { h: 36, top: 0.3 }, drum: { h: 38, top: 0.24 }, spike: { h: 36, top: 0.2 },
  };
  function platformSkin(p) {
    if (p.type === 'normal') return p.variant === 'cloud' ? 'wood' : 'stone';
    return p.type === 'spring' ? 'drum' : p.type;
  }
  function drawPainted(p) {
    const name = platformSkin(p), im = Art.img[name];
    if (!im) return false;
    const { h, top } = SKIN[name], w = p.w * 1.08, x = p.x - w / 2;
    const sq = name === 'drum' ? p.squish * 9 : 0;
    const wob = name === 'cloud' && p.timer >= 0 ? Math.sin(time * 50) * 2.5 : 0;
    if (name === 'cloud' && p.timer >= 0) g.globalAlpha = p.alpha * (0.45 + 0.55 * Math.max(0, p.timer) / cfg.cloudTime);
    if (name === 'spike') { g.shadowColor = '#ff2d2d'; g.shadowBlur = 16; }   // 危險：紅色光暈
    g.drawImage(im, x + wob, p.y - h * top + sq, w, h - sq);
    g.shadowBlur = 0;
    if (name === 'conveyor') { // 流動箭頭，讓小朋友看得懂方向
      const ph = ((time * CONVEYOR_V * p.dir) % 30 + 30) % 30;
      g.save(); g.beginPath(); g.rect(p.x - p.w / 2 + 8, p.y - 8, p.w - 16, 16); g.clip();
      g.lineWidth = 4; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = 'rgba(255,240,170,.95)';
      for (let ax = p.x - p.w / 2 - 30 + ph; ax < p.x + p.w / 2 + 30; ax += 30) {
        g.beginPath(); g.moveTo(ax - 4 * p.dir, p.y - 5); g.lineTo(ax + 3 * p.dir, p.y); g.lineTo(ax - 4 * p.dir, p.y + 5); g.stroke();
      }
      g.restore();
    }
    return true;
  }

  function drawPlatform(p) {
    const x = p.x - p.w / 2, y = p.y, w = p.w, h = p.h;
    g.save(); g.globalAlpha = p.alpha;
    if (!drawPainted(p)) switch (p.type) {
      case 'normal': {
        g.fillStyle = '#c98b4f'; roundRect(x, y + 4, w, h, 8); g.fill();
        g.strokeStyle = '#a9703c'; g.lineWidth = 2;
        for (let i = 1; i < w / 30; i++) { g.beginPath(); g.moveTo(x + i * 30, y + 8); g.lineTo(x + i * 30, y + h + 2); g.stroke(); }
        g.fillStyle = '#7ed957'; roundRect(x - 2, y, w + 4, 9, 5); g.fill();
        for (let i = 0; i < w; i += 9) { g.beginPath(); g.moveTo(x + i, y + 8); g.lineTo(x + i + 4, y + 13); g.lineTo(x + i + 8, y + 8); g.fill(); }
        // 小花
        for (const fx of [0.2, 0.75]) {
          g.fillStyle = '#ff8fab'; g.beginPath(); g.arc(x + w * fx, y - 1, 4, 0, 7); g.fill();
          g.fillStyle = '#ffe066'; g.beginPath(); g.arc(x + w * fx, y - 1, 1.8, 0, 7); g.fill();
        }
        break;
      }
      case 'spring': {
        const sq = p.squish * 8;
        g.strokeStyle = '#9aa5b1'; g.lineWidth = 4;
        for (const sx of [0.25, 0.75]) {
          g.beginPath();
          for (let i = 0; i <= 6; i++) g.lineTo(x + w * sx + (i % 2 ? 8 : -8), y + 6 + sq + i * ((12 - sq) / 6));
          g.stroke();
        }
        g.fillStyle = '#ffd43b'; roundRect(x, y + sq, w, 10, 5); g.fill();
        g.fillStyle = '#ffa94d'; roundRect(x + 4, y + 16, w - 8, 6, 3); g.fill();
        // 笑臉
        const cx = p.x, cy = y + 5 + sq;
        g.fillStyle = '#5c3b1e';
        if (p.smile > 0) {
          g.lineWidth = 2.5; g.strokeStyle = '#5c3b1e';
          g.beginPath(); g.arc(cx - 10, cy + 1, 3, Math.PI, 0); g.stroke();
          g.beginPath(); g.arc(cx + 10, cy + 1, 3, Math.PI, 0); g.stroke();
          g.beginPath(); g.arc(cx, cy, 5, 0, Math.PI); g.fillStyle = '#e8590c'; g.fill();
        } else {
          g.beginPath(); g.arc(cx - 10, cy, 2, 0, 7); g.arc(cx + 10, cy, 2, 0, 7); g.fill();
          g.lineWidth = 2; g.strokeStyle = '#5c3b1e'; g.beginPath(); g.arc(cx, cy, 4, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
        }
        break;
      }
      case 'conveyor': {
        g.fillStyle = '#63e6be'; roundRect(x, y, w, h, 9); g.fill();
        g.save(); roundRect(x + 3, y + 3, w - 6, h - 6, 6); g.clip();
        const ph = ((time * CONVEYOR_V * p.dir) % 24 + 24) % 24;
        g.fillStyle = '#c3fae8';
        for (let i = -24; i < w + 24; i += 24) {
          const ax = x + i + ph;
          g.beginPath();
          if (p.dir > 0) { g.moveTo(ax, y + 4); g.lineTo(ax + 8, y + h / 2); g.lineTo(ax, y + h - 4); g.lineTo(ax + 5, y + h / 2); }
          else { g.moveTo(ax + 8, y + 4); g.lineTo(ax, y + h / 2); g.lineTo(ax + 8, y + h - 4); g.lineTo(ax + 3, y + h / 2); }
          g.fill();
        }
        g.restore();
        g.fillStyle = '#20c997';
        g.beginPath(); g.arc(x + 6, y + h / 2, 5, 0, 7); g.arc(x + w - 6, y + h / 2, 5, 0, 7); g.fill();
        break;
      }
      case 'cloud': {
        const wob = p.timer >= 0 ? Math.sin(time * 50) * 2 : 0;
        g.translate(wob, 0);
        if (p.variant === 'cloud') {
          g.fillStyle = '#ffffff'; g.strokeStyle = '#bde0fe'; g.lineWidth = 3;
          g.beginPath();
          const n = Math.max(3, Math.round(w / 32));
          for (let i = 0; i < n; i++) g.arc(x + 14 + i * (w - 28) / (n - 1), y + 9, 13, 0, 7);
          g.fill(); g.stroke();
          g.fillRect(x + 12, y + 4, w - 24, 16);
          g.fillStyle = '#ffb3c7'; g.beginPath(); g.arc(p.x - 12, y + 12, 3, 0, 7); g.arc(p.x + 12, y + 12, 3, 0, 7); g.fill();
        } else {
          g.fillStyle = '#e8b36a'; roundRect(x, y, w, h, 9); g.fill();
          g.strokeStyle = '#c98b3c'; g.lineWidth = 2; roundRect(x + 3, y + 3, w - 6, h - 6, 6); g.stroke();
          g.fillStyle = '#7a4a26';
          for (let i = 12; i < w - 8; i += 22) { g.beginPath(); g.arc(x + i, y + 7 + (i % 3), 2.5, 0, 7); g.fill(); }
        }
        if (p.timer >= 0) { // 快消失的提示
          g.fillStyle = 'rgba(255,255,255,.5)'; g.globalAlpha = p.alpha * (1 - p.timer / cfg.cloudTime) * 0.8;
          roundRect(x, y, w, h, 9); g.fill();
        }
        break;
      }
      case 'spike': {
        g.fillStyle = '#b197fc'; roundRect(x, y + 6, w, h - 4, 8); g.fill();
        const n = Math.max(3, Math.floor(w / 18)), sw = w / n;
        for (let i = 0; i < n; i++) {
          g.fillStyle = i % 2 ? '#ffffff' : '#ffe3ef';
          g.beginPath(); g.moveTo(x + i * sw + 1, y + 8); g.lineTo(x + i * sw + sw / 2, y - 8); g.lineTo(x + (i + 1) * sw - 1, y + 8); g.closePath(); g.fill();
          g.strokeStyle = '#f783ac'; g.lineWidth = 1.5; g.stroke();
        }
        g.fillStyle = '#7048e8'; g.font = 'bold 11px sans-serif'; g.textAlign = 'center'; g.fillText('小心', p.x, y + 18);
        break;
      }
    }
    g.restore();

    if (p.heart && !p.gone) {
      const bob = Math.sin(time * 4 + p.heart.ph) * 4, s = 1 + Math.sin(time * 6 + p.heart.ph) * 0.06;
      const hx = p.x + p.heart.ox, hy = p.y - 26 + bob;
      g.save(); g.globalAlpha = 0.35; g.fillStyle = '#fff';
      g.beginPath(); g.arc(hx, hy - 4, 22, 0, 7); g.fill(); g.restore();
      if (Art.img.heart) {
        const hw = 46 * s, hh = hw * Art.img.heart.height / Art.img.heart.width;
        g.drawImage(Art.img.heart, hx - hw / 2, hy - 4 - hh / 2, hw, hh);
        return;
      }
      heartPath(hx, hy, 20 * s); g.fillStyle = '#ff4d6d'; g.fill();
      g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke();
      g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.ellipse(hx - 7 * s, hy - 9 * s, 4, 2.5, -0.6, 0, 7); g.fill();
    }
  }

  function drawPlayer() {
    const P = player;
    if (P.inv > 0 && state === 'play' && Math.floor(time * 14) % 2 === 0) g.globalAlpha = 0.4;
    const x = P.x, y = P.y, falling = !P.onP;
    const sw = P.moving && !falling ? Math.sin(P.walkT * 14) : 0;
    const flutter = falling ? Math.sin(time * 22) : 0;

    if (Avatar.useArt()) {
      let pose = 'stand';
      if (falling) pose = 'fall';
      else if (P.moving) pose = Math.floor(P.walkT * 7) % 2 ? 'walk1' : 'walk2';
      Avatar.drawBody(g, x, y + 4, HERO_H, { expr: P.expr, p: P.exprT / EXPR_DUR, time, pose, dance: falling ? null : P.dance });
      g.globalAlpha = 1;
      return;
    }

    g.lineCap = 'round';
    // 腿
    g.strokeStyle = '#ffd1b0'; g.lineWidth = 6;
    for (const s of [-1, 1]) {
      const a = falling ? s * (0.35 + flutter * 0.15) : s * 0.12 + sw * 0.55 * s;
      const fx = x + s * 6 + Math.sin(a) * 13, fy = y - 13 + Math.cos(a) * 13;
      g.beginPath(); g.moveTo(x + s * 6, y - 14); g.lineTo(fx, fy); g.stroke();
      g.fillStyle = '#ff6b9a'; g.beginPath(); g.ellipse(fx + P.facing * 2, fy, 6, 4, 0, 0, 7); g.fill();
    }
    // 手臂
    g.strokeStyle = '#ffd1b0'; g.lineWidth = 5;
    for (const s of [-1, 1]) {
      let ax, ay;
      if (falling) { ax = x + s * 22; ay = y - 52 - Math.abs(flutter) * 6 + (s > 0 ? flutter : -flutter) * 3; }
      else { ax = x + s * 17 - sw * s * 4; ay = y - 26 + sw * s * 5; }
      g.beginPath(); g.moveTo(x + s * 9, y - 36); g.lineTo(ax, ay); g.stroke();
      g.fillStyle = '#ffd1b0'; g.beginPath(); g.arc(ax, ay, 3.5, 0, 7); g.fill();
    }
    // 洋裝（落下時裙擺飄動）
    const hem = falling ? 22 + flutter * 3 : 18 + Math.abs(sw) * 1.5;
    g.fillStyle = '#ff8fb8';
    g.beginPath(); g.moveTo(x - 9, y - 40); g.lineTo(x + 9, y - 40);
    g.lineTo(x + hem, y - 12 - (falling ? 4 : 0));
    for (let i = 1; i <= 4; i++) {
      const px = x + hem - (hem * 2) * i / 4;
      g.quadraticCurveTo(px + hem / 4, y - 7 - (falling ? Math.sin(time * 25 + i) * 3 : 0), px, y - 12 - (falling ? 4 : 0));
    }
    g.closePath(); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x - 4, y - 28, 2, 0, 7); g.arc(x + 4, y - 22, 2, 0, 7); g.arc(x - 3, y - 17, 2, 0, 7); g.fill();

    // 頭
    Avatar.drawHead(g, x, y - HEAD_DY, HEAD_R, {
      expr: P.expr, p: P.exprT / EXPR_DUR, time, blink: (time % 3.4) < 0.12,
    });
    g.globalAlpha = 1;
  }

  function drawFx() {
    for (const q of particles) {
      const a = Math.max(0, q.life / q.max);
      g.save(); g.globalAlpha = Math.min(1, a * 1.5);
      if (q.type === 'heart') {
        g.translate(q.x, q.y); g.rotate(q.rot * 0.2);
        heartPath(0, 0, q.size); g.fillStyle = '#ff6b9a'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
      } else if (q.type === 'star' || q.type === 'spark') {
        Avatar.star(g, q.x, q.y, q.size, q.rot, q.type === 'star' ? '#ffd43b' : '#fff3bf');
      } else {
        g.fillStyle = q.color; g.beginPath(); g.arc(q.x, q.y, q.size * a, 0, 7); g.fill();
      }
      g.restore();
    }
    for (const t of texts) {
      const a = Math.min(1, t.life / t.max * 2), sc = 1 + Math.max(0, (t.life - t.max + 0.2)) * 2;
      g.save(); g.globalAlpha = a; g.translate(t.x, t.y); g.scale(sc, sc);
      g.font = `bold ${t.size}px "Microsoft JhengHei","PingFang TC",sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 6; g.strokeStyle = '#fff'; g.strokeText(t.text, 0, 0);
      g.fillStyle = t.color; g.fillText(t.text, 0, 0);
      g.restore();
    }
  }

  function render() {
    g.save();
    if (shakeT > 0) g.translate(rand(-6, 6) * shakeT * 3, rand(-6, 6) * shakeT * 3);
    drawBackground();
    for (const p of platforms) drawPlatform(p);
    if (player && state !== 'idle' && state !== 'over') drawPlayer();
    drawFx();
    // 快碰到頂部尖刺時提醒小朋友往下跳
    if (player && state === 'play' && player.onP && player.y - TOTAL_H < CEIL_Y + SPIKE_H + 110) {
      const a = 0.6 + 0.4 * Math.sin(time * 10);
      g.save(); g.globalAlpha = a;
      g.fillStyle = 'rgba(255,90,90,.18)'; g.fillRect(0, CEIL_Y, W, 60);
      g.font = 'bold 26px "Microsoft JhengHei","PingFang TC",sans-serif'; g.textAlign = 'center';
      g.lineWidth = 6; g.strokeStyle = '#fff'; const tx = player.x < W / 2 ? player.x + 110 : player.x - 110;
      const ty = player.y - 40 + Math.sin(time * 8) * 5;
      g.strokeText('⬇ 往下跳！', tx, ty); g.fillStyle = '#ff5a5a'; g.fillText('⬇ 往下跳！', tx, ty);
      g.restore();
    }
    drawCeiling();
    g.restore();
  }

  // ---------- 主迴圈 ----------
  let last = 0;
  function loop(ts) {
    const dt = Math.min(1 / 30, (ts - last) / 1000 || 0);
    last = ts;
    if (!paused) update(dt);
    render();
    requestAnimationFrame(loop);
  }

  function init(c, callbacks) {
    canvas = c; g = c.getContext('2d');
    Object.assign(cb, callbacks);
    cfg = MODES.easy; resetWorld();
    requestAnimationFrame(t => { last = t; loop(t); });
  }

  return {
    init, start, input, dance: startDance,
    get state() { return state; },
    setPaused(v) { paused = v; },
    get paused() { return paused; },
    toIdle() { state = 'idle'; paused = false; player = null; cfg = MODES.easy; },
  };
})();
