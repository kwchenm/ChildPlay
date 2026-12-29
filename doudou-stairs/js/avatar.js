// ===== 豆豆頭像 + 表情動畫系統 =====
// 頭像來源優先順序：上傳的照片 > assets/ 資料夾裡的照片 > 程式自動畫的卡通小女孩
const Avatar = (() => {
  const STORE_KEY = 'doudouStairs.photo';
  const imgs = { normal: null, hurt: null, happy: null }; // 都是裁好的正方形 canvas
  let folderImgs = { normal: null, hurt: null, happy: null };
  let source = 'placeholder';

  function tryLoadOne(src) {
    return new Promise(res => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => res(null);
      im.src = src + '?v=' + Date.now(); // 換照片後不吃快取
    });
  }
  // 同一個名字 .png 或 .jpg 都可以
  async function tryLoad(src) {
    const base = src.replace(/\.png$/, '');
    return (await tryLoadOne(base + '.png')) || (await tryLoadOne(base + '.jpg')) || (await tryLoadOne(base + '.jpeg'));
  }

  // 各張照片的臉部位置（以照片寬高的比例表示）：x,y = 頭的中心，s = 裁切方形邊長佔照片寬度的比例
  // 換成別張照片時，只要改這裡的數字就能微調裁切位置
  const FACE = {
    normal: { x: 0.55, y: 0.225, s: 0.55 },
    happy:  { x: 0.69, y: 0.45,  s: 0.62 },
    hurt:   null,
    single: null,
  };

  function cropSquare(img, size = 256, face = null) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d');
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    let s, sx, sy;
    if (face) {
      s = Math.min(w, h, face.s * w);
      sx = face.x * w - s / 2; sy = face.y * h - s / 2;
    } else {
      // 沒指定時：直式照片臉通常在上方，取上方 40%；橫式取正中
      s = Math.min(w, h) * (h > w ? 0.62 : 1);
      sx = (w - s) / 2; sy = h > w ? h * 0.22 - s / 2 : (h - s) / 2;
    }
    sx = Math.max(0, Math.min(w - s, sx)); sy = Math.max(0, Math.min(h - s, sy));
    g.drawImage(img, sx, sy, s, s, 0, 0, size, size);
    return c;
  }

  // ---------- 照片後製：讓真人照片融入繪本風 ----------
  // 柔化 → 加飽和與暖色 → 色階簡化(像水彩/賽璐珞) → 描一圈淡淡的手繪線 → 邊緣淡入暖粉色，蓋掉雜亂背景
  function boxBlur(src, n, radius, passes) {
    let a = new Float32Array(n * n * 3), b = new Float32Array(n * n * 3);
    for (let i = 0, j = 0; i < src.length; i += 4, j += 3) { a[j] = src[i]; a[j + 1] = src[i + 1]; a[j + 2] = src[i + 2]; }
    const k = radius * 2 + 1;
    for (let p = 0; p < passes; p++) {
      for (let y = 0; y < n; y++) for (let ch = 0; ch < 3; ch++) {       // 水平
        let sum = 0;
        for (let x = -radius; x <= radius; x++) sum += a[(y * n + Math.min(n - 1, Math.max(0, x))) * 3 + ch];
        for (let x = 0; x < n; x++) {
          b[(y * n + x) * 3 + ch] = sum / k;
          sum += a[(y * n + Math.min(n - 1, x + radius + 1)) * 3 + ch] - a[(y * n + Math.max(0, x - radius)) * 3 + ch];
        }
      }
      for (let x = 0; x < n; x++) for (let ch = 0; ch < 3; ch++) {       // 垂直
        let sum = 0;
        for (let y = -radius; y <= radius; y++) sum += b[(Math.min(n - 1, Math.max(0, y)) * n + x) * 3 + ch];
        for (let y = 0; y < n; y++) {
          a[(y * n + x) * 3 + ch] = sum / k;
          sum += b[(Math.min(n - 1, y + radius + 1) * n + x) * 3 + ch] - b[(Math.max(0, y - radius) * n + x) * 3 + ch];
        }
      }
    }
    return a;
  }

  function stylize(c) {
    const n = c.width, g = c.getContext('2d');
    let img;
    try { img = g.getImageData(0, 0, n, n); }
    catch (e) { return c; } // 直接雙擊 index.html（file://）時瀏覽器會擋讀取像素，就保留原照片不做後製
    const d = img.data;
    const soft = boxBlur(d, n, 1, 1);                    // 輕柔化（去掉皮膚雜訊，保留五官）
    const lum = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) lum[i] = soft[i * 3] * 0.3 + soft[i * 3 + 1] * 0.59 + soft[i * 3 + 2] * 0.11;
    let mean = 0; for (let i = 0; i < n * n; i++) mean += lum[i]; mean /= n * n;
    const gain = Math.max(0.95, Math.min(1.6, 150 / mean));   // 自動曝光：太暗的照片提亮
    const LV = 255 / 9, ink = [92, 52, 36], bg = [255, 226, 214];
    const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x, j = i * 3;
      let r = soft[j], gg = soft[j + 1], b = soft[j + 2];
      const gray = lum[i];
      r = gray + (r - gray) * 1.28; gg = gray + (gg - gray) * 1.28; b = gray + (b - gray) * 1.28;   // 飽和
      r = r * 1.04 * gain + 10; gg = gg * 1.03 * gain + 7; b = b * gain + 2;                                         // 提亮 + 偏暖
      const pz = v => Math.round(Math.max(0, Math.min(255, v)) / LV) * LV;
      r = r * 0.6 + pz(r) * 0.4; gg = gg * 0.6 + pz(gg) * 0.4; b = b * 0.6 + pz(b) * 0.4;       // 色階簡化
      if (x > 0 && y > 0 && x < n - 1 && y < n - 1) {                                                // 手繪線（Sobel）
        const gx = -lum[i - n - 1] - 2 * lum[i - 1] - lum[i + n - 1] + lum[i - n + 1] + 2 * lum[i + 1] + lum[i + n + 1];
        const gy = -lum[i - n - 1] - 2 * lum[i - n] - lum[i - n + 1] + lum[i + n - 1] + 2 * lum[i + n] + lum[i + n + 1];
        const e = sm(70, 200, Math.hypot(gx, gy)) * 0.4;
        r += (ink[0] - r) * e; gg += (ink[1] - gg) * e; b += (ink[2] - b) * e;
      }
      const dist = Math.hypot(x - n / 2, y - n / 2) / (n / 2);                                       // 邊緣淡入暖粉色
      const t = sm(0.82, 1.0, dist) * 0.8;
      r += (bg[0] - r) * t; gg += (bg[1] - gg) * t; b += (bg[2] - b) * t;
      const k = i * 4;
      d[k] = r; d[k + 1] = gg; d[k + 2] = b; d[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  function applySources() {
    const saved = localStorage.getItem(STORE_KEY);
    if (saved && imgs._uploaded) {
      imgs.normal = imgs._uploaded; imgs.hurt = null; imgs.happy = null; source = 'upload';
    } else if (folderImgs.normal) {
      imgs.normal = folderImgs.normal; imgs.hurt = folderImgs.hurt; imgs.happy = folderImgs.happy; source = 'folder';
    } else {
      imgs.normal = imgs.hurt = imgs.happy = null; source = 'placeholder';
    }
  }

  async function load() {
    const [single, nNormal, nHurt, nHappy] = await Promise.all([
      tryLoad('assets/doudou.png'), tryLoad('assets/doudou_normal.png'),
      tryLoad('assets/doudou_hurt.png'), tryLoad('assets/doudou_happy.png'),
    ]);
    const base = nNormal || single;
    folderImgs = {
      normal: base ? stylize(cropSquare(base, 256, nNormal ? FACE.normal : FACE.single)) : null,
      hurt: base && nHurt ? stylize(cropSquare(nHurt, 256, FACE.hurt)) : null,
      happy: base && nHappy ? stylize(cropSquare(nHappy, 256, FACE.happy)) : null,
    };
    const saved = localStorage.getItem(STORE_KEY);
    if (saved) {
      const im = await tryLoadData(saved);
      if (im) imgs._uploaded = stylize(cropSquare(im)); else localStorage.removeItem(STORE_KEY);
    }
    applySources();
  }

  function tryLoadData(dataUrl) {
    return new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = dataUrl; });
  }

  async function setPhotoFromFile(file) {
    const dataUrl = await new Promise((res, rej) => {
      const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file);
    });
    const im = await tryLoadData(dataUrl);
    if (!im) throw new Error('bad image');
    const sq = cropSquare(im, 320);
    // 記起來的是裁好但還沒後製的版本，之後讀取時再套一次風格
    try { localStorage.setItem(STORE_KEY, sq.toDataURL('image/jpeg', 0.88)); } catch (e) { /* 空間不足就只在這次有效 */ }
    imgs._uploaded = stylize(sq);
    applySources();
  }

  function reset() { localStorage.removeItem(STORE_KEY); imgs._uploaded = null; applySources(); }

  // ---------- 繪圖小工具 ----------
  function star(g, x, y, r, rot, color) {
    g.save(); g.translate(x, y); g.rotate(rot); g.beginPath();
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 ? r * 0.45 : r, a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    g.closePath(); g.fillStyle = color; g.fill();
    g.lineWidth = r * 0.18; g.strokeStyle = '#fff'; g.stroke(); g.restore();
  }
  function drop(g, x, y, r, color) {
    g.save(); g.translate(x, y); g.beginPath();
    g.moveTo(0, -r * 1.6);
    g.bezierCurveTo(r * 1.1, -r * 0.2, r, r, 0, r);
    g.bezierCurveTo(-r, r, -r * 1.1, -r * 0.2, 0, -r * 1.6);
    g.fillStyle = color; g.fill(); g.lineWidth = r * 0.25; g.strokeStyle = '#fff'; g.stroke();
    g.beginPath(); g.arc(-r * 0.3, 0, r * 0.25, 0, 7); g.fillStyle = 'rgba(255,255,255,.8)'; g.fill();
    g.restore();
  }
  function bubble(g, x, y, text, size) {
    g.save(); g.font = `bold ${size}px "Microsoft JhengHei","PingFang TC",sans-serif`;
    const w = g.measureText(text).width + size * 0.9, h = size * 1.5;
    g.fillStyle = '#fff'; g.strokeStyle = '#ff6b6b'; g.lineWidth = size * 0.14;
    g.beginPath(); g.roundRect ? g.roundRect(x - w / 2, y - h / 2, w, h, h / 2) : g.rect(x - w / 2, y - h / 2, w, h);
    g.fill(); g.stroke();
    g.beginPath(); g.moveTo(x - w * 0.25, y + h / 2 - 2); g.lineTo(x - w * 0.38, y + h / 2 + size * 0.5); g.lineTo(x - w * 0.08, y + h / 2 - 2);
    g.fill(); g.stroke();
    g.fillStyle = '#ff4d4d'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x, y + 1);
    g.restore();
  }

  // ---------- 程式繪製的卡通小女孩（沒有照片時使用） ----------
  function drawCartoon(g, r, expr, time, blink) {
    // 後髮
    g.fillStyle = '#5b3a29';
    g.beginPath(); g.arc(0, -r * 0.05, r * 1.02, 0, Math.PI * 2); g.fill();
    // 雙馬尾
    for (const s of [-1, 1]) {
      const sway = Math.sin(time * 4 + s) * 0.08;
      g.save(); g.translate(s * r * 0.95, -r * 0.2); g.rotate(s * (0.5 + sway));
      g.beginPath(); g.ellipse(0, r * 0.35, r * 0.28, r * 0.48, 0, 0, Math.PI * 2); g.fill();
      g.restore();
      // 蝴蝶結
      g.save(); g.translate(s * r * 0.78, -r * 0.62); g.fillStyle = '#ff7eb3';
      g.beginPath(); g.ellipse(-r * 0.16, 0, r * 0.17, r * 0.11, 0.4, 0, 7); g.fill();
      g.beginPath(); g.ellipse(r * 0.16, 0, r * 0.17, r * 0.11, -0.4, 0, 7); g.fill();
      g.beginPath(); g.arc(0, 0, r * 0.08, 0, 7); g.fillStyle = '#ff4d94'; g.fill();
      g.restore(); g.fillStyle = '#5b3a29';
    }
    // 臉
    g.fillStyle = '#ffe1c6';
    g.beginPath(); g.ellipse(0, r * 0.08, r * 0.82, r * 0.78, 0, 0, Math.PI * 2); g.fill();
    // 瀏海
    g.fillStyle = '#5b3a29';
    g.beginPath(); g.moveTo(-r * 0.85, -r * 0.05);
    g.quadraticCurveTo(-r * 0.8, -r * 0.9, 0, -r * 0.88);
    g.quadraticCurveTo(r * 0.8, -r * 0.9, r * 0.85, -r * 0.05);
    g.quadraticCurveTo(r * 0.55, -r * 0.45, r * 0.3, -r * 0.3);
    g.quadraticCurveTo(r * 0.15, -r * 0.5, 0, -r * 0.3);
    g.quadraticCurveTo(-r * 0.2, -r * 0.5, -r * 0.35, -r * 0.28);
    g.quadraticCurveTo(-r * 0.6, -r * 0.45, -r * 0.85, -r * 0.05);
    g.fill();
    // 腮紅
    g.fillStyle = expr === 'happy' ? 'rgba(255,110,150,.6)' : 'rgba(255,140,160,.35)';
    g.beginPath(); g.ellipse(-r * 0.5, r * 0.32, r * 0.16, r * 0.1, 0, 0, 7); g.fill();
    g.beginPath(); g.ellipse(r * 0.5, r * 0.32, r * 0.16, r * 0.1, 0, 0, 7); g.fill();
    // 眼睛 & 嘴巴
    g.strokeStyle = '#3b2418'; g.fillStyle = '#3b2418'; g.lineCap = 'round'; g.lineWidth = r * 0.09;
    const ey = r * 0.08, ex = r * 0.32;
    if (expr === 'normal') {
      for (const s of [-1, 1]) {
        if (blink) { g.beginPath(); g.moveTo(s * ex - r * 0.1, ey); g.lineTo(s * ex + r * 0.1, ey); g.stroke(); }
        else {
          g.beginPath(); g.ellipse(s * ex, ey, r * 0.1, r * 0.14, 0, 0, 7); g.fill();
          g.fillStyle = '#fff'; g.beginPath(); g.arc(s * ex + r * 0.035, ey - r * 0.05, r * 0.04, 0, 7); g.fill(); g.fillStyle = '#3b2418';
        }
      }
      g.beginPath(); g.arc(0, r * 0.3, r * 0.14, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke();
    } else if (expr === 'happy') {
      for (const s of [-1, 1]) { g.beginPath(); g.arc(s * ex, ey + r * 0.05, r * 0.12, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
      g.beginPath(); g.moveTo(-r * 0.2, r * 0.28); g.quadraticCurveTo(0, r * 0.6, r * 0.2, r * 0.28); g.closePath();
      g.fillStyle = '#d9465f'; g.fill(); g.stroke();
    } else { // hurt：眼睛由覆蓋層畫 > <，這裡畫痛痛的嘴
      g.beginPath(); g.moveTo(-r * 0.18, r * 0.38);
      for (let i = 1; i <= 4; i++) g.lineTo(-r * 0.18 + i * r * 0.09, r * 0.38 + (i % 2 ? -r * 0.06 : 0));
      g.stroke();
    }
  }

  // ---------- 主繪製：頭像 + 表情動畫 ----------
  // st: { expr:'normal'|'hurt'|'happy', p: 0~1 表情進度, time: 秒, blink: bool }
  function drawHead(g, cx, cy, r, st) {
    const { expr, p = 0, time = 0, blink = false } = st;
    let sx = 1, sy = 1, ox = 0, oy = 0, rot = 0;
    if (expr === 'hurt') {
      const k = 1 - p;
      ox = Math.sin(time * 70) * r * 0.22 * k;                 // 左右震動
      const sq = Math.cos(p * 22) * 0.2 * k;                    // 擠壓
      sx = 1 + sq; sy = 1 - sq;
    } else if (expr === 'happy') {
      const k = 1 - p;
      const s = 1 + 0.2 * Math.sin(Math.min(1, p * 2) * Math.PI) + 0.06 * k;  // 放大
      sx = sy = s;
      oy = -Math.abs(Math.sin(p * Math.PI * 3)) * r * 0.35 * k;               // 彈跳
      rot = Math.sin(p * Math.PI * 4) * 0.16 * k;                              // 搖擺
    } else {
      const b = Math.sin(time * 3);                              // 呼吸彈跳
      sy = 1 + b * 0.035; sx = 1 - b * 0.02; oy = -Math.max(0, b) * r * 0.05;
    }

    const photo = imgs[expr] || imgs.normal;
    const hasExprPhoto = !!imgs[expr] && expr !== 'normal';

    g.save();
    g.translate(cx + ox, cy + oy); g.rotate(rot); g.scale(sx, sy);

    if (photo) {
      // 可愛邊框：外圈粉紅 + 白圈
      g.beginPath(); g.arc(0, 0, r * 1.15, 0, Math.PI * 2); g.fillStyle = '#7a4a2e'; g.fill();   // 手繪風深褐外線
      g.beginPath(); g.arc(0, 0, r * 1.09, 0, Math.PI * 2); g.fillStyle = '#ff8fb8'; g.fill();
      g.beginPath(); g.arc(0, 0, r * 1.0, 0, Math.PI * 2); g.fillStyle = '#fff4e6'; g.fill();
      g.save(); g.beginPath(); g.arc(0, 0, r * 0.97, 0, Math.PI * 2); g.clip();
      g.drawImage(photo, -r * 0.97, -r * 0.97, r * 1.94, r * 1.94);
      g.restore();
      // 內圈陰影與高光，讓它像一顆有厚度的圓形貼紙
      g.beginPath(); g.arc(0, 0, r * 0.97, 0, Math.PI * 2); g.lineWidth = r * 0.07; g.strokeStyle = 'rgba(120,60,40,.22)'; g.stroke();
      g.beginPath(); g.arc(0, 0, r * 0.84, Math.PI * 1.05, Math.PI * 1.4); g.lineWidth = r * 0.07; g.lineCap = 'round'; g.strokeStyle = 'rgba(255,255,255,.75)'; g.stroke();
      // 邊框小點點
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * Math.PI * 2 + time * 0.5;
        g.beginPath(); g.arc(Math.cos(a) * r * 1.08, Math.sin(a) * r * 1.08, r * 0.045, 0, 7);
        g.fillStyle = i % 2 ? '#ffe066' : '#fff'; g.fill();
      }
    } else {
      drawCartoon(g, r, expr, time, blink);
    }

    const ey = photo ? -r * 0.08 : r * 0.08, ex = r * 0.32;
    if (expr === 'hurt') {
      // 泛紅閃爍
      const flash = (Math.sin(time * 40) * 0.5 + 0.5) * 0.4 * (1 - p);
      g.beginPath(); g.arc(0, 0, r * (photo ? 0.97 : 0.95), 0, Math.PI * 2);
      g.fillStyle = `rgba(255,50,60,${flash})`; g.fill();
      if (!hasExprPhoto) {
        // > < 皺眉眼
        g.lineCap = 'round'; g.lineJoin = 'round';
        for (const pass of [0, 1]) {
          g.lineWidth = pass ? r * 0.09 : r * 0.2;
          g.strokeStyle = pass ? '#3b2418' : '#fff';
          g.beginPath();
          g.moveTo(-ex - r * 0.12, ey - r * 0.1); g.lineTo(-ex + r * 0.08, ey); g.lineTo(-ex - r * 0.12, ey + r * 0.1);
          g.moveTo(ex + r * 0.12, ey - r * 0.1); g.lineTo(ex - r * 0.08, ey); g.lineTo(ex + r * 0.12, ey + r * 0.1);
          g.stroke();
        }
      }
      // 小淚珠
      drop(g, -ex + r * 0.02, ey + r * 0.28 + p * r * 0.3, r * 0.1, '#7cc8ff');
    } else if (expr === 'happy') {
      if (!hasExprPhoto) {
        // 粉嫩腮紅（有專屬開心照片時，照片本身已經在笑，不再疊加）
        g.fillStyle = 'rgba(255,105,150,.45)';
        g.beginPath(); g.ellipse(-r * 0.5, ey + r * 0.3, r * 0.17, r * 0.11, 0, 0, 7); g.fill();
        g.beginPath(); g.ellipse(r * 0.5, ey + r * 0.3, r * 0.17, r * 0.11, 0, 0, 7); g.fill();
      }
      if (photo && !hasExprPhoto) {
        // 照片上：笑彎彎月牙眼（白邊）
        g.lineCap = 'round';
        for (const pass of [0, 1]) {
          g.lineWidth = pass ? r * 0.08 : r * 0.18; g.strokeStyle = pass ? '#3b2418' : '#fff';
          for (const s of [-1, 1]) { g.beginPath(); g.arc(s * ex, ey + r * 0.06, r * 0.12, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
        }
      }
    }
    g.restore();

    drawEffects(g, cx + ox, cy + oy, r, expr, p, time);
  }

  // ---- 不跟著擠壓的外圍特效（星星、冷汗、哎唷泡泡、閃亮星星） ----
  function drawEffects(g, hx, hy, r, expr, p, time) {
    if (expr === 'hurt') {
      // 頭頂旋轉小星星
      for (let i = 0; i < 3; i++) {
        const a = time * 6 + i * (Math.PI * 2 / 3);
        star(g, hx + Math.cos(a) * r * 0.9, hy - r * 1.15 + Math.sin(a) * r * 0.25, r * 0.2, time * 5, '#ffd43b');
      }
      // 冷汗
      drop(g, hx + r * 0.95, hy - r * 0.35 + p * r * 0.25, r * 0.13, '#74c0fc');
      // 哎唷！泡泡
      const bs = r * 0.42 * Math.min(1, p * 5);
      if (bs > 2) bubble(g, hx + r * 1.5, hy - r * 1.35, '哎唷！', bs);
    } else if (expr === 'happy') {
      // 閃亮星星
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + time * 2;
        const tw = 0.6 + 0.4 * Math.sin(time * 12 + i);
        star(g, hx + Math.cos(a) * r * 1.35, hy + Math.sin(a) * r * 1.2, r * 0.17 * tw, time * 3, i % 2 ? '#ffd43b' : '#ff8fb8');
      }
    }
  }

  // ---------- 手繪全身角色 + 表情動畫 ----------
  // 上傳了自己的照片時用照片頭像；否則用手繪的 Q 版豆豆
  const useArt = () => source !== 'upload' && !!Art.img.stand;

  function drawBody(g, x, feetY, h, st) {
    const { expr, p = 0, time = 0, pose } = st;
    let sx = 1, sy = 1, ox = 0, oy = 0, rot = 0, name = pose || 'stand';
    if (expr === 'hurt') {
      const k = 1 - p, sq = Math.cos(p * 22) * 0.14 * k;
      ox = Math.sin(time * 70) * h * 0.08 * k; sx = 1 + sq; sy = 1 - sq; name = 'hurt';
    } else if (expr === 'happy') {
      const k = 1 - p;
      sx = sy = 1 + 0.16 * Math.sin(Math.min(1, p * 2) * Math.PI);
      oy = -Math.abs(Math.sin(p * Math.PI * 3)) * h * 0.14 * k;
      rot = Math.sin(p * Math.PI * 4) * 0.12 * k; name = 'happy';
    } else {
      const b = Math.sin(time * 3);
      sy = 1 + b * 0.022; sx = 1 - b * 0.012;
    }
    g.save();
    // 痛痛時泛紅閃爍
    if (expr === 'hurt' && Math.sin(time * 40) > 0) g.filter = 'sepia(.6) saturate(2.6) hue-rotate(-35deg)';
    Art.drawHero(g, name, x + ox, feetY + oy, h, sx, sy, rot);
    g.restore();
    drawEffects(g, x + ox, feetY + oy - h * 0.7, h * 0.27, expr, p, time);
  }

  // 開始/結束畫面的頭像預覽
  function drawPreview(canvas, expr = 'normal', time = 0, p = 0) {
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, canvas.width, canvas.height);
    if (useArt()) {
      drawBody(g, canvas.width / 2, canvas.height * 0.97, canvas.height * 0.84, { expr, p, time });
      return;
    }
    const r = canvas.width * 0.3;
    drawHead(g, canvas.width / 2, canvas.height * 0.56, r, { expr, p, time, blink: (time % 3.2) < 0.12 });
  }

  return { load, setPhotoFromFile, reset, drawHead, drawBody, useArt, drawPreview, star, get source() { return source; } };
})();
