// ===== 介面：開始畫面、HUD、操作、結束畫面 =====
(() => {
  const $ = id => document.getElementById(id);
  const menu = $('menu'), hud = $('hud'), pad = $('touchPad'), pauseMenu = $('pauseMenu'), overMenu = $('overMenu');
  let mode = localStorage.getItem('doudouStairs.mode') || 'easy';
  let lastHearts = -1;
  let bankedScore = 0; // 這一局已經存進錢包的分數
  const shopMenu = $('shopMenu');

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
    // 分數一增加就存進錢包，中途離開也不會不見
    Shop.earn(score - bankedScore); bankedScore = score;
    refreshPoints();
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
    menu.hidden = false; hud.hidden = true; pad.hidden = true; pauseMenu.hidden = true; overMenu.hidden = true; shopMenu.hidden = true;
    refreshPoints();
    refreshBestLabels();
  }

  function startGame() {
    Sound.unlock(); Sound.sfx.click();
    localStorage.setItem('doudouStairs.mode', mode);
    menu.hidden = true; overMenu.hidden = true; pauseMenu.hidden = true;
    hud.hidden = false; pad.hidden = false;
    lastHearts = -1;
    bankedScore = 0;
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

  // ---------- 商店 ----------
  function refreshPoints() { document.querySelectorAll('[data-points]').forEach(el => { el.textContent = Shop.points; }); }
  let shopTab = 'skin', shopFrom = menu, confirming = null, shopCards = [];

  function renderShop() {
    refreshPoints();
    document.querySelectorAll('.shop-tabs button').forEach(b => b.classList.toggle('selected', b.dataset.tab === shopTab));
    const grid = $('shopGrid'); grid.textContent = '';
    shopCards = Shop.list(shopTab).map(it => {
      const owned = Shop.owns(shopTab, it.id), using = Shop[shopTab] === it.id;
      const card = document.createElement('button');
      card.className = 'shop-item' + (using ? ' using' : '') + (!owned && Shop.points < it.price ? ' poor' : '');
      card.dataset.id = it.id;
      const cv = document.createElement('canvas'); cv.width = cv.height = 160;
      const name = document.createElement('span'); name.textContent = it.name;
      const tag = document.createElement('b');
      tag.textContent = using ? '✅ 使用中' : owned ? '點我換上' : confirming === it.id ? '再點一次確定' : `⭐ ${it.price}`;
      card.append(cv, name, tag);
      if (shopTab === 'skin') Art.loadSkin(it.id);
      card.onclick = () => pick(it);
      grid.append(card);
      return { id: it.id, cv };
    });
  }

  function pick(it) {
    Sound.unlock();
    let msg = '';
    if (Shop.owns(shopTab, it.id)) { Shop.equip(shopTab, it.id); Sound.sfx.click(); confirming = null; }
    else if (Shop.points < it.price) { confirming = null; msg = `再收集 ${it.price - Shop.points} 分，就可以換「${it.name}」囉！`; }
    else if (confirming !== it.id) { confirming = it.id; Sound.sfx.click(); }
    else { Shop.buy(shopTab, it.id); confirming = null; Sound.sfx.heart(); msg = `換到「${it.name}」了！`; }
    if (!msg && shopTab === 'skin' && Avatar.source === 'upload') msg = '現在用的是照片頭像；回開始畫面按「用預設頭像」才看得到服裝。';
    $('shopMsg').textContent = msg;
    renderShop();
  }

  function openShop(from) {
    Sound.unlock(); Sound.sfx.click();
    shopFrom = from; from.hidden = true; confirming = null; shopTab = 'skin';
    shopMenu.hidden = false; $('shopMsg').textContent = '';
    renderShop();
  }
  $('btnShop').onclick = () => openShop(menu);
  $('btnOverShop').onclick = () => openShop(overMenu);
  $('btnShopClose').onclick = () => { Sound.sfx.click(); shopMenu.hidden = true; shopFrom.hidden = false; };
  document.querySelectorAll('.shop-tabs button').forEach(b => {
    b.onclick = () => { shopTab = b.dataset.tab; confirming = null; $('shopMsg').textContent = ''; Sound.sfx.click(); renderShop(); };
  });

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
  function dance() { if (Game.dance()) Sound.sfx.spring(); }
  $('btnDance').addEventListener('pointerdown', e => { e.preventDefault(); Sound.unlock(); dance(); });
  let previewDance = -1; // 點開始畫面的豆豆會跳舞
  $('avatarPreview').addEventListener('pointerdown', () => { previewDance = 0; Sound.unlock(); Sound.sfx.spring(); });

  // ---------- 照片上傳 ----------
  function photoHint() {
    $('photoHint').textContent = Avatar.source === 'upload' ? '✅ 正在使用你上傳的照片（只存在這台裝置）' : '🎨 目前是手繪 Q 版豆豆，上傳照片可換成照片頭像';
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
    else if (e.code === 'Space' && Game.state === 'play') { if (!e.repeat) dance(); e.preventDefault(); }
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
      // 每 6 秒自動跳一段，點一下也會跳
      let dt6 = previewT % 6 - 3, show = null;
      if (previewDance >= 0) { previewDance += dt; show = { t: previewDance }; if (previewDance > 2) previewDance = -1; }
      else if (dt6 > 0 && dt6 < 1.6) show = { t: dt6 };
      Avatar.drawPreview($('avatarPreview'), show ? 'normal' : expr, previewT, p, { dance: show });
    }
    if (!overMenu.hidden) {
      const cyc = previewT % 2.4;
      Avatar.drawPreview($('avatarOver'), 'normal', previewT, 0, { dance: { t: previewT } });
    }
    if (!shopMenu.hidden) {
      // 服裝分頁每張展示那套衣服；舞蹈分頁用目前的衣服示範那支舞
      for (const c of shopCards) {
        const g = c.cv.getContext('2d');
        g.clearRect(0, 0, 160, 160);
        const st = shopTab === 'skin' ? { skin: c.id, dance: Shop.skin === c.id ? { t: previewT } : null } : { dance: { id: c.id, t: previewT } };
        Avatar.drawBody(g, 80, 156, 118, { expr: 'normal', time: previewT, ...st });
      }
    }
    requestAnimationFrame(previewLoop);
  }

  // ---------- 啟動 ----------
  Game.init(canvas, { hud: renderHud, over: gameOver });
  Art.loadSkin(Shop.skin);
  refreshMute(); refreshBestLabels(); refreshPoints();
  Avatar.load().then(photoHint);
  requestAnimationFrame(previewLoop);
})();
