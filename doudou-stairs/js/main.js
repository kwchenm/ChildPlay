// ===== 介面：開始畫面、HUD、操作、結束畫面 =====
(() => {
  const $ = id => document.getElementById(id);
  const menu = $('menu'), hud = $('hud'), pad = $('touchPad'), pauseMenu = $('pauseMenu'), overMenu = $('overMenu');
  let mode = localStorage.getItem('doudouStairs.mode') || 'easy';
  let lastHearts = -1;

  // ---------- 最高分 ----------
  const bestKey = m => 'doudouStairs.best.' + m;
  const getBest = m => { try { return JSON.parse(localStorage.getItem(bestKey(m))) || { score: 0, floor: 0 }; } catch (e) { return { score: 0, floor: 0 }; } };
  function refreshBestLabels() {
    document.querySelectorAll('[data-best]').forEach(el => {
      const b = getBest(el.dataset.best);
      el.textContent = b.score ? `🏆 最高 ${b.score} 分・${b.floor} 層` : '';
    });
  }

  // ---------- HUD ----------
  function renderHud({ floor, score, hearts, maxHearts, pop }) {
    $('floorNum').textContent = floor;
    $('scoreNum').textContent = score;
    $('bestNum').textContent = Math.max(getBest(mode).score, score);
    let html = '';
    for (let i = 0; i < maxHearts; i++) {
      const full = i < hearts;
      const popIt = pop === 'heart' && i === hearts - 1 && hearts > lastHearts;
      html += `<span class="${full ? '' : 'empty'} ${popIt ? 'pop' : ''}">❤️</span>`;
    }
    $('hearts').innerHTML = html;
    lastHearts = hearts;
  }

  // ---------- 畫面切換 ----------
  function showMenu() {
    Game.toIdle();
    Sound.stopMusic();
    menu.hidden = false; hud.hidden = true; pad.hidden = true; pauseMenu.hidden = true; overMenu.hidden = true;
    refreshBestLabels();
  }

  function startGame() {
    Sound.unlock(); Sound.sfx.click();
    localStorage.setItem('doudouStairs.mode', mode);
    menu.hidden = true; overMenu.hidden = true; pauseMenu.hidden = true;
    hud.hidden = false; pad.hidden = false;
    lastHearts = -1;
    Game.start(mode);
    Sound.startMusic();
  }

  function gameOver({ floor, score, mode: m }) {
    Sound.stopMusic();
    const best = getBest(m);
    const isNew = score > best.score;
    if (isNew) localStorage.setItem(bestKey(m), JSON.stringify({ score, floor }));
    $('overTitle').textContent = floor >= 1 ? `豆豆好棒！下了 ${floor} 層！` : '豆豆加油！再試一次！';
    $('overScore').textContent = `得到 ${score} 分 ⭐`;
    $('overRecord').textContent = isNew ? '🎉 新紀錄！太厲害了！' : `最高紀錄：${best.score} 分`;
    hud.hidden = true; pad.hidden = true;
    overMenu.hidden = false;
  }

  function setPause(v) {
    if (Game.state !== 'play') return;
    Game.setPaused(v);
    pauseMenu.hidden = !v;
    if (v) Sound.stopMusic(); else Sound.startMusic();
  }

  // ---------- 靜音 ----------
  function refreshMute() {
    const m = Sound.isMuted();
    $('btnMuteHud').textContent = m ? '🔇' : '🔊';
    $('btnMuteMenu').textContent = m ? '🔇 聲音：關' : '🔊 聲音：開';
  }
  $('btnMuteHud').onclick = $('btnMuteMenu').onclick = () => { Sound.toggleMute(); refreshMute(); };

  // ---------- 按鈕 ----------
  document.querySelectorAll('.mode-btn').forEach(b => {
    b.classList.toggle('selected', b.dataset.mode === mode);
    b.onclick = () => {
      mode = b.dataset.mode; Sound.unlock(); Sound.sfx.click();
      document.querySelectorAll('.mode-btn').forEach(x => x.classList.toggle('selected', x === b));
    };
  });
  $('btnStart').onclick = startGame;
  $('btnAgain').onclick = startGame;
  $('btnHome').onclick = showMenu;
  $('btnPause').onclick = () => setPause(true);
  $('btnResume').onclick = () => setPause(false);
  $('btnQuit').onclick = showMenu;

  // ---------- 照片上傳 ----------
  function photoHint() {
    const map = { upload: '✅ 正在使用你上傳的照片', folder: '✅ 使用 assets 資料夾的照片', placeholder: '目前是卡通豆豆，可以換成真的照片喔！' };
    $('photoHint').textContent = Avatar.source === 'upload' ? map.upload : '🎨 目前是手繪 Q 版豆豆，上傳照片可換成照片頭像';
    $('btnResetPhoto').hidden = Avatar.source !== 'upload';
  }
  $('photoInput').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { await Avatar.setPhotoFromFile(f); Sound.unlock(); Sound.sfx.heart(); previewHappy = 0; }
    catch (err) { $('photoHint').textContent = '這張照片讀不到，換一張試試看～'; return; }
    photoHint(); e.target.value = '';
  };
  $('btnResetPhoto').onclick = () => { Avatar.reset(); photoHint(); };

  // ---------- 鍵盤 ----------
  const keyMap = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
  addEventListener('keydown', e => {
    if (keyMap[e.code]) { Game.input[keyMap[e.code]] = true; e.preventDefault(); }
    else if ((e.code === 'Space' || e.code === 'Enter') && !menu.hidden) { startGame(); e.preventDefault(); }
    else if ((e.code === 'Space' || e.code === 'Enter') && !overMenu.hidden) { startGame(); e.preventDefault(); }
    else if ((e.code === 'Escape' || e.code === 'KeyP') && Game.state === 'play') setPause(!Game.paused);
  });
  addEventListener('keyup', e => { if (keyMap[e.code]) Game.input[keyMap[e.code]] = false; });

  // ---------- 觸控：大按鈕 + 按住畫面左右半邊 ----------
  const held = new Map(); // pointerId -> 'left' | 'right'
  function syncInput() {
    const v = [...held.values()];
    Game.input.left = v.includes('left'); Game.input.right = v.includes('right');
    $('btnLeft').classList.toggle('active', Game.input.left);
    $('btnRight').classList.toggle('active', Game.input.right);
  }
  function bindHold(el, dirFn) {
    el.addEventListener('pointerdown', e => {
      if (Game.state !== 'play') return;
      e.preventDefault(); Sound.unlock();
      el.setPointerCapture && el.setPointerCapture(e.pointerId);
      held.set(e.pointerId, dirFn(e)); syncInput();
    });
    el.addEventListener('pointermove', e => { if (held.has(e.pointerId) && el.id === 'game') { held.set(e.pointerId, dirFn(e)); syncInput(); } });
    const up = e => { held.delete(e.pointerId); syncInput(); };
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => el.addEventListener(t, up));
  }
  bindHold($('btnLeft'), () => 'left');
  bindHold($('btnRight'), () => 'right');
  const canvas = $('game');
  bindHold(canvas, e => { const r = canvas.getBoundingClientRect(); return e.clientX - r.left < r.width / 2 ? 'left' : 'right'; });
  addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('blur', () => { held.clear(); Game.input.left = Game.input.right = false; syncInput(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) setPause(true); });

  // ---------- 頭像預覽動畫（開始畫面輪播三種表情） ----------
  let previewT = 0, previewHappy = -1, lastTs = 0;
  function previewLoop(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0); lastTs = ts; previewT += dt;
    if (!menu.hidden) {
      let expr = 'normal', p = 0;
      if (previewHappy >= 0) { previewHappy += dt; expr = 'happy'; p = previewHappy / 0.9; if (p >= 1) previewHappy = -1; }
      else {
        const cyc = previewT % 6; // 6 秒輪一次：一般 → 開心 → 一般 → 痛痛
        if (cyc > 2 && cyc < 2.9) { expr = 'happy'; p = (cyc - 2) / 0.9; }
        else if (cyc > 4.6 && cyc < 5.5) { expr = 'hurt'; p = (cyc - 4.6) / 0.9; }
      }
      Avatar.drawPreview($('avatarPreview'), expr, previewT, p);
    }
    if (!overMenu.hidden) {
      const cyc = previewT % 2.4;
      Avatar.drawPreview($('avatarOver'), cyc < 0.9 ? 'happy' : 'normal', previewT, cyc / 0.9);
    }
    requestAnimationFrame(previewLoop);
  }

  // ---------- 啟動 ----------
  Game.init(canvas, { hud: renderHud, over: gameOver });
  refreshMute(); refreshBestLabels();
  Avatar.load().then(photoHint);
  requestAnimationFrame(previewLoop);
})();
