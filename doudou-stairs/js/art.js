// ===== 手繪素材（assets/art/）：角色、平台、背景。任何一張讀不到就退回程式繪圖 =====
const Art = (() => {
  const files = {
    stand: 'hero_stand.png', walk1: 'hero_walk1.png', walk2: 'hero_walk2.png',
    fall: 'hero_fall.png', happy: 'hero_happy.png', hurt: 'hero_hurt.png',
    wood: 'p_wood.png', stone: 'p_stone.png', conveyor: 'p_conveyor.png', cloud: 'p_cloud.png',
    drum: 'p_drum.png', spike: 'p_spike.png', heart: 'p_heart.png', bg: 'bg.jpg',
  };
  const img = {};
  const load = (set, k, file) => {
    const im = new Image();
    im.onload = () => { set[k] = im; };
    im.src = 'assets/art/' + file;
  };
  for (const k in files) load(img, k, files[k]);
  // 舞蹈姿勢與商店服裝
  const DANCE = ['dance1', 'dance2', 'dance3'];
  for (const k of DANCE) load(img, k, `hero_${k}.png`);
  const skins = { default: img };
  // 服裝圖用到才載入（穿上或打開商店時）
  function loadSkin(id) {
    if (skins[id]) return;
    skins[id] = {};
    for (const k of ['stand', 'walk1', 'walk2', 'fall', 'happy', 'hurt', ...DANCE]) load(skins[id], k, `skin_${id}_${k}.png`);
  }

  // 畫全身角色：(x, feetY) 是腳底中心，h 是身高。所有服裝用同一個像素比例，頭飾高的服裝會多出一點
  function drawHero(g, pose, x, feetY, h, sx = 1, sy = 1, rot = 0, skin = 'default') {
    const set = skins[skin] || img;
    const im = set[pose] || set.stand || img[pose] || img.stand;
    if (!im || !img.stand) return false;
    const k = h / img.stand.height, w = im.width * k;
    h = im.height * k;
    g.save();
    g.translate(x, feetY); g.rotate(rot); g.scale(sx, sy);
    g.drawImage(im, -w / 2, -h, w, h);
    g.restore();
    return true;
  }

  return { img, skins, loadSkin, drawHero };
})();
