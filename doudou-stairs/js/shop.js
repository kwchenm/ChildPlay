// ===== 商店：累積積分、服裝、舞蹈（都只存在這台裝置的瀏覽器） =====
const Shop = (() => {
  const KEY = 'doudouStairs.shop';

  const SKINS = [
    { id: 'default', name: '漢服豆豆', price: 0 },
    { id: 'fairy',   name: '藍天小仙女', price: 300 },
    { id: 'panda',   name: '熊貓寶寶', price: 500 },
    { id: 'general', name: '紅甲小將軍', price: 800 },
    { id: 'raincoat', name: '黃色小雨衣', price: 250 },
    { id: 'strawberry', name: '草莓甜心', price: 350 },
    { id: 'bee', name: '嗡嗡小蜜蜂', price: 400 },
    { id: 'bunny', name: '長耳小兔子', price: 450 },
    { id: 'chef', name: '小小廚師', price: 550 },
    { id: 'tiger', name: '小老虎', price: 650 },
    { id: 'fire', name: '消防小英雄', price: 700 },
    { id: 'dino', name: '紫色小恐龍', price: 900 },
    { id: 'astro', name: '太空小勇士', price: 1000 },
    { id: 'princess', name: '皇冠小公主', price: 1200 },
  ];

  // 舞蹈：t = 已經跳了幾秒。回傳姿勢與位移（ox/oy 是身高的比例）
  const beat = (t, n, speed) => Math.floor(t * speed) % n;
  const DANCES = [
    { id: 'sway', name: '搖搖舞', price: 0, move: t => {
      const a = beat(t, 2, 4);
      return { pose: a ? 'dance2' : 'dance1', rot: a ? 0.07 : -0.07, oy: -Math.abs(Math.sin(t * Math.PI * 4)) * 0.04 };
    } },
    { id: 'spin', name: '轉圈圈', price: 200, move: t => {
      const c = Math.cos(t * 8);
      return { pose: 'dance3', sx: Math.sign(c || 1) * Math.max(0.45, Math.abs(c)), oy: -Math.abs(Math.sin(t * 8)) * 0.05 };
    } },
    { id: 'bunny', name: '兔兔跳', price: 400, move: t => {
      const j = Math.abs(Math.sin(t * 8));
      return { pose: 'happy', oy: -j * 0.22, sx: 1.08 - j * 0.12, sy: 0.9 + j * 0.16 };
    } },
    { id: 'star', name: '舞王大秀', price: 600, move: t => {
      const s = beat(t, 4, 2.5);
      if (s === 0) return { pose: 'dance1', rot: -0.12, ox: -0.08 };
      if (s === 1) return { pose: 'dance2', rot: 0.12, ox: 0.08 };
      if (s === 2) return { pose: 'happy', oy: -Math.abs(Math.sin(t * Math.PI * 2.5)) * 0.25 };
      return { pose: 'dance3', sx: Math.cos(t * 16) >= 0 ? 1 : -1, sy: 1.04 };
    } },
    { id: 'penguin', name: '企鵝搖擺', price: 150, move: t => {
      const a = beat(t, 2, 3);
      return { pose: a ? 'walk1' : 'walk2', rot: Math.sin(t * Math.PI * 3) * 0.22, ox: Math.sin(t * Math.PI * 1.5) * 0.1 };
    } },
    { id: 'wiggle', name: '扭扭舞', price: 250, move: t => ({
      pose: beat(t, 2, 6) ? 'dance2' : 'dance1', sx: 1 + Math.sin(t * 18) * 0.12, sy: 1 - Math.sin(t * 18) * 0.08, ox: Math.sin(t * 9) * 0.04,
    }) },
    { id: 'moon', name: '月球漫步', price: 300, move: t => {
      const x = Math.sin(t * 3);
      return { pose: beat(t, 2, 6) ? 'walk1' : 'walk2', ox: x * 0.2, sx: Math.cos(t * 3) >= 0 ? -1 : 1, rot: x * 0.06 };
    } },
    { id: 'frog', name: '青蛙蹲跳', price: 350, move: t => {
      const c = (t * 1.6) % 1;
      if (c < 0.4) { const q = Math.sin(c / 0.4 * Math.PI); return { pose: 'stand', sx: 1 + q * 0.28, sy: 1 - q * 0.3 }; }
      return { pose: 'happy', oy: -Math.sin((c - 0.4) / 0.6 * Math.PI) * 0.3, sx: 0.92, sy: 1.08 };
    } },
    { id: 'jelly', name: '水母飄飄', price: 400, move: t => ({
      pose: beat(t, 2, 1.5) ? 'dance2' : 'dance1', oy: -0.12 - Math.sin(t * 3) * 0.1, ox: Math.sin(t * 1.7) * 0.12,
      sx: 1 + Math.sin(t * 6) * 0.07, sy: 1 - Math.sin(t * 6) * 0.07,
    }) },
    { id: 'robot', name: '機器人', price: 450, move: t => {
      const s = beat(t, 4, 3);
      return { pose: ['stand', 'dance1', 'stand', 'dance2'][s], rot: [-0.18, 0, 0.18, 0][s], ox: [0, -0.1, 0, 0.1][s] };
    } },
    { id: 'cheer', name: '啦啦隊', price: 500, move: t => {
      const s = beat(t, 4, 4);
      return { pose: ['dance1', 'happy', 'dance2', 'happy'][s], oy: s % 2 ? -0.2 : 0, sy: s % 2 ? 1.06 : 0.95 };
    } },
    { id: 'hoop', name: '呼拉圈', price: 550, move: t => ({
      pose: 'dance3', ox: Math.cos(t * 10) * 0.09, oy: -0.02 - Math.sin(t * 10) * 0.03, rot: -Math.cos(t * 10) * 0.14,
    }) },
    { id: 'butterfly', name: '蝴蝶飛飛', price: 700, move: t => ({
      pose: beat(t, 2, 7) ? 'dance2' : 'dance1', ox: Math.sin(t * 3) * 0.2, oy: -0.16 - Math.sin(t * 6) * 0.12, rot: Math.cos(t * 3) * 0.15,
    }) },
    { id: 'tornado', name: '旋風大跳躍', price: 900, move: t => {
      const c = (t * 1.1) % 1, j = Math.sin(c * Math.PI), f = Math.cos(c * Math.PI * 6);
      return { pose: c > 0.82 ? 'dance3' : 'happy', oy: -j * 0.3, sx: (f >= 0 ? 1 : -1) * Math.max(0.45, Math.abs(f)) };
    } },
  ];

  const list = kind => kind === 'skin' ? SKINS : DANCES;
  const find = (kind, id) => list(kind).find(x => x.id === id);
  const fresh = () => ({ points: 0, owned: { skin: ['default'], dance: ['sway'] }, use: { skin: 'default', dance: 'sway' } });

  function read() {
    const d = fresh();
    try {
      const s = JSON.parse(localStorage.getItem(KEY)) || {};
      d.points = Math.max(0, Math.floor(+s.points) || 0);
      for (const k of ['skin', 'dance']) {
        for (const id of (s.owned && s.owned[k]) || []) if (find(k, id) && !d.owned[k].includes(id)) d.owned[k].push(id);
        const u = s.use && s.use[k];
        if (d.owned[k].includes(u)) d.use[k] = u;
      }
    } catch (e) { /* 資料壞掉就從頭開始 */ }
    return d;
  }

  let data = read();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* 存不了就只在這次有效 */ } };

  return {
    SKINS, DANCES, list,
    get points() { return data.points; },
    get skin() { return data.use.skin; },
    get dance() { return data.use.dance; },
    owns: (kind, id) => data.owned[kind].includes(id),
    earn(n) { if (n > 0) { data.points += n; save(); } },
    buy(kind, id) {
      const it = find(kind, id);
      if (!it || data.owned[kind].includes(id) || data.points < it.price) return false;
      data.points -= it.price; data.owned[kind].push(id); data.use[kind] = id; save();
      return true;
    },
    equip(kind, id) { if (data.owned[kind].includes(id)) { data.use[kind] = id; save(); } },
    move: (id, t) => (find('dance', id) || DANCES[0]).move(t),
  };
})();
