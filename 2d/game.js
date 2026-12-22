(() => {
  const cv = document.getElementById('c');
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  const GROUND = 300;           // top of the earth layer (grass line)

  // ---------- storage (may be unavailable) ----------
  let hi = 0;
  try { hi = +localStorage.getItem('earthRunnerHi') || 0; } catch (e) {}
  const saveHi = () => { try { localStorage.setItem('earthRunnerHi', String(hi)); } catch (e) {} };

  // ---------- sound: calm generative music + soft effects (WebAudio, no files) ----------
  const Snd = (() => {
    let ac = null, master, musicBus, sfxBus, noiseBuf, timer = null, nextT = 0, step = 0, muted = false;
    try { muted = localStorage.getItem('earthRunnerMute') === '1'; } catch (e) {}
    const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
    const BEAT = 0.8;                                  // slow, relaxed pulse
    const CHORDS = [                                   // Am9 · Fmaj7 · Cmaj7 · G6
      [45, 52, 57, 60, 64, 71],
      [41, 48, 57, 60, 64, 69],
      [48, 55, 59, 64, 67, 74],
      [43, 50, 59, 62, 64, 69]
    ];

    function build() {
      const AC = window.AudioContext || window.webkitAudioContext;
      ac = new AC();
      master = ac.createGain(); master.gain.value = muted ? 0 : 0.9;
      const comp = ac.createDynamicsCompressor(); master.connect(comp); comp.connect(ac.destination);
      // soft hall reverb from generated noise
      const len = ac.sampleRate * 3.4, imp = ac.createBuffer(2, len, ac.sampleRate);
      for (let c = 0; c < 2; c++) { const d = imp.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
      const verb = ac.createConvolver(); verb.buffer = imp;
      const verbOut = ac.createGain(); verbOut.gain.value = 0.9; verb.connect(verbOut); verbOut.connect(master);
      musicBus = ac.createGain(); musicBus.gain.value = 0.55; musicBus.connect(master);
      const send = ac.createGain(); send.gain.value = 0.75; musicBus.connect(send); send.connect(verb);
      sfxBus = ac.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
      const sfxSend = ac.createGain(); sfxSend.gain.value = 0.35; sfxBus.connect(sfxSend); sfxSend.connect(verb);
      // echo for the plucks
      const dly = ac.createDelay(1.5); dly.delayTime.value = BEAT * 0.75;
      const fb = ac.createGain(); fb.gain.value = 0.38;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
      dly.connect(lp); lp.connect(fb); fb.connect(dly); lp.connect(musicBus);
      build.echo = dly;
      // noise for soft thuds
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
      const nd = noiseBuf.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    }

    // one soft note: smooth attack, long release
    function tone(freq, t, dur, { type = 'sine', vol = 0.05, attack = 0.02, to = musicBus, echo = 0, lp = 0, slide = 0 } = {}) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      let out = g;
      if (lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; g.connect(f); out = f; }
      o.connect(g); out.connect(to);
      if (echo && build.echo) { const e = ac.createGain(); e.gain.value = echo; out.connect(e); e.connect(build.echo); }
      o.start(t); o.stop(t + dur + 0.05);
    }

    function scheduleMusic() {
      while (nextT < ac.currentTime + 0.6) {
        const bar = Math.floor(step / 8) % CHORDS.length, chord = CHORDS[bar], beat = step % 8;
        if (beat === 0) {   // warm pad: soft triangles through a low-pass, slow swell
          chord.forEach((m, i) => {
            tone(mtof(m), nextT, BEAT * 8.6, { type: i < 2 ? 'sine' : 'triangle', vol: i < 2 ? 0.06 : 0.026, attack: 2.2, lp: 900 });
            tone(mtof(m) * 1.004, nextT, BEAT * 8.6, { type: 'sine', vol: 0.014, attack: 2.6 });
          });
        }
        if (Math.random() < 0.82) {     // gentle arpeggio, a bell-like sine
          const pool = chord.slice(2).map(m => m + 12);
          const m = pool[Math.floor(Math.random() * pool.length)] + (Math.random() < 0.25 ? 12 : 0);
          tone(mtof(m), nextT + (Math.random() * 0.03), 2.4, { vol: 0.042, attack: 0.012, echo: 0.55 });
        }
        if (beat === 4 && Math.random() < 0.5) tone(mtof(chord[0] + 24), nextT, 3.2, { vol: 0.02, attack: 0.05, echo: 0.7 });
        step++; nextT += BEAT;
      }
    }

    function noiseHit(t, dur, freq, vol) {
      const s = ac.createBufferSource(); s.buffer = noiseBuf;
      const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
      const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(sfxBus); s.start(t); s.stop(t + dur + 0.02);
    }

    const api = {
      init() {
        try {
          if (!ac) { build(); nextT = ac.currentTime + 0.15; }
          if (ac.state === 'suspended') ac.resume();
          if (!timer) { scheduleMusic(); timer = setInterval(() => { try { scheduleMusic(); } catch (e) {} }, 200); }
        } catch (e) { ac = null; }
      },
      jump()  { if (!ac) return; const t = ac.currentTime; tone(330, t, 0.22, { vol: 0.05, attack: 0.01, to: sfxBus, slide: 180 }); tone(660, t + 0.02, 0.2, { type: 'triangle', vol: 0.015, attack: 0.01, to: sfxBus, slide: 200 }); },
      land()  { if (!ac) return; const t = ac.currentTime; tone(120, t, 0.14, { vol: 0.07, attack: 0.005, to: sfxBus, slide: -50 }); noiseHit(t, 0.09, 500, 0.05); },
      alarm() { if (!ac) return; const t = ac.currentTime; for (let i = 0; i < 4; i++) tone(i % 2 ? 392 : 523, t + i * 0.28, 0.4, { type: 'triangle', vol: 0.06, attack: 0.02, to: sfxBus }); },
      cage()  { if (!ac) return; const t = ac.currentTime; noiseHit(t, 0.12, 2500, 0.05); tone(880, t + 0.02, 0.5, { vol: 0.03, attack: 0.005, to: sfxBus }); tone(1320, t + 0.1, 0.6, { vol: 0.02, attack: 0.005, to: sfxBus }); },
      levelUp() { if (!ac) return; const t = ac.currentTime; [76, 79, 83, 88].forEach((m, i) => tone(mtof(m), t + i * 0.16, 1.8, { vol: 0.05, attack: 0.02, to: sfxBus, echo: 0.3 })); },
      chime() { if (!ac) return; const t = ac.currentTime; tone(mtof(76), t, 1.2, { vol: 0.045, attack: 0.01, to: sfxBus }); tone(mtof(83), t + 0.14, 1.4, { vol: 0.04, attack: 0.01, to: sfxBus }); },
      crash() {
        if (!ac) return; const t = ac.currentTime;
        tone(196, t, 0.9, { vol: 0.08, attack: 0.01, to: sfxBus, slide: -110 }); tone(147, t + 0.05, 1.1, { type: 'triangle', vol: 0.05, attack: 0.01, to: sfxBus, slide: -70 });
        noiseHit(t, 0.35, 700, 0.07);
        musicBus.gain.cancelScheduledValues(t); musicBus.gain.linearRampToValueAtTime(0.18, t + 0.5);
      },
      resume() { if (!ac) return; const t = ac.currentTime; musicBus.gain.cancelScheduledValues(t); musicBus.gain.linearRampToValueAtTime(0.55, t + 1.5); },
      toggle() {
        muted = !muted; try { localStorage.setItem('earthRunnerMute', muted ? '1' : '0'); } catch (e) {}
        if (ac) master.gain.linearRampToValueAtTime(muted ? 0 : 0.9, ac.currentTime + 0.15);
        else if (!muted) api.init();
        return muted;
      },
      get muted() { return muted; }
    };
    return api;
  })();

  const bM = document.getElementById('bMute');
  const syncMute = () => { bM.textContent = Snd.muted ? '🔇 Sound off (M)' : '🔊 Sound on (M)'; };
  bM.addEventListener('click', () => { Snd.init(); Snd.toggle(); syncMute(); bM.blur(); });
  syncMute();

  // browsers only allow audio after a user gesture: start on the first key/tap
  addEventListener('keydown', () => Snd.init());
  addEventListener('pointerdown', () => Snd.init());

  // ---------- state ----------
  let state = 'ready';   // ready | run | over
  let speed, dist, frame, obstacles, nextSpawn, clouds, stars, hills, flash, shake;
  const LEN = { approach: 600, courtyard: 650, exitAt: 150, escape: 600 };   // story stage lengths (score points)
  let world = 0, level = 1, gates = [], banner = 0, themeCur = null;
  let stage = 'approach', sd = 0, inside = false, castleBlend = 0, gateSpawned = false, exitSpawned = false;
  let cage = null, pr = null, hist = [], chase = { x: -100, on: false }, bannerT = ['', ''], objFlash = 0;
  const P = { x: 90, y: GROUND, vy: 0, w: 34, h: 46, duck: false, onGround: true, jumpHeld: false };

  const rnd = (a, b) => a + Math.random() * (b - a);

  function reset() {
    speed = 7; dist = 0; frame = 0; obstacles = []; nextSpawn = 60; flash = 0; shake = 0;
    world = 0; level = 1; gates = []; banner = 0; themeCur = null;
    stage = 'approach'; sd = 0; inside = false; castleBlend = 0; gateSpawned = false; exitSpawned = false;
    cage = null; pr = null; hist = []; chase = { x: -100, on: false }; objFlash = 0;
    setBanner('QUEST 1', 'Rescue the princess!');
    clouds = Array.from({ length: 5 }, () => ({ x: rnd(0, W), y: rnd(30, 150), s: rnd(0.8, 1.6) }));
    stars = Array.from({ length: 50 }, () => ({ x: rnd(0, W), y: rnd(10, 220), t: rnd(0, 6) }));
    hills = Array.from({ length: 8 }, (_, i) => ({ x: i * 160, h: rnd(40, 100) }));
    P.y = GROUND; P.vy = 0; P.duck = false; P.onGround = true;
  }
  reset();

  // ---------- input ----------
  const keys = {};
  function jump() {
    if (state === 'ready') { state = 'run'; }
    if (state === 'over') { if (overTimer > 25) { reset(); state = 'run'; Snd.resume(); } return; }
    if (stage === 'rescue') { if (cage && cage.sub === 'wait') { cage.sub = 'open'; cage.t = 0; Snd.cage(); } return; }
    if (P.onGround && !P.duck) {
      P.vy = -13.2; P.onGround = false; P.jumpHeld = true;
      Snd.jump(); puff(P.x + 14, GROUND, 8, 2);
    }
  }
  function setDuck(v) {
    P.duck = v;
    if (v && !P.onGround) P.vy = Math.max(P.vy, 9); // fast fall
  }
  addEventListener('keydown', e => {
    if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    if (keys[e.code]) return;
    keys[e.code] = true;
    if (e.code === 'KeyM') { Snd.init(); Snd.toggle(); syncMute(); }
    if (e.code === 'KeyC') cycleChar();
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') jump();
    if (e.code === 'ArrowDown' || e.code === 'KeyS') { if (state === 'ready') state = 'run'; setDuck(true); }
    if (e.code === 'KeyR' && state === 'over') { reset(); state = 'run'; Snd.resume(); }
  });
  addEventListener('keyup', e => {
    keys[e.code] = false;
    if (e.code === 'ArrowDown' || e.code === 'KeyS') setDuck(false);
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') P.jumpHeld = false;
  });
  cv.addEventListener('pointerdown', e => { e.preventDefault(); jump(); });
  addEventListener('pointerup', () => { P.jumpHeld = false; });
  const bJ = document.getElementById('bJump'), bD = document.getElementById('bDuck');
  bJ.addEventListener('pointerdown', e => { e.preventDefault(); jump(); });
  bD.addEventListener('pointerdown', e => { e.preventDefault(); if (state === 'ready') state = 'run'; setDuck(true); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => bD.addEventListener(ev, () => setDuck(false)));

  // ---------- spawning ----------
  function spawn() {
    if (inside && stage !== 'approach') { spawnCastle(); return; }
    const r = Math.random();
    const x = W + 20;
    if (r < 0.2) {
      obstacles.push({ type: 'rock', x, w: 30, h: 24 });
    } else if (r < 0.45) {
      obstacles.push({ type: 'cactus', x, w: 24, h: rnd(44, 66) });
    } else if (r < 0.65) {
      obstacles.push({ type: 'cactus2', x, w: 56, h: 48 });
    } else if (dist > 200) {
      const low = Math.random() < 0.5;   // low bird: jump. high bird: duck.
      obstacles.push({ type: 'bird', x, w: 42, h: 26, y: low ? GROUND - 34 : GROUND - 62 - (Math.random() < .4 ? 22 : 0), low });
    } else {
      obstacles.push({ type: 'rock', x, w: 30, h: 24 });
    }
    const gap = rnd(430, 650) + speed * 30 + (Math.random() < 0.3 ? 260 : 0);   // roomy gaps: not jumping non-stop
    nextSpawn = gap / speed;
  }

  // ---------- collision ----------
  function playerBox() {
    const h = P.duck && P.onGround ? 26 : P.h;
    return { x: P.x + 6, y: P.y - h + 4, w: P.w - 12, h: h - 8 };
  }
  function obsBox(o) {
    if (o.type === 'arrow') return { x: o.x + 2, y: o.top, w: o.w - 4, h: o.h };
    const y = o.type === 'bird' ? o.y - o.h : GROUND - o.h;
    return { x: o.x + 4, y: y + 4, w: o.w - 8, h: o.h - 8 };
  }
  const hit = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  // ---------- story: castle quest ----------
  // approach -> courtyard (pass the guards) -> rescue (free the princess) -> escape (run!)
  const QUEEN_PAL = { g: '#7b3fa8', h: '#b57be0', hair: '#3b2216', c: '#f2c94c' };
  const PRINCESS_PALS = [
    { g: '#e86aa8', h: '#ffa6cf', hair: '#e8b860', c: '#e6ecff' },
    { g: '#4aa8e8', h: '#8fd2ff', hair: '#7a3b22', c: '#f2c94c' },
    { g: '#55c28a', h: '#98e8bb', hair: '#2a1a14', c: '#e6ecff' }
  ];
  function setBanner(t, s) { bannerT = [t, s]; banner = 190; }
  function setStage(s) {
    stage = s; sd = 0;
    inside = s === 'courtyard' || s === 'rescue' || s === 'escape';
    gateSpawned = false; exitSpawned = false;
    const M = {
      approach: ['THE CASTLE', 'Race to the castle!'],
      courtyard: ['THE COURTYARD', 'Slip past the guards'],
      rescue: ['THE DUNGEON', 'The princess is in the cell!'],
      escape: ['RUN!', 'Escape with the princess!']
    };
    setBanner(M[s][0], M[s][1]); objFlash = 120;
  }
  function spawnGate(kind, label) {
    gates.push({ x: W + 60, kind, label, done: false });
    nextSpawn = Math.max(nextSpawn, (W + 420) / speed);
    if (kind === 'enter') gateSpawned = true; else exitSpawned = true;
  }
  function completeQuest() {
    dist += 300; Snd.levelUp();
    if (pr) pr.mode = 'leave';
    chase.on = false; level++;
    setStage('approach');
    setBanner('QUEST ' + (level - 1) + ' COMPLETE', 'The princess is safe! Next: quest ' + level);
  }
  function spawnCastle() {                 // obstacles inside the castle
    const r = Math.random(), x = W + 20;
    if (r < 0.34) obstacles.push({ type: 'guard', x, w: 28, h: 58, seed: Math.random() * 9 });
    else if (r < 0.5 && dist > 120) obstacles.push({ type: 'guard2', x, w: 74, h: 58, seed: Math.random() * 9 });
    else if (r < 0.66) obstacles.push({ type: 'barrel', x, w: 28, h: 32 });
    else if (r < 0.84) obstacles.push({ type: 'arrow', x, w: 54, h: 10, top: GROUND - 46 });   // high: duck
    else obstacles.push({ type: 'arrow', x, w: 54, h: 10, top: GROUND - 18 });                  // low: jump
    nextSpawn = (rnd(400, 580) + speed * 28 + (Math.random() < 0.3 ? 220 : 0)) / speed;
  }
  function updateRescue() {
    if (pr && pr.mode === 'leave') { pr.x += 6; pr.ph += 0.4; if (pr.x > W + 60) pr = null; }
    if (chase.on) chase.x += (22 - chase.x) * 0.04; else if (chase.x > -100) chase.x -= 2;
    if (!cage) return;
    const stop = P.x + 130;
    if (cage.sub === 'arrive') {
      cage.x -= speed;
      if (cage.x < stop + 160) speed *= 0.95;                     // brake smoothly in front of the cell
      if (speed < 0.3 && cage.x < stop + 160) { speed = 0; cage.sub = 'wait'; }
    } else if (cage.sub === 'wait') {
      speed = 0;
    } else if (cage.sub === 'open') {
      speed = 0; cage.t++;
      if (cage.t >= 40) { cage.sub = 'out'; pr.mode = 'walk'; pr.x = cage.x + 50; }
    } else if (cage.sub === 'out') {
      speed = 0; pr.x -= 3; pr.ph += 0.4;
      if (pr.x <= P.x - 19) {
        pr.x = P.x - 19; pr.mode = 'follow'; cage.sub = 'alarm'; cage.t = 0; chase.on = true;
        setBanner('ALARM!', 'The guards are coming - RUN!'); Snd.alarm(); dist += 200;
      }
    } else if (cage.sub === 'alarm') {
      speed = 0; cage.t++;
      if (cage.t > 70) { cage.sub = 'done'; speed = 5; setStage('escape'); }
    } else {
      cage.x -= speed; if (cage.x < -200) cage = null;
    }
  }

  // ---------- update ----------
  let overTimer = 0;
  function update() {
    frame++; tickFx();
    world += state === 'run' ? speed : (state === 'ready' ? 1.5 : 0);   // one scroll value for the whole scene
    for (const c of clouds) { c.x -= c.s * 0.4 + speed * 0.05; if (c.x < -80) { c.x = W + 40; c.y = rnd(30, 150); } }
    if (state !== 'run') { if (state === 'over') overTimer++; return; }

    const base = Math.min(17, 7 + (level - 1) * 1.1);                 // each quest is a little faster
    if (stage !== 'rescue') speed += (base * (stage === 'escape' ? 1.12 : 1) - speed) * 0.01;
    dist += speed * 0.1; sd += speed * 0.1;
    hist.push(P.y); if (hist.length > 40) hist.shift();
    if (banner > 0) banner--;
    if (objFlash > 0) objFlash--;

    // story: approach -> courtyard -> rescue -> escape
    if (stage === 'approach' && !gateSpawned && sd >= LEN.approach) spawnGate('enter', 'CASTLE');
    if (stage === 'courtyard' && !cage && sd >= LEN.courtyard) {
      cage = { x: W + 80, sub: 'arrive', t: 0 };
      pr = { mode: 'cage', x: 0, ph: 0, pal: PRINCESS_PALS[(level - 1) % PRINCESS_PALS.length] };
      setStage('rescue');
    }
    if (stage === 'escape') {
      if (!exitSpawned && sd >= LEN.exitAt) spawnGate('exit', 'FREEDOM');
      if (sd >= LEN.escape) completeQuest();
    }
    for (const g of gates) {
      g.x -= speed;
      if (!g.done && g.x + 118 < P.x + 17) {
        g.done = true;
        if (g.kind === 'enter') setStage('courtyard');
        else { inside = false; setBanner('FREEDOM!', 'Keep running - they are behind you'); }
      }
    }
    gates = gates.filter(g => g.x > -300);
    updateRescue();

    // physics (hold jump = higher)
    if (!P.onGround) {
      P.vy += (P.jumpHeld && P.vy < 0) ? 0.55 : 0.95;
      P.y += P.vy;
      if (P.y >= GROUND) { P.y = GROUND; P.vy = 0; P.onGround = true; puff(P.x + 14, GROUND, 10, 3); Snd.land(); }
    }

    if (stage !== 'rescue') { nextSpawn -= 1; if (nextSpawn <= 0) spawn(); }

    for (const o of obstacles) o.x -= speed + (o.type === 'arrow' ? 5 : 0);
    obstacles = obstacles.filter(o => o.x > -80);

    const pb = playerBox();
    for (const o of obstacles) {
      if (hit(pb, obsBox(o))) {
        state = 'over'; overTimer = 0; shake = 12;
        Snd.crash(); crashFx();
        if (Math.floor(dist) > hi) { hi = Math.floor(dist); saveHi(); }
        return;
      }
    }
    if (Math.floor(dist) > 0 && Math.floor(dist) % 100 === 0 && flash === 0) { flash = 20; Snd.chime(); }
    if (flash > 0) flash--;
  }

  // ---------- drawing ----------
  const TAU = Math.PI * 2;
  const px = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
  function rr(x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
    ctx.fill();
  }
  const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

  // darkness 0.64 .. 1  (always night, moon-lit dusk to deep night)
  function skyT() { return 0.82 + 0.18 * Math.sin(dist / 90); }
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const rgb = (a, al = 1) => `rgba(${a[0]},${a[1]},${a[2]},${al})`;

  // ----- particles -----
  let parts = [];
  function puff(x, y, n, s) {
    for (let i = 0; i < n; i++) parts.push({ x: x + rnd(-4, 4), y: y - 1, vx: rnd(-1.2, 0.4) * s - 1, vy: rnd(-1.6, -0.3) * s, life: rnd(18, 32), max: 32, r: rnd(2, 4), c: [150, 130, 160] });
  }
  function crashFx() {
    const cols = [[255, 90, 74], [255, 190, 80], [255, 255, 255], [180, 140, 255]];
    for (let i = 0; i < 46; i++) parts.push({ x: P.x + 16, y: P.y - 26, vx: rnd(-6, 6), vy: rnd(-8, 2), life: rnd(25, 50), max: 50, r: rnd(2, 5), c: cols[i % 4], g: 0.35 });
  }
  function tickFx() {
    if (!themeCur) themeCur = THEMES[0].map(c => c.slice());
    const target = THEMES[(level - 1) % THEMES.length];     // sky colours glide to the new level's theme
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) themeCur[i][j] += (target[i][j] - themeCur[i][j]) * 0.02;
    castleBlend += ((inside ? 1 : 0) - castleBlend) * 0.04;
    if (state === 'run' && P.onGround && frame % 3 === 0) puff(P.x + 4, GROUND, 1, 1);
    for (const p of parts) { p.x += p.vx - (state === 'run' && !p.g ? speed * 0.6 : 0); p.y += p.vy; p.vy += p.g || 0.02; p.life--; }
    parts = parts.filter(p => p.life > 0);
  }
  const flies = Array.from({ length: 16 }, (_, i) => ({ x: rnd(0, W), y: rnd(GROUND - 110, GROUND - 20), p: rnd(0, 6), s: rnd(0.2, 0.6) }));

  // ----- sky & far scenery -----
  function ridgeY(wx, base, amp, seed) {
    const P0 = 1800;
    return base - amp * (0.5 + 0.28 * Math.sin(TAU * 2 * wx / P0 + seed) + 0.16 * Math.sin(TAU * 5 * wx / P0 + seed * 2) + 0.08 * Math.sin(TAU * 11 * wx / P0 + seed * 3));
  }
  function drawRidge(f, base, amp, col, seed, trees) {
    const off = world * f;
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.moveTo(0, GROUND);
    for (let sx = 0; sx <= W + 6; sx += 6) ctx.lineTo(sx, ridgeY(sx + off, base, amp, seed));
    ctx.lineTo(W + 6, GROUND); ctx.closePath(); ctx.fill();
    if (trees) {
      const step = 44, first = Math.floor(off / step) * step;
      for (let wx = first; wx < off + W + step; wx += step) {
        const k = hash(wx + seed * 9);
        if (k < 0.35) continue;
        const sx = wx - off + k * 18, y = ridgeY(wx, base, amp, seed) + 3, h = 22 + k * 26;
        ctx.beginPath(); ctx.moveTo(sx, y - h); ctx.lineTo(sx + 9, y); ctx.lineTo(sx - 9, y); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(sx, y - h * 0.62); ctx.lineTo(sx + 12, y - h * 0.12); ctx.lineTo(sx - 12, y - h * 0.12); ctx.closePath(); ctx.fill();
      }
    }
  }

  // ----- levels: each one has its own sky -----
  const THEMES = [
    [[6, 8, 28], [22, 22, 66], [70, 60, 130]],      // 1 moonlit violet
    [[4, 20, 34], [10, 52, 74], [40, 120, 130]],    // 2 teal hollow
    [[30, 8, 26], [74, 22, 56], [175, 76, 88]],     // 3 crimson dusk
    [[6, 10, 46], [20, 36, 104], [74, 104, 186]],   // 4 deep blue
    [[4, 26, 20], [12, 68, 52], [64, 146, 104]]     // 5 emerald
  ];
  const LEVEL_NAMES = ['Moonlit Meadow', 'Teal Hollow', 'Crimson Keep', 'Frostbound Vale', 'Emerald Realm'];
  const sc = (a, k) => a.map(v => Math.min(255, Math.round(v * k)));

  // ----- distant castles on the hills (parallax) -----
  function tower(x, base, w, h, col, k) {
    ctx.fillStyle = col; ctx.fillRect(x, base - h, w, h + 40);
    for (let i = 0; i < w; i += 8) ctx.fillRect(x + i, base - h - 6, 5, 7);                     // battlements
    ctx.beginPath(); ctx.moveTo(x - 4, base - h - 5); ctx.lineTo(x + w / 2, base - h - 30 - k * 8); ctx.lineTo(x + w + 4, base - h - 5); ctx.fill(); // roof
    ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x + w / 2, base - h - 30 - k * 8); ctx.lineTo(x + w / 2, base - h - 42 - k * 8); ctx.stroke();
    const fl = Math.sin(frame / 7 + x) * 2;                                                      // flag
    ctx.fillStyle = '#c4455a'; ctx.beginPath(); ctx.moveTo(x + w / 2, base - h - 42 - k * 8); ctx.lineTo(x + w / 2 + 11, base - h - 39 - k * 8 + fl); ctx.lineTo(x + w / 2, base - h - 35 - k * 8); ctx.fill();
  }
  function windowsGlow(x, y, w, h, seed) {
    for (let i = 0; i < w; i += 14) for (let j = 12; j < h - 6; j += 20) {
      if (hash(seed + i * 3.1 + j) < 0.35) continue;
      const fl = 0.65 + 0.35 * Math.sin(frame / 20 + seed + i + j);
      ctx.fillStyle = `rgba(255,205,110,${fl})`; ctx.fillRect(x + i + 3, y + j, 4, 7);
      ctx.fillStyle = `rgba(255,205,110,${fl * 0.12})`; ctx.fillRect(x + i - 1, y + j - 4, 12, 15);
    }
  }
  function drawCastles() {
    const off = world * 0.10, SP = 1500;
    const col = rgb(sc(themeCur[1], 0.6));
    for (let k = Math.floor((off - 420) / SP); k <= Math.floor((off + W) / SP); k++) {
      if (k > 0 && hash(k * 7.7) < 0.2) continue;
      const wx = 480 + k * SP, kk = hash(k * 3.3), wallW = 150 + kk * 70, wallH = 52 + kk * 22;
      const sx = wx - off, base = ridgeY(wx + wallW / 2, 262, 60, 4.1) + 8;
      if (sx > W + 20 || sx + wallW + 80 < -20) continue;
      ctx.fillStyle = col; ctx.fillRect(sx, base - wallH, wallW, wallH + 40);
      for (let i = 0; i < wallW; i += 12) ctx.fillRect(sx + i, base - wallH - 7, 7, 8);
      tower(sx - 18, base, 34, wallH + 36, col, 0);
      tower(sx + wallW - 16, base, 34, wallH + 28, col, 0);
      tower(sx + wallW / 2 - 24, base - wallH + 4, 48, 58 + kk * 20, col, 1);                       // central keep
      windowsGlow(sx + 8, base - wallH, wallW - 16, wallH, k * 11);
      windowsGlow(sx + wallW / 2 - 22, base - wallH - 54 - kk * 20, 44, 58 + kk * 20, k * 5 + 2);
      ctx.fillStyle = '#0c0a1c'; ctx.beginPath(); ctx.moveTo(sx + wallW / 2 - 9, base + 8); ctx.lineTo(sx + wallW / 2 - 9, base - 16); ctx.arc(sx + wallW / 2, base - 16, 9, Math.PI, 0); ctx.lineTo(sx + wallW / 2 + 9, base + 8); ctx.fill();
    }
  }

  // ----- level gate: a big stone castle arch the runner passes through -----
  function drawGate(g) {
    const x = g.x, top = GROUND - 232, stone = '#2f2b55', stoneHi = '#4a4682', stoneLo = '#201d3d';
    const tw = 58, gap = 120, total = tw * 2 + gap;
    const brick = (bx, by, w, h) => {
      ctx.strokeStyle = 'rgba(0,0,0,.28)'; ctx.lineWidth = 1;
      for (let r = 0, y = by; y < by + h; y += 14, r++) {
        ctx.beginPath(); ctx.moveTo(bx, y); ctx.lineTo(bx + w, y); ctx.stroke();
        for (let c = (r % 2) * 14; c < w; c += 28) { ctx.beginPath(); ctx.moveTo(bx + c, y); ctx.lineTo(bx + c, y + 14); ctx.stroke(); }
      }
    };
    // warm light inside the archway
    const lg = ctx.createRadialGradient(x + total / 2, GROUND - 90, 10, x + total / 2, GROUND - 90, 150);
    lg.addColorStop(0, 'rgba(255,200,120,.30)'); lg.addColorStop(1, 'rgba(255,200,120,0)');
    ctx.fillStyle = lg; ctx.fillRect(x - 60, GROUND - 240, total + 120, 250);
    if (g.kind === 'exit') drawQueenNPC(x + total / 2);
    // towers
    [x, x + tw + gap].forEach((tx, i) => {
      ctx.fillStyle = stone; ctx.fillRect(tx, top, tw, 232);
      ctx.fillStyle = i ? stoneLo : stoneHi; ctx.fillRect(i ? tx + tw - 8 : tx, top, 8, 232);
      brick(tx, top, tw, 232);
      ctx.fillStyle = stone; for (let b = 0; b < tw; b += 14) ctx.fillRect(tx + b, top - 12, 9, 12);
      // slit window
      ctx.fillStyle = '#0c0a1c'; rr(tx + tw / 2 - 3, top + 40, 6, 22, 3);
      // torch
      const tx2 = i ? tx - 2 : tx + tw + 2, fy = GROUND - 120, fl = Math.sin(frame / 3 + i * 2);
      ctx.fillStyle = '#5a3a22'; ctx.fillRect(tx2 - 2, fy, 4, 12);
      const tg = ctx.createRadialGradient(tx2, fy - 4, 0, tx2, fy - 4, 46); tg.addColorStop(0, 'rgba(255,170,60,.55)'); tg.addColorStop(1, 'rgba(255,170,60,0)');
      ctx.fillStyle = tg; ctx.fillRect(tx2 - 46, fy - 50, 92, 92);
      ctx.fillStyle = '#ff9a2e'; ctx.beginPath(); ctx.moveTo(tx2 - 5, fy); ctx.quadraticCurveTo(tx2 - 6 + fl, fy - 12, tx2 + fl, fy - 20 - fl * 2); ctx.quadraticCurveTo(tx2 + 6, fy - 10, tx2 + 5, fy); ctx.fill();
      ctx.fillStyle = '#ffe08a'; ctx.beginPath(); ctx.ellipse(tx2, fy - 4, 2.5, 6, 0, 0, TAU); ctx.fill();
    });
    // lintel with arch cut-out
    ctx.fillStyle = stone; ctx.beginPath();
    ctx.rect(x, top, total, 96);
    ctx.moveTo(x + tw, top + 96); ctx.lineTo(x + tw, top + 96); ctx.arc(x + total / 2, top + 96, gap / 2, Math.PI, 0, false);
    ctx.fill('evenodd');
    ctx.save(); ctx.beginPath(); ctx.rect(x, top, total, 96); ctx.arc(x + total / 2, top + 96, gap / 2, 0, TAU); ctx.clip('evenodd');
    brick(x, top, total, 96); ctx.restore();
    ctx.strokeStyle = stoneHi; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x + total / 2, top + 96, gap / 2 + 1, Math.PI, 0); ctx.stroke();
    for (let b = 0; b < total; b += 14) { ctx.fillStyle = stone; ctx.fillRect(x + b, top - 12, 9, 12); }
    // banner
    const bx = x + total / 2 - 58;
    ctx.fillStyle = '#a82f45'; ctx.fillRect(bx, top + 2, 116, 30);
    ctx.strokeStyle = '#f0b84a'; ctx.lineWidth = 2; ctx.strokeRect(bx + 3, top + 5, 110, 24);
    text(g.label, x + total / 2, top + 24, 18, '#ffe08a');
  }

  function drawSky() {
    if (!themeCur) themeCur = THEMES[0].map(c => c.slice());
    const top = themeCur[0].map(Math.round), mid = themeCur[1].map(Math.round), bot = themeCur[2].map(Math.round);
    const g = ctx.createLinearGradient(0, 0, 0, GROUND);
    g.addColorStop(0, rgb(top)); g.addColorStop(0.65, rgb(mid)); g.addColorStop(1, rgb(bot));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, GROUND);

    // stars
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i], tw = (Math.sin(frame / 18 + s.t * 3) + 1) / 2, big = i % 7 === 0;
      ctx.globalAlpha = 0.35 + tw * 0.65;
      px(s.x, s.y, big ? 3 : 2, big ? 3 : 2, big ? '#fff6d8' : '#cfd6ff');
      if (big && tw > .6) { px(s.x - 3, s.y + 1, 9, 1, '#fff6d8'); px(s.x + 1, s.y - 3, 1, 9, '#fff6d8'); }
    }
    ctx.globalAlpha = 1;
    // shooting star
    const ss = frame % 520;
    if (ss < 28) { const k = ss / 28; ctx.strokeStyle = `rgba(255,255,255,${1 - k})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(120 + k * 260, 30 + k * 90); ctx.lineTo(120 + k * 260 - 40, 30 + k * 90 - 16); ctx.stroke(); }

    // moon with glow & craters
    const mx = W * 0.76, my = 78;
    const gl = ctx.createRadialGradient(mx, my, 20, mx, my, 150);
    gl.addColorStop(0, 'rgba(190,200,255,0.38)'); gl.addColorStop(1, 'rgba(190,200,255,0)');
    ctx.fillStyle = gl; ctx.fillRect(mx - 160, my - 160, 320, 320);
    ctx.fillStyle = '#eef0ff'; ctx.beginPath(); ctx.arc(mx, my, 31, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(150,160,210,0.45)';
    [[-10, -8, 7], [8, 6, 9], [-6, 14, 4], [14, -12, 4]].forEach(([dx, dy, r]) => { ctx.beginPath(); ctx.arc(mx + dx, my + dy, r, 0, TAU); ctx.fill(); });

    // aurora ribbon
    ctx.globalAlpha = 0.10 + 0.05 * Math.sin(frame / 60);
    ctx.fillStyle = '#4dffc3';
    ctx.beginPath(); ctx.moveTo(0, 90);
    for (let x = 0; x <= W; x += 30) ctx.lineTo(x, 70 + Math.sin(x / 90 + frame / 70) * 22);
    for (let x = W; x >= 0; x -= 30) ctx.lineTo(x, 130 + Math.sin(x / 70 + frame / 55) * 26);
    ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;

    // clouds, lit from the moon
    for (const c of clouds) {
      const k = c.s; ctx.globalAlpha = 0.28;
      ctx.fillStyle = '#9a8fd6'; rr(c.x, c.y, 70 * k, 12 * k, 6 * k); rr(c.x + 12 * k, c.y - 8 * k, 38 * k, 14 * k, 7 * k);
      ctx.fillStyle = '#d6dcff'; rr(c.x + 12 * k, c.y - 8 * k, 38 * k, 4 * k, 2 * k);
    }
    ctx.globalAlpha = 1;

    drawRidge(0.04, 238, 80, rgb(sc(mid, 1.35)), 1.3, false);
    drawRidge(0.10, 262, 60, rgb(sc(mid, 0.9)), 4.1, true);
    drawCastles(); drawGoalCastle();
    drawRidge(0.22, 284, 34, rgb(sc(top, 1.6)), 2.2, true);

    // low fog
    const fg = ctx.createLinearGradient(0, GROUND - 60, 0, GROUND);
    fg.addColorStop(0, 'rgba(140,130,210,0)'); fg.addColorStop(1, 'rgba(140,130,210,0.30)');
    ctx.fillStyle = fg; ctx.fillRect(0, GROUND - 60, W, 60);

    // fireflies
    for (const f of flies) {
      f.x -= speed * 0.35 * f.s + 0.2; f.p += 0.05;
      if (f.x < -10) { f.x = W + 10; f.y = rnd(GROUND - 110, GROUND - 20); }
      const y = f.y + Math.sin(f.p) * 8, a = 0.4 + 0.6 * ((Math.sin(f.p * 2) + 1) / 2);
      const fgr = ctx.createRadialGradient(f.x, y, 0, f.x, y, 9);
      fgr.addColorStop(0, `rgba(210,255,140,${a})`); fgr.addColorStop(1, 'rgba(210,255,140,0)');
      ctx.fillStyle = fgr; ctx.fillRect(f.x - 9, y - 9, 18, 18);
      px(f.x - 1, y - 1, 2, 2, '#f4ffd0');
    }
  }

  // ----- the earth: grass, topsoil, subsoil, bedrock -----
  function drawEarth() {
    const scroll = world;
    const g1 = ctx.createLinearGradient(0, GROUND, 0, GROUND + 100);
    g1.addColorStop(0, '#5a3d2a'); g1.addColorStop(0.45, '#432c24'); g1.addColorStop(1, '#241a26');
    ctx.fillStyle = g1; ctx.fillRect(0, GROUND, W, H - GROUND);
    // strata
    ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(0, GROUND + 42, W, 2); ctx.fillRect(0, GROUND + 70, W, 2);
    ctx.fillStyle = 'rgba(255,200,150,0.07)'; ctx.fillRect(0, GROUND + 14, W, 2);

    const wrap = (v, m) => ((v % m) + m) % m;
    for (let i = 0; i < 46; i++) {
      const bx = wrap(i * 97 - scroll, W + 80) - 40, by = GROUND + 20 + ((i * 53) % 76), k = i % 6;
      if (k === 0) { ctx.fillStyle = '#7d6f8a'; rr(bx, by, 12, 7, 3); ctx.fillStyle = '#a79bb8'; rr(bx + 2, by + 1, 5, 2, 1); }
      else if (k === 1) { ctx.fillStyle = '#2b1e2a'; rr(bx, by, 6, 4, 2); }
      else if (k === 2) { // buried bone
        ctx.fillStyle = '#d8d2c0'; rr(bx, by, 16, 3, 1.5); rr(bx - 2, by - 2, 5, 7, 2.5); rr(bx + 13, by - 2, 5, 7, 2.5);
      } else if (k === 3 && by > GROUND + 50) { // glinting gem
        const tw = (Math.sin(frame / 10 + i) + 1) / 2, c = i % 12 === 3 ? '120,255,230' : '255,120,220';
        ctx.fillStyle = `rgba(${c},${0.5 + tw * 0.5})`;
        ctx.beginPath(); ctx.moveTo(bx + 4, by); ctx.lineTo(bx + 8, by + 4); ctx.lineTo(bx + 4, by + 8); ctx.lineTo(bx, by + 4); ctx.fill();
        ctx.fillStyle = `rgba(${c},${tw * 0.25})`; ctx.fillRect(bx - 6, by - 6, 20, 20);
      } else if (k === 4) { ctx.strokeStyle = '#3a271d'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx, GROUND + 12); ctx.quadraticCurveTo(bx + 6, by - 8, bx + 2, by); ctx.stroke(); }
      else { px(bx, by, 3, 3, '#2a1c1c'); }
    }
    // grass strip
    const gg = ctx.createLinearGradient(0, GROUND - 2, 0, GROUND + 14);
    gg.addColorStop(0, '#5ee08a'); gg.addColorStop(0.3, '#2f9a58'); gg.addColorStop(1, '#1e5f45');
    ctx.fillStyle = gg; ctx.fillRect(0, GROUND, W, 13);
    ctx.fillStyle = 'rgba(200,255,220,0.5)'; ctx.fillRect(0, GROUND, W, 2);   // moonlit edge
    // blades & tufts
    for (let i = 0; i < 70; i++) {
      const gx = wrap(i * 41 - scroll, W + 40) - 20, h = 4 + (i * 7) % 6;
      ctx.fillStyle = i % 3 ? '#49c878' : '#78f0a0';
      ctx.beginPath(); ctx.moveTo(gx, GROUND + 1); ctx.lineTo(gx + 2, GROUND - h); ctx.lineTo(gx + 4, GROUND + 1); ctx.fill();
    }
    // night flowers
    for (let i = 0; i < 9; i++) {
      const fx = wrap(i * 163 - scroll, W + 60) - 30, tw = (Math.sin(frame / 14 + i * 2) + 1) / 2;
      px(fx + 1, GROUND - 9, 1, 9, '#2f9a58');
      ctx.fillStyle = `rgba(150,200,255,${0.6 + tw * 0.4})`; ctx.beginPath(); ctx.arc(fx + 1.5, GROUND - 10, 3, 0, TAU); ctx.fill();
    }
  }

  // ----- the runner -----
  function limb(x, y, len, w, ang, col, boot) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    ctx.fillStyle = col; rr(-w / 2, 0, w, len, w / 2);
    if (boot) { ctx.fillStyle = '#2a1f2e'; rr(-w / 2, len - 4, w + 7, 6, 3); }
    ctx.restore();
  }
  // ----- playable characters -----
  const SKINS = [
    { name: 'Runner', kind: 'runner', jacket: '#d4533f', hi: '#f08a6c', pants: '#2f3f7a', pants2: '#27346a', arm2: '#b8402f', scarf: ['#ff9a3c', '#ffb865'], belt: '#5a2a2a' },
    { name: 'Queen',  kind: 'queen',  jacket: '#7b3fa8', hi: '#b57be0', pants: '#4b2a78', pants2: '#3d2262', arm2: '#6a3290', scarf: ['#6a2f9a', '#c9a0f0'], belt: '#f2c94c' },
    { name: 'Knight', kind: 'knight', jacket: '#8f9bb5', hi: '#cdd6ea', pants: '#505a78', pants2: '#434c68', arm2: '#79849f', scarf: ['#b02a3c', '#d84a5c'], belt: '#e8c24a' }
  ];
  let skinIdx = 0;
  try { skinIdx = Math.max(0, Math.min(SKINS.length - 1, +localStorage.getItem('earthRunnerChar') || 0)); } catch (e) {}
  const bC = document.getElementById('bChar');
  const syncChar = () => { bC.textContent = '🎭 ' + SKINS[skinIdx].name + ' (C)'; };
  function cycleChar() {
    skinIdx = (skinIdx + 1) % SKINS.length;
    try { localStorage.setItem('earthRunnerChar', String(skinIdx)); } catch (e) {}
    syncChar(); bC.blur();
  }
  bC.addEventListener('click', cycleChar);
  syncChar();

  function headgear(k, cx, cy) {
    if (k === 'runner') {
      ctx.fillStyle = '#243a66'; ctx.beginPath(); ctx.arc(cx - 2, cy - 2, 10.5, Math.PI * 0.85, Math.PI * 2.05); ctx.fill();
      ctx.fillStyle = '#34508c'; ctx.beginPath(); ctx.arc(cx - 6, cy - 4, 5, Math.PI, Math.PI * 1.9); ctx.fill();
    } else if (k === 'queen') {
      ctx.fillStyle = '#3b2216'; ctx.beginPath(); ctx.arc(cx - 3, cy, 10.5, Math.PI * 0.55, Math.PI * 2.1); ctx.fill();   // hair
      for (let i = 0; i < 4; i++) { ctx.fillStyle = '#3b2216'; rr(cx - 12 - i * 3.5, cy + 1 + i * 2.5 + Math.sin(frame * .4 - i) * 1.5, 8, 5, 2.5); }
      ctx.fillStyle = '#f2c94c'; ctx.fillRect(cx - 7, cy - 13, 14, 5);                                                       // crown
      [-7, -2, 3].forEach(dx => { ctx.beginPath(); ctx.moveTo(cx + dx, cy - 13); ctx.lineTo(cx + dx + 2.5, cy - 20); ctx.lineTo(cx + dx + 5, cy - 13); ctx.fill(); });
      ctx.fillStyle = '#e0364f'; ctx.fillRect(cx - 1, cy - 12, 3, 3);
    } else {
      ctx.fillStyle = '#a9b4cc'; ctx.beginPath(); ctx.arc(cx - 1, cy - 1, 11, Math.PI, Math.PI * 2); ctx.fill(); ctx.fillRect(cx - 12, cy - 1, 11, 10);
      ctx.fillStyle = '#6c7794'; ctx.fillRect(cx - 12, cy + 1, 23, 2);
      ctx.fillStyle = '#10142a'; ctx.fillRect(cx + 2, cy - 4, 9, 3);                                                          // visor slit
      for (let i = 0; i < 5; i++) { ctx.fillStyle = i % 2 ? '#b02a3c' : '#d84a5c'; rr(cx - 4 - i * 4, cy - 15 + Math.sin(frame * .45 - i * .7) * 2 + i * .8, 8 - i * .6, 5, 2); } // plume
    }
  }
  function eyes(k, cx, cy, over) {
    if (k === 'knight' && !over) return;
    if (over) { ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx + 3, cy - 2); ctx.lineTo(cx + 8, cy + 3); ctx.moveTo(cx + 8, cy - 2); ctx.lineTo(cx + 3, cy + 3); ctx.stroke(); return; }
    ctx.fillStyle = '#fff'; ctx.fillRect(cx + 4, cy - 2, 5, 5); ctx.fillStyle = '#10142a'; ctx.fillRect(cx + 6, cy - 1, 3, 3);
  }

  function drawPlayer() {
    const bx = P.x, by = P.y, over = state === 'over';
    const duck = P.duck && P.onGround && !over, air = !P.onGround;
    const ph = world / 22;
    const cx = bx + 17;
    const sk = SKINS[skinIdx], k = sk.kind;

    // ground shadow
    const hgt = Math.max(0, GROUND - by);
    ctx.fillStyle = `rgba(0,0,0,${0.35 - Math.min(0.25, hgt / 400)})`;
    ctx.beginPath(); ctx.ellipse(cx, GROUND + 3, Math.max(8, 20 - hgt / 8), 4, 0, 0, TAU); ctx.fill();

    // lantern light on the world
    if (!over) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const lg = ctx.createRadialGradient(cx + 6, by - 30, 4, cx + 6, by - 30, 190);
      lg.addColorStop(0, 'rgba(255,190,110,0.30)'); lg.addColorStop(1, 'rgba(255,190,110,0)');
      ctx.fillStyle = lg; ctx.fillRect(cx - 190, by - 220, 400, 400);
      ctx.restore();
    }

    ctx.save();
    if (over) { ctx.translate(cx, by); ctx.rotate(-1.45); ctx.translate(-cx, -by - 10); }
    const jacket = sk.jacket, jacketHi = sk.hi, pants = sk.pants, skin = '#f4cba6';

    if (duck) {
      // slide
      const hx = bx + 8, hy = by - 13;
      limb(hx, hy, 24, 8, 1.45, pants, true); limb(hx, hy, 22, 8, 1.0, sk.pants2, true);
      ctx.save(); ctx.translate(hx, hy); ctx.rotate(1.2);
      ctx.fillStyle = jacket; rr(-8, -22, 17, 24, 6); ctx.fillStyle = jacketHi; rr(-8, -22, 5, 24, 3);
      limb(0, -17, 15, 6, 2.6, jacket);
      ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(2, -30, 9, 0, TAU); ctx.fill();
      headgear(k, 2, -30); eyes(k, 2, -30, false);
      ctx.restore();
      for (let i = 0; i < 9; i++) { ctx.fillStyle = i % 2 ? sk.scarf[0] : sk.scarf[1]; rr(hx - 4 - i * 5, hy - 22 + Math.sin(frame * .4 - i * .7) * 2 + i * .6, 8 - i * .5, 5 - i * .35, 2); }
      ctx.restore(); return;
    }

    const hipx = cx, hipy = by - 25;
    let a1, a2, ar1, ar2;
    if (air) { a1 = 0.9; a2 = -0.55; ar1 = -2.2; ar2 = 2.4; }
    else if (over) { a1 = 0.3; a2 = -0.3; ar1 = 2.2; ar2 = -2.2; }
    else { a1 = Math.sin(ph) * 1.0; a2 = -a1; ar1 = Math.sin(ph) * 1.1; ar2 = -ar1; }
    limb(hipx, hipy, 25, 8, a2, sk.pants2, true);
    limb(hipx, hipy, 25, 8, a1, pants, true);

    if (k === 'queen') {   // flowing gown over the legs
      const sw = air ? 4 : Math.sin(ph) * 3;
      ctx.fillStyle = sk.jacket; ctx.beginPath(); ctx.moveTo(hipx - 9, hipy - 4); ctx.lineTo(hipx + 9, hipy - 4); ctx.lineTo(hipx + 18 + sw, by - 7); ctx.lineTo(hipx - 18 + sw, by - 7); ctx.fill();
      ctx.fillStyle = sk.hi; ctx.beginPath(); ctx.moveTo(hipx - 9, hipy - 4); ctx.lineTo(hipx - 3, hipy - 4); ctx.lineTo(hipx - 4 + sw, by - 7); ctx.lineTo(hipx - 18 + sw, by - 7); ctx.fill();
      ctx.fillStyle = '#f2c94c'; ctx.fillRect(hipx - 18 + sw, by - 9, 36, 3);
    }

    ctx.save(); ctx.translate(hipx, hipy); ctx.rotate(over ? 0 : 0.2);
    limb(2, -21, 17, 6, ar2, sk.arm2);                                    // back arm
    ctx.fillStyle = jacket; rr(-9, -26, 18, 28, 6);                       // torso
    ctx.fillStyle = jacketHi; rr(-9, -26, 5, 28, 3);
    if (k === 'knight') { ctx.fillStyle = '#b02a3c'; rr(-2, -24, 6, 26, 2); }
    ctx.fillStyle = sk.belt; ctx.fillRect(-9, -3, 18, 3);                 // belt
    limb(2, -22, 17, 6, ar1, jacket);                                     // front arm
    if (k === 'knight') { ctx.fillStyle = jacketHi; ctx.beginPath(); ctx.arc(2, -22, 6, 0, TAU); ctx.fill(); }
    // head
    ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(3, -36, 9.5, 0, TAU); ctx.fill();
    headgear(k, 3, -36); eyes(k, 3, -36, over);
    // scarf / veil / plume-cape
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = i % 2 ? sk.scarf[0] : sk.scarf[1];
      rr(-6 - i * 5.5, -29 + Math.sin(frame * .45 - i * .7) * 3 + i * 0.5, 9 - i * .6, 6 - i * .4, 2);
    }
    ctx.restore();
    ctx.restore();
  }

  // ----- castle people: soldier guards and the queen -----
  function drawGuard(x, dir, seed, run) {     // dir 1 = faces right, -1 = faces left; run = chasing pose
    const b = run ? -Math.abs(Math.sin(frame * 0.5 + seed)) * 3 : Math.sin(frame / 25 + seed) * 1;
    ctx.save(); ctx.translate(x, GROUND); ctx.scale(dir, 1);
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(0, 3, 17, 3.5, 0, 0, TAU); ctx.fill();
    if (run) { const a = Math.sin(frame * 0.5 + seed) * 0.9; limb(0, -26, 26, 8, a, '#3a3f5c', true); limb(0, -26, 26, 8, -a, '#2e3250', true); }
    else {
      ctx.fillStyle = '#3a3f5c'; rr(-8, -26, 7, 26, 3); rr(2, -26, 7, 26, 3);                   // legs
      ctx.fillStyle = '#1e1b30'; rr(-9, -4, 10, 5, 2); rr(1, -4, 11, 5, 2);                     // boots
    }
    ctx.save(); if (run) { ctx.translate(15, -46); ctx.rotate(1.05); ctx.translate(-15, 46); }
    ctx.fillStyle = '#6b4a2b'; ctx.fillRect(15, -94, 3, 96);                                    // spear shaft
    ctx.fillStyle = '#e4eaf8'; ctx.beginPath(); ctx.moveTo(16.5, -112); ctx.lineTo(21, -92); ctx.lineTo(12, -92); ctx.fill();
    ctx.fillStyle = '#b02a3c'; ctx.beginPath(); ctx.moveTo(18, -88); ctx.lineTo(30 + Math.sin(frame / 8 + seed) * 2, -83); ctx.lineTo(18, -77); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#8f9bb5'; rr(-11, -52 + b, 22, 28, 5);                                     // armour
    ctx.fillStyle = '#cdd6ea'; rr(-11, -52 + b, 5, 28, 3);
    ctx.fillStyle = '#b02a3c'; rr(-4, -50 + b, 9, 30, 2);                                       // tabard
    ctx.fillStyle = '#e8c24a'; ctx.fillRect(-11, -28 + b, 22, 3);
    ctx.fillStyle = '#8f9bb5'; rr(8, -49 + b, 9, 5, 2); rr(13, -49 + b, 5, 15, 2);              // arm on spear
    ctx.fillStyle = '#2d4a8a'; ctx.beginPath(); ctx.ellipse(-12, -38 + b, 8, 11, 0, 0, TAU); ctx.fill();  // shield
    ctx.strokeStyle = '#e8c24a'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#e8c24a'; ctx.fillRect(-14, -44 + b, 4, 12); ctx.fillRect(-18, -40 + b, 12, 3);
    ctx.fillStyle = '#f0c8a0'; ctx.beginPath(); ctx.arc(1, -60 + b, 8, 0, TAU); ctx.fill();     // head
    ctx.fillStyle = '#a9b4cc'; ctx.beginPath(); ctx.arc(0, -61 + b, 9.5, Math.PI, TAU); ctx.fill(); ctx.fillRect(-9.5, -61 + b, 7, 11);
    ctx.fillStyle = '#6c7794'; ctx.fillRect(-9.5, -61 + b, 19, 2.5);
    for (let i = 0; i < 3; i++) { ctx.fillStyle = i % 2 ? '#b02a3c' : '#d84a5c'; rr(-5 - i * 4, -74 + b + i * 1.5 + Math.sin(frame / 9 + i) * 1.2, 9, 5, 2); }   // plume
    ctx.fillStyle = '#10142a'; ctx.fillRect(3, -60 + b, 2, 2);
    ctx.restore();
  }

  function drawQueenNPC(x) { drawLadyStand(x, QUEEN_PAL, 0.45); }
  function drawLadyStand(x, pal, amp) {
    const b = Math.sin(frame / 30), wave = Math.sin(frame / 7) * amp;
    ctx.save(); ctx.translate(x, GROUND);
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(0, 3, 24, 4, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = pal.hair; rr(-12, -68 + b, 6, 34, 3); rr(6, -68 + b, 6, 28, 3);              // long hair (back)
    ctx.fillStyle = pal.g; ctx.beginPath(); ctx.moveTo(-9, -52 + b); ctx.lineTo(9, -52 + b); ctx.lineTo(25, -5); ctx.quadraticCurveTo(0, 5, -25, -5); ctx.closePath(); ctx.fill();   // gown
    ctx.fillStyle = pal.h; ctx.beginPath(); ctx.moveTo(-9, -52 + b); ctx.lineTo(-2, -52 + b); ctx.lineTo(-5, -3); ctx.lineTo(-25, -5); ctx.fill();
    ctx.fillStyle = pal.c; rr(-24, -9, 48, 4, 2);                                             // gold hem
    ctx.fillStyle = pal.g; rr(-9, -58 + b, 18, 24, 5);                                        // bodice
    ctx.fillStyle = pal.c; ctx.fillRect(-9, -38 + b, 18, 3);
    ctx.fillStyle = '#f0c8a0';
    ctx.save(); ctx.translate(-9, -54 + b); ctx.rotate(0.25); rr(-2.5, 0, 5, 20, 2.5); ctx.restore();                // resting arm
    ctx.save(); ctx.translate(9, -54 + b); ctx.rotate(-2.4 + wave); rr(-2.5, 0, 5, 20, 2.5); ctx.restore();          // waving arm
    ctx.beginPath(); ctx.arc(0, -66 + b, 8.5, 0, TAU); ctx.fill();                                // head
    ctx.fillStyle = pal.hair; ctx.beginPath(); ctx.arc(0, -68 + b, 9.5, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
    ctx.fillStyle = pal.c; ctx.fillRect(-8, -80 + b, 16, 5);                                  // crown
    [-8, -3, 2].forEach(dx => { ctx.beginPath(); ctx.moveTo(x * 0 + dx, -80 + b); ctx.lineTo(dx + 3, -87 + b); ctx.lineTo(dx + 6, -80 + b); ctx.fill(); });
    ctx.fillStyle = '#e0364f'; ctx.fillRect(-1.5, -79 + b, 3, 3);
    ctx.fillStyle = '#10142a'; ctx.fillRect(-4, -67 + b, 2, 2); ctx.fillRect(2, -67 + b, 2, 2);   // eyes
    ctx.strokeStyle = '#a0404c'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(0, -63 + b, 3, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
    const tw = (Math.sin(frame / 10) + 1) / 2;                                                    // sparkle
    ctx.fillStyle = `rgba(255,240,170,${0.4 + tw * 0.6})`; ctx.fillRect(14, -90 + b, 2, 6); ctx.fillRect(12, -88 + b, 6, 2);
    ctx.restore();
  }

  // ----- obstacles -----
  function drawObstacle(o) {
    const x = o.x;
    if (o.type === 'guard') { drawGuard(x + 14, -1, o.seed); return; }
    if (o.type === 'guard2') { drawGuard(x + 14, -1, o.seed); drawGuard(x + 58, -1, o.seed + 2); return; }
    if (o.type === 'barrel') {
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(x + 14, GROUND + 3, 17, 3.5, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#7a4a26'; rr(x, GROUND - 32, 28, 32, 8);
      ctx.fillStyle = '#9a6234'; rr(x + 3, GROUND - 32, 8, 32, 4);
      ctx.fillStyle = '#4b4b60'; ctx.fillRect(x, GROUND - 24, 28, 3); ctx.fillRect(x, GROUND - 9, 28, 3);
      return;
    }
    if (o.type === 'arrow') {
      const y = o.top + 5;
      ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillRect(x + 54, y - 1, 34, 2);
      ctx.fillStyle = '#8a6a44'; ctx.fillRect(x + 8, y - 1.5, 44, 3);
      ctx.fillStyle = '#dfe6f5'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 11, y - 5); ctx.lineTo(x + 11, y + 5); ctx.fill();
      ctx.fillStyle = '#c4455a'; ctx.beginPath(); ctx.moveTo(x + 44, y); ctx.lineTo(x + 56, y - 5); ctx.lineTo(x + 53, y); ctx.lineTo(x + 56, y + 5); ctx.fill();
      return;
    }
    if (o.type !== 'bird') {          // contact shadow
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(x + o.w / 2, GROUND + 3, o.w / 2 + 2, 3.5, 0, 0, TAU); ctx.fill();
    }
    if (o.type === 'rock') {
      ctx.fillStyle = '#4b4a62';
      ctx.beginPath(); ctx.moveTo(x, GROUND); ctx.lineTo(x + 2, GROUND - 12); ctx.lineTo(x + 9, GROUND - 22); ctx.lineTo(x + 20, GROUND - 25); ctx.lineTo(x + 28, GROUND - 14); ctx.lineTo(x + 31, GROUND); ctx.fill();
      ctx.fillStyle = '#6c6b8c';
      ctx.beginPath(); ctx.moveTo(x + 20, GROUND - 25); ctx.lineTo(x + 28, GROUND - 14); ctx.lineTo(x + 31, GROUND); ctx.lineTo(x + 18, GROUND); ctx.lineTo(x + 16, GROUND - 14); ctx.fill();
      ctx.fillStyle = '#2f6b4f'; rr(x + 5, GROUND - 22, 13, 5, 2.5);
      ctx.strokeStyle = 'rgba(190,200,255,.55)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x + 9, GROUND - 22); ctx.lineTo(x + 20, GROUND - 25); ctx.lineTo(x + 28, GROUND - 14); ctx.stroke();
    } else if (o.type === 'cactus' || o.type === 'cactus2') {
      const one = (cx, h) => {
        const body = '#2b7a58', lit = '#7fe3b0';
        ctx.fillStyle = body; rr(cx + 8, GROUND - h, 13, h, 6);
        rr(cx, GROUND - h * 0.62, 12, 7, 3); rr(cx, GROUND - h * 0.62 - 14, 7, 20, 3.5);
        rr(cx + 19, GROUND - h * 0.42, 12, 7, 3); rr(cx + 24, GROUND - h * 0.42 - 14, 7, 20, 3.5);
        ctx.fillStyle = lit; rr(cx + 17, GROUND - h + 2, 3, h - 4, 1.5); rr(cx + 28, GROUND - h * 0.42 - 12, 2, 16, 1);
        ctx.fillStyle = 'rgba(255,255,255,.7)';
        for (let s = 0; s < h; s += 9) { px(cx + 10, GROUND - h + 6 + s, 1, 1, '#d8ffe8'); px(cx + 15, GROUND - h + 10 + s, 1, 1, '#d8ffe8'); }
        if (h > 52) { ctx.fillStyle = '#ff6fb5'; ctx.beginPath(); ctx.arc(cx + 14.5, GROUND - h - 2, 4, 0, TAU); ctx.fill(); ctx.fillStyle = '#ffe27a'; ctx.fillRect(cx + 13.5, GROUND - h - 3, 2, 2); }
      };
      if (o.type === 'cactus') one(x - 4, o.h); else { one(x - 4, o.h); one(x + 26, o.h - 10); }
    } else {
      const y = o.y - o.h, f = Math.sin(frame / 3);
      ctx.save(); ctx.translate(x + 21, y + 14);
      // wing behind
      ctx.fillStyle = '#2a2650'; ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(6, 0); ctx.lineTo(-2 - f * 4, -22 * f - 6 * Math.abs(f)); ctx.closePath(); ctx.fill();
      // body
      ctx.fillStyle = '#1b1838'; ctx.beginPath(); ctx.ellipse(0, 3, 17, 8, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(15, 0, 7, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-14, 2); ctx.lineTo(-26, -3); ctx.lineTo(-24, 8); ctx.fill();
      ctx.fillStyle = '#ffb040'; ctx.beginPath(); ctx.moveTo(21, -1); ctx.lineTo(29, 2); ctx.lineTo(21, 4); ctx.fill();
      ctx.strokeStyle = 'rgba(190,200,255,.45)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(0, 3, 17, 8, 0, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
      // front wing
      ctx.fillStyle = '#3a3470'; ctx.beginPath(); ctx.moveTo(-8, 1); ctx.lineTo(8, 1); ctx.lineTo(0 + f * 3, 22 * f * -1 + (f > 0 ? -8 : 10)); ctx.closePath(); ctx.fill();
      // glowing eye
      const eg = ctx.createRadialGradient(16, -1, 0, 16, -1, 8); eg.addColorStop(0, 'rgba(255,60,60,.9)'); eg.addColorStop(1, 'rgba(255,60,60,0)');
      ctx.fillStyle = eg; ctx.fillRect(8, -9, 16, 16); ctx.fillStyle = '#ffdede'; ctx.fillRect(15, -2, 2, 2);
      ctx.restore();
    }
  }

  // ----- story drawing: castle interior, goal castle, cage, princess, chasers -----
  function castleShape(sx, base, wallW, wallH, kk, seed, col) {
    ctx.fillStyle = col; ctx.fillRect(sx, base - wallH, wallW, wallH + 40);
    for (let i = 0; i < wallW; i += 12) ctx.fillRect(sx + i, base - wallH - 7, 7, 8);
    tower(sx - 18, base, 34, wallH + 36, col, 0);
    tower(sx + wallW - 16, base, 34, wallH + 28, col, 0);
    tower(sx + wallW / 2 - 24, base - wallH + 4, 48, 58 + kk * 20, col, 1);
    windowsGlow(sx + 8, base - wallH, wallW - 16, wallH, seed * 11);
    windowsGlow(sx + wallW / 2 - 22, base - wallH - 54 - kk * 20, 44, 58 + kk * 20, seed * 5 + 2);
    ctx.fillStyle = '#0c0a1c'; ctx.beginPath(); ctx.moveTo(sx + wallW / 2 - 9, base + 8); ctx.lineTo(sx + wallW / 2 - 9, base - 16); ctx.arc(sx + wallW / 2, base - 16, 9, Math.PI, 0); ctx.lineTo(sx + wallW / 2 + 9, base + 8); ctx.fill();
  }
  function drawGoalCastle() {              // the castle you are racing towards: grows as you get closer
    if (stage !== 'approach') return;
    const p = Math.min(1, sd / LEN.approach), s = 0.85 + p * 0.95, cx = (W + 170) - p * (W * 0.5 + 170);
    ctx.save(); ctx.translate(cx, GROUND - 18); ctx.scale(s, s);
    castleShape(-110, 0, 220, 70, 0.8, 99, rgb(sc(themeCur[1], 0.5)));
    ctx.restore();
  }

  function drawInterior(a) {               // castle courtyard: stone walls, banners, torches, flagstones
    ctx.save(); ctx.globalAlpha = a;
    const off = world * 0.30, per = 300;
    const wg = ctx.createLinearGradient(0, 64, 0, GROUND);
    wg.addColorStop(0, '#26244a'); wg.addColorStop(1, '#3a3563');
    ctx.fillStyle = wg; ctx.fillRect(0, 64, W, GROUND - 64);
    ctx.strokeStyle = 'rgba(0,0,0,.28)'; ctx.lineWidth = 1;
    for (let y = 64, r = 0; y < GROUND; y += 18, r++) {
      ctx.beginPath(); ctx.moveTo(0, y + .5); ctx.lineTo(W, y + .5); ctx.stroke();
      const o = off % 40;
      for (let x = -o - (r % 2) * 20; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 18); ctx.stroke(); }
    }
    ctx.fillStyle = '#26244a'; for (let x = -(off % 30); x < W; x += 30) ctx.fillRect(x, 52, 20, 13);
    for (let k = Math.floor(off / per) - 1; k <= Math.floor((off + W) / per) + 1; k++) {
      const wx = k * per - off;
      // arched window with moonlight
      const wx0 = wx + 40;
      ctx.fillStyle = '#0c0a1c'; ctx.beginPath(); ctx.moveTo(wx0, 160); ctx.lineTo(wx0, 118); ctx.arc(wx0 + 17, 118, 17, Math.PI, 0); ctx.lineTo(wx0 + 34, 160); ctx.fill();
      ctx.fillStyle = '#3a4f9a'; ctx.beginPath(); ctx.moveTo(wx0 + 3, 160); ctx.lineTo(wx0 + 3, 118); ctx.arc(wx0 + 17, 118, 14, Math.PI, 0); ctx.lineTo(wx0 + 31, 160); ctx.fill();
      ctx.fillStyle = '#0c0a1c'; ctx.fillRect(wx0 + 16, 104, 2, 56); ctx.fillRect(wx0 + 3, 130, 28, 2);
      // hanging banner
      const bx = wx + 150, sw = Math.sin(frame / 30 + k) * 2;
      ctx.fillStyle = '#a82f45'; ctx.beginPath(); ctx.moveTo(bx, 66); ctx.lineTo(bx + 34, 66); ctx.lineTo(bx + 34 + sw, 150); ctx.lineTo(bx + 17 + sw, 138); ctx.lineTo(bx + sw, 150); ctx.fill();
      ctx.strokeStyle = '#f0b84a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx + 3, 70); ctx.lineTo(bx + 31, 70); ctx.stroke();
      ctx.fillStyle = '#f0b84a'; ctx.beginPath(); ctx.moveTo(bx + 17, 84); ctx.lineTo(bx + 25, 98); ctx.lineTo(bx + 17, 112); ctx.lineTo(bx + 9, 98); ctx.fill();
      // wall torch
      const tx = wx + 240, fl = Math.sin(frame / 3 + k * 2);
      const tg = ctx.createRadialGradient(tx, 124, 0, tx, 124, 70); tg.addColorStop(0, 'rgba(255,170,60,.45)'); tg.addColorStop(1, 'rgba(255,170,60,0)');
      ctx.fillStyle = tg; ctx.fillRect(tx - 70, 54, 140, 140);
      ctx.fillStyle = '#5a3a22'; ctx.fillRect(tx - 2, 126, 4, 14); ctx.fillStyle = '#3d3a58'; ctx.fillRect(tx - 6, 138, 12, 3);
      ctx.fillStyle = '#ff9a2e'; ctx.beginPath(); ctx.moveTo(tx - 5, 126); ctx.quadraticCurveTo(tx - 6 + fl, 114, tx + fl, 104 - fl * 2); ctx.quadraticCurveTo(tx + 6, 114, tx + 5, 126); ctx.fill();
      ctx.fillStyle = '#ffe08a'; ctx.beginPath(); ctx.ellipse(tx, 121, 2.5, 6, 0, 0, TAU); ctx.fill();
    }
    // flagstone floor
    ctx.fillStyle = '#4a4670'; ctx.fillRect(0, GROUND, W, 13);
    ctx.fillStyle = 'rgba(200,205,255,.45)'; ctx.fillRect(0, GROUND, W, 2);
    ctx.fillStyle = '#2c2848'; ctx.fillRect(0, GROUND + 13, W, 6);
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1;
    for (let x = -(world % 56); x < W; x += 56) { ctx.beginPath(); ctx.moveTo(x, GROUND); ctx.lineTo(x - 6, GROUND + 13); ctx.stroke(); }
    ctx.fillStyle = 'rgba(40,36,70,.45)'; ctx.fillRect(0, GROUND + 19, W, H - GROUND - 19);
    ctx.restore();
  }

  function drawLadyRun(cx, by, ph, air, pal) {
    const sw = air ? 4 : Math.sin(ph) * 3, hipy = by - 25, a = air ? 0.7 : Math.sin(ph);
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(cx, GROUND + 3, 14, 3, 0, 0, TAU); ctx.fill();
    limb(cx, hipy, 24, 7, -a, '#d9c4e8', true); limb(cx, hipy, 24, 7, a, '#efe2fa', true);
    ctx.fillStyle = pal.g; ctx.beginPath(); ctx.moveTo(cx - 8, hipy - 6); ctx.lineTo(cx + 8, hipy - 6); ctx.lineTo(cx + 17 + sw, by - 6); ctx.lineTo(cx - 17 + sw, by - 6); ctx.fill();
    ctx.fillStyle = pal.h; ctx.beginPath(); ctx.moveTo(cx - 8, hipy - 6); ctx.lineTo(cx - 2, hipy - 6); ctx.lineTo(cx - 4 + sw, by - 6); ctx.lineTo(cx - 17 + sw, by - 6); ctx.fill();
    ctx.fillStyle = pal.c; ctx.fillRect(cx - 17 + sw, by - 8, 34, 3);
    ctx.translate(cx, hipy - 4); ctx.rotate(0.15);
    ctx.fillStyle = pal.g; rr(-8, -22, 16, 22, 5);
    ctx.fillStyle = pal.c; ctx.fillRect(-8, -3, 16, 2);
    limb(1, -19, 15, 5, air ? -2.4 : Math.sin(ph) * 0.9 + 0.3, '#f4cba6');
    ctx.fillStyle = '#f4cba6'; ctx.beginPath(); ctx.arc(2, -30, 8.5, 0, TAU); ctx.fill();
    ctx.fillStyle = pal.hair; ctx.beginPath(); ctx.arc(0, -31, 9.2, Math.PI * 0.6, Math.PI * 2.1); ctx.fill();
    for (let i = 0; i < 5; i++) rr(-8 - i * 4.5, -32 + i * 1.5 + Math.sin(frame * .45 - i * .8) * 2.2, 10, 5, 2.5);
    ctx.fillStyle = pal.c; ctx.fillRect(-4, -40, 12, 3); ctx.beginPath(); ctx.moveTo(0, -40); ctx.lineTo(2, -45); ctx.lineTo(4, -40); ctx.fill();
    ctx.fillStyle = '#10142a'; ctx.fillRect(5, -32, 2, 2);
    ctx.restore();
  }
  function drawPrincess() {
    if (!pr || pr.mode === 'cage') return;
    if (pr.mode === 'follow') {
      const yy = hist.length > 12 ? hist[hist.length - 13] : GROUND;
      drawLadyRun(P.x - 19, yy, world / 22 + 1, yy < GROUND - 2, pr.pal);
    } else drawLadyRun(pr.x, GROUND, pr.ph, false, pr.pal);
  }
  function drawChasers() {
    if (chase.x < -90) return;
    for (let i = 0; i < 3; i++) drawGuard(chase.x - i * 30 + Math.sin(i * 2) * 4, 1, i * 3, true);
  }
  function drawCage(o) {
    const x = o.x, w = 100, top = GROUND - 124;
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(x + w / 2, GROUND + 3, 58, 5, 0, 0, TAU); ctx.fill();
    const lg = ctx.createRadialGradient(x + w / 2, GROUND - 60, 10, x + w / 2, GROUND - 60, 120);
    lg.addColorStop(0, 'rgba(255,200,140,.25)'); lg.addColorStop(1, 'rgba(255,200,140,0)');
    ctx.fillStyle = lg; ctx.fillRect(x - 70, GROUND - 190, w + 140, 200);
    if (pr && pr.mode === 'cage') drawLadyStand(x + w / 2, pr.pal, o.sub === 'wait' || o.sub === 'open' ? 0.5 : 0.15);
    ctx.fillStyle = '#3d3a58'; ctx.fillRect(x - 4, GROUND - 8, w + 8, 8);
    ctx.fillStyle = '#4b4a6e'; ctx.beginPath(); ctx.moveTo(x - 10, top + 10); ctx.lineTo(x + w / 2, top - 22); ctx.lineTo(x + w + 10, top + 10); ctx.closePath(); ctx.fill();
    ctx.fillRect(x - 6, top + 6, w + 12, 9);
    ctx.fillStyle = '#9aa0c8';
    for (let i = 0; i <= 8; i++) { if (i >= 3 && i <= 5) continue; ctx.fillRect(x + i * (w / 8) - 1.5, top + 14, 3, GROUND - top - 22); }
    ctx.fillRect(x - 4, top + 14, 5, GROUND - top - 22); ctx.fillRect(x + w - 1, top + 14, 5, GROUND - top - 22);
    // door (swings open)
    const open = o.sub === 'open' ? Math.min(1, o.t / 30) : (o.sub === 'out' || o.sub === 'alarm' || o.sub === 'done' ? 1 : 0);
    ctx.save(); ctx.translate(x + w * 0.3, 0); ctx.scale(Math.max(0.12, Math.cos(open * 1.4)), 1);
    ctx.fillStyle = '#9aa0c8';
    for (let i = 0; i <= 4; i++) ctx.fillRect(i * (w * 0.4 / 4) - 1.5, top + 14, 3, GROUND - top - 22);
    ctx.fillStyle = '#6c7094'; ctx.fillRect(0, top + 14, w * 0.4, 4); ctx.fillRect(0, GROUND - 14, w * 0.4, 4);
    if (open < 0.05) { ctx.fillStyle = '#f0b84a'; rr(w * 0.2 - 6, GROUND - 66, 12, 12, 2); ctx.fillStyle = '#10142a'; ctx.fillRect(w * 0.2 - 1, GROUND - 62, 2, 5); }
    ctx.restore();
    if (o.sub === 'wait') {
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(frame / 8);
      text('Press SPACE / tap to open', x + w / 2, top - 38, 16, '#fff6c8'); ctx.globalAlpha = 1;
    }
  }

  function chip(x, y, w, h) { ctx.fillStyle = 'rgba(10,8,30,0.55)'; rr(x, y, w, h, 8); ctx.strokeStyle = 'rgba(240,184,74,.5)'; ctx.lineWidth = 1.5; ctx.strokeRect(x + .5, y + .5, w - 1, h - 1); }
  function text(s, x, y, size, color, align = 'center') {
    ctx.font = `bold ${size}px "Courier New", monospace`; ctx.textAlign = align;
    ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillText(s, x + 2, y + 2);
    ctx.fillStyle = color; ctx.fillText(s, x, y);
  }

  function draw() {
    ctx.save();
    if (shake > 0) { ctx.translate(rnd(-4, 4), rnd(-4, 4)); shake--; }
    drawSky(); drawEarth(); if (castleBlend > 0.01) drawInterior(castleBlend);
    for (const g of gates) drawGate(g);
    for (const o of obstacles) drawObstacle(o);
    if (cage) drawCage(cage);
    drawChasers(); drawPrincess();
    drawPlayer();
    // particles
    for (const p of parts) {
      ctx.globalAlpha = Math.max(0, p.life / p.max) * (p.g ? 1 : 0.55);
      ctx.fillStyle = rgb(p.c); ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (p.g ? 1 : 0.6 + 0.6 * (1 - p.life / p.max)), 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // speed streaks at high speed
    if (state === 'run' && speed > 14) {
      ctx.globalAlpha = Math.min(0.35, (speed - 14) / 25);
      for (let i = 0; i < 7; i++) { const sy = 40 + hash(i + Math.floor(frame / 6)) * 240, sx = hash(i * 3 + Math.floor(frame / 4)) * W; px(sx, sy, 60 + speed * 3, 1, '#cfd6ff'); }
      ctx.globalAlpha = 1;
    }
    // vignette
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, W * 0.62);
    vg.addColorStop(0, 'rgba(0,0,10,0)'); vg.addColorStop(1, 'rgba(0,0,10,0.55)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);

    // HUD
    const sc = String(Math.floor(dist)).padStart(5, '0'), hs = String(hi).padStart(5, '0');
    chip(W - 232, 12, 220, 38); chip(12, 12, 176, 38);
    text(`HI ${hs}  ${sc}`, W - 22, 38, 20, flash > 0 && flash % 6 < 3 ? '#f0b84a' : '#f1e9d6', 'right');
    text(`Q${level} · ${(speed / 7).toFixed(1)}x`, 100, 38, 20, '#9fe8c4');
    // objective + stage progress
    const OBJ = { approach: 'Reach the castle', courtyard: 'Sneak past the guards', rescue: 'Free the princess!', escape: inside ? 'RUN! Get out of the castle!' : 'RUN! Escape with the princess!' };
    const prog = stage === 'approach' ? sd / LEN.approach : stage === 'courtyard' ? sd / LEN.courtyard : stage === 'escape' ? sd / LEN.escape : 1;
    chip(W / 2 - 150, 12, 300, 38);
    text(OBJ[stage], W / 2, 38, 17, stage === 'escape' ? '#ff8a7a' : '#f0b84a');
    px(W / 2 - 146, 54, 292, 4, 'rgba(255,255,255,.15)'); px(W / 2 - 146, 54, Math.round(292 * Math.min(1, prog)), 4, '#f0b84a');
    if (banner > 0 && state === 'run') {
      ctx.globalAlpha = Math.max(0, Math.min(1, banner / 30, (190 - banner) / 20));
      text(bannerT[0], W / 2, 112, 44, '#f0b84a');
      text(bannerT[1], W / 2, 146, 22, '#f1e9d6');
      ctx.globalAlpha = 1;
    }

    if (state === 'ready') {
      text('EARTH RUNNER', W / 2, 130, 48, '#f0b84a');
      text('Press SPACE or tap to run', W / 2, 168, 20, '#f1e9d6');
      text('Rescue the princess from the castle!', W / 2, 200, 18, '#ffb8d8');
    }
    if (state === 'over') {
      text(inside ? 'CAUGHT BY THE GUARDS!' : 'GAME OVER', W / 2, 125, 44, '#ff6a58');
      text(`Quest ${level}  ·  Score ${Math.floor(dist)}  ·  Best ${hi}`, W / 2, 162, 22, '#f1e9d6');
      if (overTimer > 25) text('SPACE / tap / R to run again', W / 2, 194, 18, '#cfd6ff');
    }
  }

  // ---------- fixed-timestep loop (60 updates/sec on any display) ----------
  let last = performance.now(), acc = 0;
  function loop(now) {
    acc += Math.min(100, now - last); last = now;
    while (acc >= 1000 / 60) { update(); acc -= 1000 / 60; }
    draw();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
