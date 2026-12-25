// Chart Surfer: an endless runner on top of a live candle chart
const Surf = (() => {
  const $ = (id) => document.getElementById(id);
  const canvas = $('surfCanvas');
  const ctx = canvas.getContext('2d');
  const H = 420;          // logical height of the playfield
  const MIN_W = 440;      // always show at least this much chart
  const STEP = 76;        // distance between candles
  const BODY = 68;        // candle body width
  const CLIMB = 24;       // step height you can ride over without jumping
  const GRAVITY = 1900;
  const JUMP = 640;
  const POWER = 7;        // seconds of diamond hands
  const COMBO_TIME = 2.2; // seconds to grab the next coin
  const TALL = 74;        // player height
  const BEAR = 56;        // bear height
  const FAINT = 1.1;      // seconds the last fall plays before the results
  // shouted at these combo lengths
  const CHEERS = { 8: 'Much wow!', 16: 'Such gains!', 24: 'Very profit!', 32: 'To the moon!' };
  const INK = '#1d2142';
  const UP = '#23b566';
  const DOWN = '#f04a4d';
  // sky color by market mood
  const SKY = [108, 196, 255];
  const SKY_BULL = [140, 232, 196];
  const SKY_BEAR = [196, 128, 178];
  const BIOMES = ['hills', 'trees', 'mushrooms', 'desert'].map((b) => 'background_fade_' + b);
  [...BIOMES, 'slime_spike_walk_a', 'slime_spike_walk_b', 'bee_a', 'bee_b', 'coin_silver', 'coin_gold', 'gem_blue', 'star', 'brick_grey',
    'hud_heart', 'hud_heart_empty'].forEach(Art.get);

  let W = 800, viewH = H, offY = 0, k = 1, px = 170;
  let s = null;
  let mode = 'demo';      // demo | play | pause | faint | over
  let preview = false;
  let raf = 0, last = 0, held = false, visible = false, newsTimer = 0;

  const rand = (a, b) => a + Math.random() * (b - a);
  const extra = () => (Wallet.state.holder ? CONFIG.perks.extraHearts : 0);

  function reset() {
    s = {
      x: 0, y: 0, vy: 0, ground: true, jumps: 0, coyote: 0, safe: 0, shake: 0, t: 0, squash: 0,
      maxHearts: 3 + extra(), hearts: 3 + extra(),
      coins: 0, bonus: 0, score: 0, combo: 0, comboT: 0, topCombo: 0, power: 0, mood: 0, faint: 0,
      candles: [], fx: [], price: 150, gap: 0, sinceGap: 0, news: null, newsLeft: 0, nextNews: 18, nextGem: 40, passed: -1,
    };
    fill();
    s.y = s.candles[2].top;
  }

  // Candle i spans world x [i*STEP, i*STEP+BODY]
  function addCandle() {
    const i = s.candles.length;
    const prev = s.candles[i - 1];
    const level = Math.min(1, i / 260);
    if (i === s.nextNews) {
      s.news = Math.random() < 0.55 ? 'bull' : 'bear';
      s.newsLeft = s.news === 'bull' ? 14 : 12;
      s.nextNews = i + s.newsLeft + Math.round(rand(18, 28));
    }
    const news = s.newsLeft > 0 ? s.news : null;
    const first = s.newsLeft > 0 && (!prev || prev.news !== news);
    if (s.newsLeft > 0) s.newsLeft--;

    if (s.gap > 0) {
      s.gap--;
      s.candles.push({ gap: true, news, first, coins: [] });
      return;
    }
    const afterGap = prev && prev.gap;
    const afterBee = prev && prev.bee;
    const gapChance = news === 'bear' ? 0.2 : 0.07 + level * 0.09;
    if (i > 9 && !afterGap && !afterBee && s.sinceGap > 2 && Math.random() < gapChance) {
      s.gap = level > 0.45 && Math.random() < 0.4 ? 1 : 0;
      s.sinceGap = 0;
      s.candles.push({ gap: true, news, first, coins: [] });
      return;
    }
    s.sinceGap++;

    const open = s.price;
    const swing = 34 + level * 34;
    let move = i < 6 ? rand(-10, 12) : rand(-swing, swing);
    if (news === 'bull') move = rand(-8, 40);
    if (news === 'bear') move = rand(-52, 26);
    if (afterGap || afterBee) move = Math.min(move, 14); // never force a jump here
    let close = open + move;
    if (close > 262) close = open - rand(10, 50);
    if (close < 86) close = open + rand(10, afterGap || afterBee ? 14 : 40);
    s.price = close;
    const top = H - Math.max(open, close);
    const c = {
      top, up: close >= open, height: Math.max(26, Math.abs(close - open) + 22),
      wickUp: rand(4, 24), wickDown: rand(10, 50), news, first, coins: [], foe: null, bee: false, gem: false,
    };
    const flat = prev && !prev.gap && Math.abs(prev.top - top) < 20;
    const free = i > 12 && flat && !prev.foe && !prev.bee;
    if (i >= s.nextGem && free) {
      c.gem = true;
      s.nextGem = i + Math.round(rand(95, 135));
    } else if (free && Math.random() < (news === 'bear' ? 0.5 : 0.16 + level * 0.14)) {
      c.foe = news === 'bear' ? 'bear' : 'slime'; // bears only show up in a bear market
    } else if (free && i > 40 && Math.random() < (news === 'bear' ? 0.3 : 0.05 + level * 0.12)) {
      c.bee = true;
    }
    if (i > 4 && !c.gem && Math.random() < (news === 'bull' ? 0.95 : 0.45)) {
      const lift = c.foe ? 92 : c.bee ? 28 : Math.random() < 0.35 ? 74 : 28;
      c.coins = [BODY * 0.28, BODY * 0.78].map((dx) => ({ dx, y: top - lift, gold: news === 'bull' }));
    }
    s.candles.push(c);
  }

  function fill() {
    const need = Math.ceil((s.x + W) / STEP) + 5;
    while (s.candles.length < need) addCandle();
  }

  const at = (wx) => {
    const c = s.candles[Math.floor(wx / STEP)];
    // the thin slit between candles counts as solid
    return c && !c.gap ? c : null;
  };

  // highest candle under either foot
  const floor = (wx) => Math.min(...[at(wx - 11), at(wx + 11)].map((c) => (c ? c.top : Infinity)));

  const worldX = () => s.x + 2.5 * STEP;
  const mult = () => Math.min(5, 1 + Math.floor(s.combo / 8));
  const sound = (name, opt) => { if (mode === 'play') Sfx.play(name, opt); };

  function fx(name, x, y, n, size, spread = 170) {
    if (CALM) return;
    for (let i = 0; i < n; i++) {
      s.fx.push({ name, x, y, size: size * rand(0.7, 1.1), vx: rand(-spread, spread), vy: rand(-320, -80), life: rand(0.4, 0.75), rot: rand(0, 6) });
    }
  }

  const label = (text, x, y) => s.fx.push({ text, x: x + rand(-14, 14), y: y - rand(0, 16), vx: 0, vy: -70, life: 0.7 });
  // rides along above the player
  const cheer = (text) => s.fx.push({ text, big: true, x: 0, y: 0, vx: 0, vy: 0, life: 1.3 });

  function hurt() {
    if (s.safe > 0 || s.power > 0) return;
    s.combo = 0;
    s.safe = 1.6;
    s.shake = CALM ? 0 : 0.25;
    fx('brick_grey', worldX(), s.y - 16, 7, 30);
    sound('hurt');
    if (mode !== 'play') return; // the demo never dies
    s.hearts--;
    if (s.hearts <= 0) end();
  }

  function jump() {
    if (s.ground || s.coyote > 0) s.jumps = 1;
    else if (s.jumps < 2) s.jumps = 2;
    else return;
    s.vy = -JUMP * (s.jumps === 2 ? 0.88 : 1);
    s.ground = false;
    s.coyote = 0;
    s.squash = -0.14;
    held = true;
    sound(s.jumps === 2 ? 'jump-high' : 'jump', { volume: 0.22 });
  }

  // Plays the demo behind the start card and on the home page
  function autopilot() {
    const wx = worldX();
    const i = Math.floor(wx / STEP);
    const next = s.candles[i + 1];
    const speed = Math.min(430, 225 + s.t * 2.6);
    const dist = (i + 1) * STEP - wx;
    if (s.ground) {
      const wall = !next.gap && next.top < s.y - 20;
      if ((next.gap && dist < 20 + speed * 0.03) || (wall && dist < speed * 0.22) || (next.foe && dist + 20 < speed * 0.2)) jump();
    } else if (s.vy > 50 && s.jumps < 2) {
      const below = s.candles[Math.floor((wx + speed * 0.12) / STEP)];
      if (below.gap || below.foe || below.top < s.y - 5) jump();
    }
  }

  function step(dt) {
    s.t += dt;
    const speed = Math.min(430, 225 + s.t * 2.6);
    s.x += speed * dt;
    for (const key of ['safe', 'shake', 'coyote', 'power', 'comboT']) s[key] = Math.max(0, s[key] - dt);
    if (!s.comboT) s.combo = 0;
    s.squash *= Math.exp(-12 * dt);
    fill();

    // releasing the button cuts the rise short for a lower jump
    s.vy += GRAVITY * (s.vy < 0 && !held ? 1.9 : 1) * dt;
    s.y += s.vy * dt;

    const wx = worldX();
    const top = floor(wx);
    const wasGround = s.ground;
    s.ground = false;
    if (s.y >= top) {
      if (s.y - top <= CLIMB) {
        if (s.vy >= 0) land(top);
      } else {
        hurt();       // hitting a wall costs a heart and lifts you on top
        land(top);
      }
    } else if (wasGround && top - s.y < 10 && s.vy >= 0) {
      land(top);      // stick to small steps down
    }
    if (wasGround && !s.ground) s.coyote = 0.09;
    if (!s.ground && s.coyote <= 0 && s.jumps === 0) s.jumps = 1;

    if (s.y > H + 50) {
      hurt();
      let i = Math.floor(wx / STEP);
      while (!s.candles[i] || s.candles[i].gap) { i++; if (i >= s.candles.length) addCandle(); }
      s.x = i * STEP + BODY / 2 - 2.5 * STEP;
      s.y = s.candles[i].top - 90;
      s.vy = 0;
      s.jumps = 1;
      s.safe = 1.6;
      fill();
    }

    touch(dt);
    const here = Math.floor(worldX() / STEP);
    if (here > s.passed) {
      s.passed = here;
      const c = s.candles[here];
      if (c && c.first && mode === 'play') showNews(c.news);
    }
    const news = s.candles[here] && s.candles[here].news;
    s.mood += ((news === 'bull' ? 1 : news === 'bear' ? -1 : 0) - s.mood) * Math.min(1, dt * 3);

    moveFx(dt);
    s.score = Math.floor(s.x / 20) + s.bonus;
  }

  function moveFx(dt) {
    for (const f of s.fx) {
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (!f.text) f.vy += 900 * dt;
      f.life -= dt;
    }
    s.fx = s.fx.filter((f) => f.life > 0);
  }

  function touch(dt) {
    const wx = worldX();
    const here = Math.floor(wx / STEP);
    const reach = s.power > 0 ? 3 : 1;
    for (let i = Math.max(0, here - reach); i <= here + reach; i++) {
      const c = s.candles[i];
      if (!c) continue;
      const left = i * STEP;
      const mid = left + BODY / 2;
      for (const coin of c.coins) {
        if (coin.got) continue;
        const dx = wx - (left + coin.dx);
        const dy = s.y - 24 - coin.y;
        if (s.power > 0 && Math.hypot(dx, dy) < 190) {
          coin.dx += dx * Math.min(1, dt * 11);
          coin.y += dy * Math.min(1, dt * 11);
        }
        if (Math.abs(dx) < 27 && Math.abs(dy) < 36) {
          coin.got = true;
          s.coins++;
          s.combo++;
          s.comboT = COMBO_TIME;
          s.topCombo = Math.max(s.topCombo, s.combo);
          const points = (coin.gold ? 20 : 10) * mult();
          s.bonus += points;
          label('+' + points, left + coin.dx, coin.y - 14);
          if (CHEERS[s.combo]) { cheer(CHEERS[s.combo]); sound('gem', { volume: 0.25 }); }
          sound('coin', { rate: 1 + Math.min(s.combo, 24) * 0.02, volume: 0.25 });
        }
      }
      if (c.gem && Math.abs(mid - wx) < 34 && Math.abs(c.top - 34 - (s.y - 24)) < 44) {
        c.gem = false;
        s.power = POWER;
        fx('star', mid, c.top - 30, 9, 34, 240);
        sound('magic');
        if (mode === 'play') showNews('gem');
      }
      if (c.foe && Math.abs(mid - wx) < 25 && s.y > c.top - (c.foe === 'bear' ? 38 : 28)) smash(c, 'foe', mid, c.top);
      if (c.bee && Math.abs(mid - wx) < 28 && s.y - 50 < beeY(c) + 13 && s.y > beeY(c) - 13) smash(c, 'bee', mid, beeY(c));
    }
  }

  // Diamond hands knocks enemies away; otherwise they cost a heart
  function smash(c, kind, x, y) {
    if (s.power <= 0) { hurt(); return; }
    if (c[kind] === 'bear' && !CALM) s.fx.push({ bear: true, x, y, vx: 260, vy: -420, life: 0.9 });
    c[kind] = null;
    s.bonus += 25;
    label('+25', x, y - 40);
    fx('star', x, y - 20, 5, 28);
    sound('bump');
  }

  const beeY = (c) => c.top - 88 + (CALM ? 0 : Math.sin(s.t * 4 + c.top) * 5);

  function land(top) {
    if (s.vy > 260) s.squash = 0.2;
    s.y = top;
    s.vy = 0;
    s.ground = true;
    s.jumps = 0;
  }

  const NEWS = {
    bull: ['To the moon! Gold coins are worth double', 'bull'],
    bear: ['Bear market! Jump the bears and mind the gaps', 'bear'],
    gem: ['Diamond hands! Nothing can hurt you', 'gem'],
    hint: ['Space or tap to jump, twice for a double jump', 'hint'],
  };
  function showNews(kind) {
    const el = $('surfNews');
    [el.textContent] = NEWS[kind];
    el.className = 'news on ' + NEWS[kind][1];
    clearTimeout(newsTimer);
    newsTimer = setTimeout(() => el.classList.remove('on'), kind === 'hint' ? 4000 : 2400);
  }

  /* ---------- Drawing ---------- */
  function resize() {
    const r = { width: canvas.clientWidth, height: canvas.clientHeight };
    if (!r.width || !r.height) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    // On tall screens, zoom out and split the spare height above and below
    const scale = Math.min(r.height / H, r.width / MIN_W);
    k = scale * dpr;
    W = r.width / scale;
    viewH = r.height / scale;
    offY = (viewH - H) * 0.55;
    px = Math.min(210, W * 0.24);
    if (preview) {
      // title screen: run low and to the right, clear of the name
      offY = viewH - H + 50;
      px = W * 0.78;
    }
    if (s) { fill(); draw(); }
  }

  const price = (y) => '$' + (Math.round((H - y) * 20) * 10).toLocaleString('en-US');

  function drawBackground() {
    const to = s.mood > 0 ? SKY_BULL : SKY_BEAR;
    const sky = SKY.map((v, i) => Math.round(v + (to[i] - v) * Math.abs(s.mood)));
    ctx.fillStyle = `rgb(${sky.join()})`;
    ctx.fillRect(0, 0, W, viewH);
    // the hills are pale on white, so multiplying tints them with the sky
    ctx.globalCompositeOperation = 'multiply';
    const size = Math.max(H, viewH * 0.85);
    const shift = s.x * 0.2;
    for (let i = Math.floor(shift / size); i * size - shift < W; i++) {
      Art.draw(ctx, BIOMES[Math.floor(i / 2) % BIOMES.length], i * size - shift + size / 2, viewH, size + 1);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawAxis() {
    ctx.strokeStyle = 'rgb(255 255 255 / .3)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const from = -Math.floor(offY / 60) * 60;
    for (let y = from; y < viewH - offY; y += 60) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    for (let x = -((s.x * 0.5) % 120); x < W; x += 120) { ctx.moveTo(x, -offY); ctx.lineTo(x, viewH - offY); }
    ctx.stroke();
  }

  function drawPrices() {
    if (preview) return;
    ctx.font = '800 11px Nunito, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgb(255 255 255 / .85)';
    ctx.fillRect(W - 62, -offY, 62, viewH);
    ctx.fillStyle = 'rgb(29 33 66 / .75)';
    // the live price is the candle under your feet
    const c = at(worldX());
    for (let y = 120; y < H; y += 60) if (!c || Math.abs(y - c.top) > 18) ctx.fillText(price(y), W - 8, y);
    if (!c) return;
    ctx.strokeStyle = c.up ? UP : DOWN;
    ctx.fillStyle = c.up ? '#14783f' : '#c4262a';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(px + 34, c.top);
    ctx.lineTo(W - 62, c.top);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillRect(W - 62, c.top - 10, 62, 20);
    ctx.fillStyle = '#fff';
    ctx.fillText(price(c.top), W - 8, c.top + 0.5);
  }

  function drawCandle(c, x) {
    const mid = x + BODY / 2;
    // new candles form as they enter from the right
    const zone = Math.min(150, W * 0.2);
    const grow = CALM ? 1 : Math.max(0.12, Math.min(1, (W + 20 - x) / zone));
    const h = c.height * grow;
    const y = c.up ? c.top + c.height - h : c.top;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(mid, y - (c.foe || c.gem ? 0 : c.wickUp * grow));
    ctx.lineTo(mid, y + h + c.wickDown * grow);
    ctx.stroke();
    ctx.fillStyle = c.up ? UP : DOWN;
    ctx.beginPath();
    ctx.roundRect(x, y, BODY, h, Math.min(7, h / 2));
    ctx.fill();
    ctx.stroke();
    if (grow < 1) return;
    const beat = Math.floor(s.t * 5) % 2 ? 'a' : 'b';
    if (c.foe === 'slime') Art.draw(ctx, 'slime_spike_walk_' + beat, mid, c.top, 38);
    if (c.foe === 'bear') Cast.draw(ctx, 'bear', 'walk', CALM ? 0 : s.t * 14, mid, c.top + 1, BEAR, { face: -1 });
    if (c.gem) Art.draw(ctx, 'gem_blue', mid, c.top - 8 + Math.sin(s.t * 5) * 3, 62);
    if (c.bee) Art.draw(ctx, Math.floor(s.t * 14) % 2 ? 'bee_a' : 'bee_b', mid, beeY(c) + 21, 42);
    for (const coin of c.coins) if (!coin.got) Art.draw(ctx, coin.gold ? 'coin_gold' : 'coin_silver', x + coin.dx, coin.y + 20, 40);
  }

  function drawPlayer() {
    const who = Skin.current;
    if (mode === 'faint' || mode === 'over') {
      Cast.draw(ctx, who, 'dead', s.faint * 12, px, s.y + 1, TALL);
      return;
    }
    if (s.power <= 0 && s.safe > 0 && Math.floor(s.safe * 12) % 2) return;
    if (s.power > 0) {
      // three gems orbit while diamond hands lasts, and blink when it runs out
      if (s.power > 1.5 || Math.floor(s.power * 10) % 2) {
        for (let i = 0; i < 3; i++) {
          const a = s.t * 5 + i * 2.1;
          Art.draw(ctx, 'gem_blue', px + Math.cos(a) * 40, s.y - 10 + Math.sin(a) * 26, 28);
        }
      }
    }
    const state = s.safe > 1.1 && s.power <= 0 ? 'hurt' : s.ground ? 'run' : s.vy < 0 ? 'up' : 'fall';
    // legs follow the distance covered, so faster runs mean faster steps
    const n = state === 'run' ? (s.x / 150) * Cast.frames(who, 'run') : s.t * 8;
    const q = CALM ? 0 : s.squash;
    Cast.draw(ctx, who, state, n, px, s.y + 1, TALL, { sx: 1 + q, sy: 1 - q });
  }

  function draw() {
    ctx.setTransform(k, 0, 0, k, 0, 0);
    drawBackground();
    ctx.translate(0, offY);
    if (s.shake > 0) ctx.translate(rand(-5, 5), rand(-4, 4));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    drawAxis();

    const cam = worldX() - px;
    const from = Math.max(0, Math.floor(cam / STEP) - 1);
    const to = Math.min(s.candles.length - 1, Math.ceil((cam + W) / STEP));
    for (let i = from; i <= to; i++) if (!s.candles[i].gap) drawCandle(s.candles[i], i * STEP - cam);
    drawPrices();
    drawPlayer();

    for (const f of s.fx) {
      const alpha = Math.min(1, f.life * 3);
      if (f.text) {
        ctx.globalAlpha = alpha;
        ctx.font = `${f.big ? 26 : 15}px "Lilita One", sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = f.big ? 6 : 4;
        ctx.strokeStyle = '#fff';
        ctx.fillStyle = INK;
        const x = f.big ? Math.min(W - 100, Math.max(px, 110)) : f.x - cam;
        const y = f.big ? s.y - TALL - 34 : f.y;
        ctx.strokeText(f.text, x, y);
        ctx.fillText(f.text, x, y);
        ctx.globalAlpha = 1;
      } else if (f.bear) {
        Cast.draw(ctx, 'bear', 'hurt', 0, f.x - cam, f.y, BEAR, { face: -1, rot: (0.9 - f.life) * 9, alpha });
      } else {
        Art.draw(ctx, f.name, f.x - cam, f.y, f.size, { rot: f.rot + f.life * 6, alpha });
      }
    }
  }

  /* ---------- Game flow ---------- */
  const best = () => Save.load('surf').best || 0;
  const set = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  let shownHearts = '';

  function hud() {
    set($('surfScore'), s.score.toLocaleString('en-US'));
    const m = mult();
    $('surfCombo').hidden = s.combo < 3;
    set($('surfCombo'), m > 1 ? `${s.combo} combo, ${m}x points` : `${s.combo} combo`);
    const key = `${Math.max(0, s.hearts)} of ${s.maxHearts}`;
    if (key === shownHearts) return;
    shownHearts = key;
    $('surfHearts').setAttribute('aria-label', key + ' hearts');
    $('surfHearts').replaceChildren(...Array.from({ length: s.maxHearts }, (_, i) => {
      const img = new Image(44, 44);
      img.src = Art.url(i < s.hearts ? 'hud_heart' : 'hud_heart_empty');
      img.alt = '';
      return img;
    }));
  }

  const running = () => visible && (mode === 'play' || mode === 'faint' || (mode === 'demo' && !CALM));

  function frame(now) {
    raf = 0;
    if (!running()) return;
    const dt = Math.min(1 / 30, Math.max(0, now - last) / 1000);
    last = now;
    if (mode === 'demo') autopilot();
    if (mode === 'faint') faint(dt);
    else step(dt);
    draw();
    if (mode === 'play') hud();
    loop();
  }

  function loop() {
    if (!raf && running()) raf = requestAnimationFrame(frame);
  }

  function card({ title, text = '', stats = [], button, skins = true }) {
    $('surfTitle').textContent = title;
    $('surfText').textContent = text;
    $('surfText').hidden = !text;
    $('surfStats').hidden = !stats.length;
    $('surfStats').replaceChildren(...stats.map(([name, value]) => {
      const row = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = name;
      dd.textContent = value;
      row.append(dt, dd);
      return row;
    }));
    $('skinPicker').hidden = !skins;
    $('surfStart').textContent = button;
    $('surfOverlay').hidden = false;
    $('surfHud').hidden = mode === 'demo';
    $('surfPause').disabled = mode !== 'play';
  }

  function start() {
    if (mode !== 'pause') reset();
    mode = 'play';
    held = false;
    hud();
    $('surfOverlay').hidden = true;
    $('surfHud').hidden = false;
    $('surfPause').disabled = false;
    canvas.focus({ preventScroll: true });
    last = performance.now();
    Sfx.play('select');
    if (!best() && !s.x) showNews('hint');
    loop();
  }

  function pause() {
    if (mode !== 'play') return;
    mode = 'pause';
    card({ title: 'Paused', button: 'Resume', skins: false });
  }

  function end() {
    s.score = Math.floor(s.x / 20) + s.bonus;
    const old = best();
    const record = s.score > old;
    if (record) Save.store('surf', { best: s.score });
    hud();
    $('surfNews').classList.remove('on');
    $('surfPause').disabled = true;
    s.result = { old, record };
    s.safe = s.power = 0;
    mode = 'faint';
    if (CALM) { s.faint = FAINT; results(); }
  }

  // The run is over: the character drops onto the candle and faints
  function faint(dt) {
    s.faint += dt;
    s.vy += GRAVITY * dt;
    s.y = Math.min(s.y + s.vy * dt, floor(worldX()));
    moveFx(dt);
    if (s.faint >= FAINT) results();
  }

  function results() {
    mode = 'over';
    const { old, record } = s.result;
    if (record) Sfx.play('gem');
    const n = (v) => v.toLocaleString('en-US');
    card({
      title: record ? 'New all-time high!' : 'Rekt',
      stats: [['Score', n(s.score)], ['Best', n(Math.max(old, s.score))], ['Candles crossed', n(Math.max(0, s.passed - 2))], ['Coins', n(s.coins)], ['Longest combo', n(s.topCombo)]],
      button: 'Play again',
    });
  }

  function demo() {
    mode = 'demo';
    reset();
    if (CALM) for (let i = 0; i < 240; i++) { autopilot(); step(1 / 60); }
    last = performance.now();
    const n = CONFIG.perks.extraHearts;
    card({
      title: 'Chart Surfer',
      text: 'Space, ↑ or tap to jump. Press again in the air for a double jump, and hold to go higher.'
        + (Wallet.state.holder ? `\nHolder perk: ${n} extra ${n === 1 ? 'heart' : 'hearts'}.` : ''),
      button: 'Start',
    });
    resize();
    loop();
  }

  // Character picker
  $('skinPicker').append(...Skin.list.map((name) => {
    const wrap = document.createElement('label');
    const input = document.createElement('input');
    const img = new Image(76, 76);
    const tag = document.createElement('span');
    input.type = 'radio';
    input.name = 'skin';
    input.checked = name === Skin.current;
    input.addEventListener('change', () => { Skin.set(name); Sfx.play('select'); if (!running()) draw(); });
    img.src = Cast.portrait(name);
    img.alt = '';
    tag.textContent = Cast.name(name);
    wrap.append(input, img, tag);
    return wrap;
  }));

  $('surfStart').addEventListener('click', start);
  $('surfPause').addEventListener('click', pause);
  canvas.addEventListener('pointerdown', (e) => {
    if (mode !== 'play') return;
    e.preventDefault();
    canvas.focus({ preventScroll: true });
    jump();
  });
  const release = () => { if (mode === 'play') held = false; };
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);
  addEventListener('keydown', (e) => {
    if (!visible || mode !== 'play' || document.querySelector('dialog[open]')) return;
    if (e.code === 'Space' || e.code === 'ArrowUp') {
      if (e.target.closest('button, a')) return;
      e.preventDefault();
      if (!e.repeat) jump();
    } else if (e.code === 'KeyP' || e.code === 'Escape') pause();
  });
  addEventListener('keyup', (e) => { if (e.code === 'Space' || e.code === 'ArrowUp') release(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  new ResizeObserver(resize).observe(canvas);

  return {
    best,
    pause,
    // The same canvas and character picker serve the title screen and the game itself.
    // go: skip the start card and play right away
    show(where, isPreview, go) {
      visible = true;
      preview = isPreview;
      if (preview) $('homeCast').append($('skinPicker'));
      else $('surfStart').before($('skinPicker'));
      where.prepend(canvas);
      canvas.tabIndex = preview ? -1 : 0;
      canvas.toggleAttribute('inert', preview);
      if (mode === 'pause' && !preview) resize();
      else if (mode !== 'pause') demo();
      else { mode = 'over'; demo(); }
      if (go) start();
    },
    hide() { pause(); visible = false; },
    // if the wallet changes mid-run, keep the run and apply perks from the next one
    walletChanged() { if (mode === 'demo' && s) demo(); },
    // for automated tests
    debug: { get state() { return s; }, get mode() { return mode; }, step, jump, draw, hud, autopilot, worldX, STEP, BODY },
  };
})();
