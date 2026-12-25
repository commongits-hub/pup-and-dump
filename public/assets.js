// Shared sprites, sounds and characters. All art is CC0; authors and sources are in CREDITS.md
const Art = (() => {
  const BASE = 'assets/kenney/';
  const cache = new Map();

  function get(name) {
    if (!cache.has(name)) {
      const img = new Image();
      img.src = BASE + name + '.png';
      cache.set(name, img);
    }
    return cache.get(name);
  }

  // Draw a square sprite centered on x with its bottom edge at y
  function draw(ctx, name, x, y, size, { flip = false, rot = 0, sx = 1, sy = 1, alpha = 1 } = {}) {
    const img = get(name);
    if (!img.complete || !img.naturalWidth) return;
    if (!flip && !rot && sx === 1 && sy === 1 && alpha === 1) {
      ctx.drawImage(img, x - size / 2, y - size, size, size);
      return;
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    // rotate around the center, squash from the feet
    ctx.translate(x, rot ? y - size / 2 : y);
    ctx.rotate(rot);
    ctx.scale(flip ? -sx : sx, sy);
    ctx.drawImage(img, -size / 2, rot ? -size / 2 : -size, size, size);
    ctx.restore();
  }

  return { get, draw, url: (name) => BASE + name + '.png' };
})();

const Sfx = (() => {
  const KEY = 'arcade:muted';
  const NAMES = ['jump', 'jump-high', 'coin', 'hurt', 'gem', 'magic', 'select', 'bump'];
  const buffers = {};
  let audio = null;
  let muted = Local.getItem(KEY) === '1';

  // Browsers only allow audio after a user gesture
  function unlock() {
    if (audio) {
      if (audio.state === 'suspended') audio.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audio = new Ctx();
    for (const n of NAMES) {
      fetch(`assets/kenney/sounds/sfx_${n}.wav`)
        .then((r) => r.arrayBuffer())
        .then((b) => audio.decodeAudioData(b))
        .then((b) => { buffers[n] = b; })
        .catch(() => { /* format not supported: play silently */ });
    }
  }
  addEventListener('pointerdown', unlock);
  addEventListener('keydown', unlock);

  function play(name, { rate = 1, volume = 0.35 } = {}) {
    if (muted || !audio || !buffers[name]) return;
    const src = audio.createBufferSource();
    const gain = audio.createGain();
    src.buffer = buffers[name];
    src.playbackRate.value = rate;
    gain.gain.value = volume;
    src.connect(gain).connect(audio.destination);
    src.start();
  }

  return {
    play,
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      Local.setItem(KEY, muted ? '1' : '0');
      return muted;
    },
  };
})();

// Animated characters. Each sheet has 8 columns; every frame shares one anchor (cell center, foot line)
const Cast = (() => {
  const CELL_H = 240;
  const COLS = 8;
  const FOOT = 0.9747;       // foot line, as a fraction of the cell height
  const catdog = { idle: [0, 5], walk: [5, 10], run: [15, 8], up: [23, 2], fall: [25, 2], hurt: [27, 3], dead: [30, 9] };
  const segel = { idle: [0, 6], walk: [6, 12], run: [18, 10], up: [28, 2], fall: [30, 2], hurt: [32, 3], dead: [35, 8] };
  // stand: standing height as a fraction of the cell; build: size next to the others; left: art faces left
  const cast = {
    dog: { name: 'Rusty', cellW: 308, stand: 0.9537, build: 1, states: catdog },
    cat: { name: 'Ziggy', cellW: 308, stand: 0.9116, build: 0.97, states: catdog },
    penguin: { name: 'Waddles', cellW: 273, stand: 0.8463, build: 0.88, states: segel, left: true },
    bear: { name: 'Grumps', cellW: 273, stand: 0.84, build: 1, states: segel, left: true },
  };
  for (const [who, c] of Object.entries(cast)) {
    c.img = new Image();
    c.img.src = `assets/cast/${who}.png`;
  }

  // n counts frames up from 0; looping states wrap, "dead" stops on its last frame
  function draw(ctx, who, state, n, x, y, height, { face = 1, sx = 1, sy = 1, rot = 0, alpha = 1 } = {}) {
    const c = cast[who];
    if (!c.img.complete || !c.img.naturalWidth) return;
    const [first, count] = c.states[state];
    const f = first + (state === 'dead' ? Math.min(count - 1, Math.floor(n)) : Math.floor(n) % count);
    const h = (height * c.build) / c.stand;
    const w = (h * c.cellW) / CELL_H;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(x, y);
    if (rot) { ctx.translate(0, -height / 2); ctx.rotate(rot); ctx.translate(0, height / 2); }
    ctx.scale((c.left ? -face : face) * sx, sy);
    ctx.drawImage(c.img, (f % COLS) * c.cellW, Math.floor(f / COLS) * CELL_H, c.cellW, CELL_H, -w / 2, -h * FOOT, w, h);
    ctx.restore();
  }

  return {
    draw,
    name: (who) => cast[who].name,
    portrait: (who) => `assets/cast/${who}_portrait.png`,
    frames: (who, state) => cast[who].states[state][1],
  };
})();

// The character you play as, in both games
const Skin = (() => {
  const KEY = 'arcade:skin';
  const list = ['dog', 'cat', 'penguin'];
  let current = Local.getItem(KEY);
  if (!list.includes(current)) current = list[0];
  return {
    list,
    get current() { return current; },
    set(who) {
      current = who;
      Local.setItem(KEY, who);
    },
  };
})();

const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
