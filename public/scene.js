// The field behind Coin Mine: every piece of gear you own shows up and works here
const Scene = (() => {
  const canvas = document.getElementById('mineCanvas');
  const ctx = canvas.getContext('2d');
  const TILE = 64;
  const H = 480;             // logical height
  const FLOOR = H - 96;      // y of the ground
  // size is the standing height; stride is the distance covered by one walk cycle
  const CREW = {
    frog: { size: 48, speed: 26, cap: 5, hop: true },
    cat: { size: 74, speed: 30, stride: 62, cap: 4 },
    penguin: { size: 74, speed: 19, stride: 40, cap: 4 },
    dog: { size: 78, speed: 46, stride: 66, cap: 4 },
    bear: { size: 112, speed: 14, stride: 60, cap: 3 },
  };
  const BACK = ['bear', 'cat', 'dog', 'penguin', 'frog']; // draw order, large ones behind
  ['frog_idle', 'frog_jump', 'background_fade_trees', 'background_fade_hills', 'terrain_grass_block_top', 'terrain_grass_block_center', 'bush', 'fence', 'grass',
    'bomb', 'coin_gold', 'coin_silver', 'gem_yellow', 'star'].forEach(Art.get);

  let W = 640, k = 1, visible = false, raf = 0, last = 0, t = 0, swing = 0, nextCoin = 0;
  let agents = [], bombs = 0, crewKey = '', fx = [];

  const rand = (a, b) => a + Math.random() * (b - a);

  function setCrew(counts) {
    const key = JSON.stringify(counts);
    if (key === crewKey) return;
    crewKey = key;
    bombs = Math.min(6, counts.bomb || 0);
    agents = [];
    for (const type of BACK) {
      const c = CREW[type];
      const n = Math.min(c.cap, counts[type] || 0);
      for (let i = 0; i < n; i++) {
        // spread crew members evenly, with a different offset per type
        agents.push({ type, c, i, offset: (i + 0.5) / n + c.speed * 0.013, pace: 0.8 + ((i * 37) % 10) / 25 });
      }
    }
    if (!raf) draw();
  }

  function place(a) {
    const { c } = a;
    const span = W - 80;
    const d = (a.offset * span * 2 + t * c.speed * a.pace) % (span * 2);
    const back = d > span;
    const x = 40 + (back ? span * 2 - d : d);
    const hop = c.hop ? Math.max(0, Math.sin(t * 5 + a.i * 1.7)) : 0;
    return { x, y: FLOOR + 2 - hop * 26, hop, dist: d, face: back ? -1 : 1 };
  }

  function burst(name, n, size, x = W / 2, y = FLOOR - 90) {
    if (CALM) return;
    for (let i = 0; i < n && fx.length < 90; i++) {
      fx.push({ name, x: x + rand(-30, 30), y, vx: rand(-190, 190), vy: rand(-460, -220), size: size * rand(0.8, 1.1), life: rand(0.7, 1), rot: rand(0, 6) });
    }
  }

  function step(dt) {
    t += dt;
    swing = Math.max(0, swing - dt);
    nextCoin -= dt;
    // working crew members toss a coin now and then
    if (nextCoin <= 0 && agents.length) {
      nextCoin = Math.max(0.25, 1.6 / agents.length);
      const p = place(agents[Math.floor(Math.random() * agents.length)]);
      fx.push({ name: 'coin_silver', x: p.x, y: p.y - 30, vx: 0, vy: -170, size: 34, life: 0.6, rot: 0 });
    }
    for (const f of fx) {
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.vy += (f.vx ? 1100 : 180) * dt;
      f.life -= dt;
    }
    fx = fx.filter((f) => f.life > 0);
  }

  function draw() {
    ctx.setTransform(k, 0, 0, k, 0, 0);
    // same sky as Chart Surfer: the pale hills are tinted by multiplying
    ctx.fillStyle = 'rgb(108 196 255)';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'multiply';
    for (let i = 0; i * H < W; i++) Art.draw(ctx, i % 2 ? 'background_fade_hills' : 'background_fade_trees', i * H + H / 2, FLOOR + 60, H + 1);
    ctx.globalCompositeOperation = 'source-over';

    const cols = Math.ceil(W / TILE) + 1;
    const x0 = (W / 2) % TILE - TILE / 2; // keep tiles centered
    for (const at of W > 520 ? [0.09, 0.91] : []) {
      for (const dx of [-TILE, 0, TILE]) Art.draw(ctx, 'fence', W * at + dx, FLOOR + 1, TILE + 0.6);
    }
    for (const at of [0.2, 0.83]) Art.draw(ctx, 'bush', W * at, FLOOR + 1, 74);
    for (let x = -1; x <= cols; x++) {
      Art.draw(ctx, 'terrain_grass_block_top', x0 + x * TILE, FLOOR + TILE, TILE + 0.6);
      Art.draw(ctx, 'terrain_grass_block_center', x0 + x * TILE, FLOOR + TILE * 2, TILE + 0.6);
    }
    for (const a of agents) {
      const p = place(a);
      if (a.c.hop) Art.draw(ctx, p.hop > 0 ? 'frog_jump' : 'frog_idle', p.x, p.y, a.c.size, { flip: p.face > 0 }); // frog art faces left
      else Cast.draw(ctx, a.type, 'walk', (p.dist / a.c.stride) * Cast.frames(a.type, 'walk'), p.x, p.y, a.c.size, { face: p.face });
    }
    for (let i = 0; i < bombs; i++) {
      Art.draw(ctx, 'bomb', W / 2 + 100 + (i % 3) * 30 + (i > 2 ? 15 : 0), FLOOR + 3 - (i > 2 ? 24 : 0), 40);
    }
    // the block itself is a real button on top of the canvas
    Cast.draw(ctx, Skin.current, swing > 0 ? 'up' : 'idle', t * 6, W / 2 - 116, FLOOR + 2 - (swing > 0 ? 12 : 0), 138);
    for (const f of fx) Art.draw(ctx, f.name, f.x, f.y, f.size, { rot: f.vx ? f.rot + f.life * 5 : 0, alpha: Math.min(1, f.life * 3) });
  }

  function frame(now) {
    raf = 0;
    if (!visible) return;
    step(Math.min(0.05, Math.max(0, now - last) / 1000));
    last = now;
    draw();
    loop();
  }
  function loop() { if (!raf && visible && !CALM) raf = requestAnimationFrame(frame); }

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    k = canvas.height / H;
    W = canvas.width / k;
    draw();
  }
  new ResizeObserver(resize).observe(canvas);
  // static scenes still need a repaint once sprites arrive
  addEventListener('load', () => draw());

  return {
    setCrew,
    show() { visible = true; last = performance.now(); resize(); loop(); },
    hide() { visible = false; },
    hit() { swing = 0.12; burst('coin_silver', 2, 38); if (CALM) draw(); },
    reward() { burst('coin_gold', 14, 44); burst('star', 5, 36); },
    draw,
  };
})();
