// ===== 手繪素材（assets/art/）：角色、平台、背景。任何一張讀不到就退回程式繪圖 =====
const Art = (() => {
  const files = {
    stand: 'hero_stand.png', walk1: 'hero_walk1.png', walk2: 'hero_walk2.png',
    fall: 'hero_fall.png', happy: 'hero_happy.png', hurt: 'hero_hurt.png',
    wood: 'p_wood.png', stone: 'p_stone.png', conveyor: 'p_conveyor.png', cloud: 'p_cloud.png',
    drum: 'p_drum.png', spike: 'p_spike.png', heart: 'p_heart.png', bg: 'bg.jpg',
  };
  const img = {};
  for (const k in files) {
    const im = new Image();
    im.onload = () => { img[k] = im; };
    im.src = 'assets/art/' + files[k];
  }

  // 畫全身角色：(x, feetY) 是腳底中心，h 是身高
  function drawHero(g, pose, x, feetY, h, sx = 1, sy = 1, rot = 0) {
    const im = img[pose] || img.stand;
    if (!im) return false;
    const w = h * im.width / im.height;
    g.save();
    g.translate(x, feetY); g.rotate(rot); g.scale(sx, sy);
    g.drawImage(im, -w / 2, -h, w, h);
    g.restore();
    return true;
  }

  return { img, drawHero };
})();
