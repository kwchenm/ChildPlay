// ===== 音效：全部用 Web Audio API 即時合成，不需要任何音檔 =====
const Sound = (() => {
  let ctx = null, master = null, musicGain = null, sfxGain = null;
  let muted = localStorage.getItem('doudouStairs.muted') === '1';
  let musicTimer = null, nextNoteTime = 0, step = 0;

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
      musicGain = ctx.createGain(); musicGain.gain.value = 0.16; musicGain.connect(master);
      sfxGain = ctx.createGain(); sfxGain.gain.value = 0.55; sfxGain.connect(master);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone(freq, start, dur, type = 'sine', vol = 0.5, dest = sfxGain, slideTo = null) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, start);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g); g.connect(dest);
    o.start(start); o.stop(start + dur + 0.05);
  }

  const sfx = {
    land() { if (!ensure()) return; const t = ctx.currentTime; tone(320, t, 0.08, 'triangle', 0.25, sfxGain, 200); },
    spring() { if (!ensure()) return; const t = ctx.currentTime; tone(260, t, 0.28, 'square', 0.18, sfxGain, 900); tone(520, t + 0.05, 0.25, 'sine', 0.25, sfxGain, 1500); },
    jump() { if (!ensure()) return; const t = ctx.currentTime; tone(400, t, 0.15, 'square', 0.15, sfxGain, 800); },
    heart() {
      if (!ensure()) return; const t = ctx.currentTime;
      [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.08, 0.22, 'triangle', 0.35));
      tone(1568, t + 0.34, 0.3, 'sine', 0.2);
    },
    poof() { if (!ensure()) return; const t = ctx.currentTime; tone(700, t, 0.25, 'sine', 0.2, sfxGain, 250); },
    // 「哎～唷！」：鋸齒波通過兩個共振峰濾波器，模擬卡通人聲兩個音節
    hurt() {
      if (!ensure()) return; const t = ctx.currentTime;
      const syll = (st, dur, f0, f1, formants) => {
        const o = ctx.createOscillator(); o.type = 'sawtooth';
        o.frequency.setValueAtTime(f0, st); o.frequency.exponentialRampToValueAtTime(f1, st + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, st); g.gain.exponentialRampToValueAtTime(0.5, st + 0.03);
        g.gain.setValueAtTime(0.5, st + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, st + dur);
        formants.forEach(([fq, q, v]) => {
          const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = fq; bp.Q.value = q;
          const fg = ctx.createGain(); fg.gain.value = v;
          o.connect(bp); bp.connect(fg); fg.connect(g);
        });
        g.connect(sfxGain); o.start(st); o.stop(st + dur + 0.05);
      };
      syll(t, 0.22, 620, 520, [[800, 6, 1.2], [1250, 8, 0.8]]);          // 哎 (a-i)
      syll(t + 0.24, 0.32, 760, 380, [[450, 6, 1.4], [850, 8, 0.6]]);     // 唷 (yo)
      tone(180, t, 0.18, 'triangle', 0.3, sfxGain, 90);                   // 小撞擊
    },
    over() {
      if (!ensure()) return; const t = ctx.currentTime;
      [784, 659, 523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.13, 0.25, 'triangle', 0.3));
    },
    click() { if (!ensure()) return; tone(880, ctx.currentTime, 0.06, 'sine', 0.2); },
  };

  // ===== 輕快背景音樂（C 大調小曲，循環） =====
  const BPM = 132, EIGHTH = 60 / BPM / 2;
  const N = { C4: 262, D4: 294, E4: 330, F4: 349, G4: 392, A4: 440, B4: 494, C5: 523, D5: 587, E5: 659, F5: 698, G5: 784, A5: 880 };
  const melody = [
    'E5', 0, 'G5', 'E5', 'C5', 0, 'D5', 'E5', 'F5', 0, 'E5', 'D5', 'C5', 0, 'G4', 0,
    'A4', 0, 'C5', 'A4', 'G4', 0, 'E4', 'G4', 'C5', 'D5', 'E5', 0, 'D5', 0, 0, 0,
    'E5', 0, 'G5', 'E5', 'C5', 0, 'D5', 'E5', 'F5', 0, 'A5', 'G5', 'E5', 0, 'C5', 0,
    'D5', 0, 'E5', 'D5', 'C5', 0, 'B4', 'D5', 'C5', 0, 0, 0, 'G4', 0, 0, 0,
  ];
  const bass = ['C4', 'C4', 'F4', 'C4', 'A4', 'F4', 'C4', 'G4', 'C4', 'C4', 'F4', 'C4', 'D4', 'G4', 'C4', 'G4'];

  function scheduler() {
    while (nextNoteTime < ctx.currentTime + 0.15) {
      const m = melody[step % melody.length];
      if (m) tone(N[m], nextNoteTime, EIGHTH * 1.6, 'triangle', 0.5, musicGain);
      if (step % 4 === 0) {
        const b = bass[Math.floor(step / 4) % bass.length];
        tone(N[b] / 2, nextNoteTime, EIGHTH * 3, 'sine', 0.6, musicGain);
      }
      if (step % 2 === 1) tone(2400, nextNoteTime, 0.03, 'square', 0.04, musicGain); // 小沙鈴
      nextNoteTime += EIGHTH; step++;
    }
  }

  return {
    sfx,
    unlock() { ensure(); },
    startMusic() {
      if (!ensure() || musicTimer) return;
      nextNoteTime = ctx.currentTime + 0.1; step = 0;
      musicTimer = setInterval(scheduler, 40);
    },
    stopMusic() { clearInterval(musicTimer); musicTimer = null; },
    isMuted() { return muted; },
    toggleMute() {
      muted = !muted;
      localStorage.setItem('doudouStairs.muted', muted ? '1' : '0');
      if (ensure()) master.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.02);
      return muted;
    },
  };
})();
