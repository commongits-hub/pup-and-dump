// Coin Mine: tapping plus automatic mining
const Mine = (() => {
  const $ = (id) => document.getElementById(id);
  // ids are kept stable so existing saves still load
  const GEAR = [
    { id: 'pick', name: 'Bomb', art: Art.url('bomb'), crew: 'bomb', cost: 15, click: 1 },
    { id: 'laptop', name: 'Frog intern', art: Art.url('frog_idle'), crew: 'frog', cost: 60, auto: 1 },
    { id: 'gpu', name: 'Cat coder', art: Cast.portrait('cat'), crew: 'cat', cost: 600, auto: 8 },
    { id: 'asic', name: 'Penguin squad', art: Cast.portrait('penguin'), crew: 'penguin', cost: 7000, auto: 55 },
    { id: 'farm', name: 'Dog pack', art: Cast.portrait('dog'), crew: 'dog', cost: 85000, auto: 400 },
    { id: 'dam', name: 'Reformed bear', art: Cast.portrait('bear'), crew: 'bear', cost: 1100000, auto: 3200 },
  ];
  const TIERS = [25, 50, 100, 200];  // owning this many doubles that gear's output
  const BLOCK = 30;                  // taps needed per block
  const OFFLINE_CAP = 8 * 3600;      // longest offline mining time, in seconds
  const OFFLINE_RATE = 0.5;
  const GROWTH = 1.15;

  let d, owner, last = 0, note = '', noteUntil = 0, amount = 1, preview = false;
  let dropAt = Date.now() + 25000, dropEnds = 0;
  const rows = {};

  function fmt(n) {
    n = Math.floor(n);
    for (const [u, v] of [['Q', 1e15], ['T', 1e12], ['B', 1e9], ['M', 1e6], ['K', 1e4]]) {
      if (n >= v) {
        const q = n / (u === 'K' ? 1e3 : v); // plain digits up to 9,999
        if (q >= 1e4) return q.toExponential(2) + u;
        return (Math.floor(q * 100) / 100).toLocaleString('en-US') + u;
      }
    }
    return n.toLocaleString('en-US');
  }
  // small values keep one decimal
  const rate = (n) => (n < 100 ? String(Math.round(n * 10) / 10) : fmt(n));

  const mult = () => (1 + d.forks * 0.5) * (Wallet.state.holder ? CONFIG.perks.miningMultiplier : 1);
  const boost = (g) => 2 ** TIERS.filter((n) => d.gear[g.id] >= n).length;
  const sum = (key) => GEAR.reduce((a, g) => a + (g[key] || 0) * d.gear[g.id] * boost(g), 0);
  const perSec = () => sum('auto') * mult();
  const perClick = () => (1 + sum('click') + sum('auto') * 0.02) * mult();
  const cost = (g, n = 1) => Math.ceil((g.cost * GROWTH ** d.gear[g.id] * (GROWTH ** n - 1)) / (GROWTH - 1) - 1e-6);
  const forkAt = () => 1e6 * 8 ** d.forks;

  function howMany(g) {
    if (amount !== 'max') return amount;
    let n = Math.max(1, Math.floor(Math.log((d.coins * (GROWTH - 1)) / cost(g) + 1) / Math.log(GROWTH)));
    while (n > 1 && cost(g, n) > d.coins) n--;
    return n;
  }

  function earn(n) { d.coins += n; d.run += n; d.total += n; }

  function load() {
    const v = Save.load('mine');
    const num = (x) => (Number.isFinite(x) && x >= 0 ? x : 0);
    owner = Save.who();
    noteUntil = 0;
    d = { coins: num(v.coins), run: num(v.run), total: num(v.total), forks: num(v.forks), block: num(v.block) % BLOCK, blocks: num(v.blocks), gear: {} };
    for (const g of GEAR) d.gear[g.id] = num(v.gear && v.gear[g.id]);
    last = Date.now();
    const away = v.at ? Math.min(OFFLINE_CAP, (last - v.at) / 1000) : 0;
    const got = perSec() * OFFLINE_RATE * away;
    if (away > 60 && got >= 1) {
      earn(got);
      say(`You mined ${fmt(got)} coins while you were away.`, 8000);
    }
  }

  const save = () => Save.store('mine', { ...d, at: Date.now() }, owner);

  function say(text, ms = 3000) { note = text; noteUntil = Date.now() + ms; }

  // mine by real elapsed time, even in a background tab
  function tick() {
    const now = Date.now();
    earn((perSec() * Math.max(0, now - last)) / 1000);
    last = now;
    if ($('mine').hidden) return;
    airdrop(now);
    render();
  }

  // A gem appears now and then; catching it pays out a minute of mining
  function airdrop(now) {
    const el = $('mineDrop');
    if (el.hidden && now > dropAt) {
      el.style.left = 14 + Math.random() * 66 + '%';
      el.style.top = 38 + Math.random() * 14 + '%';
      el.hidden = false;
      dropEnds = now + 12000;
    } else if (!el.hidden && now > dropEnds) closeDrop();
  }
  function closeDrop() {
    $('mineDrop').hidden = true;
    dropAt = Date.now() + 40000 + Math.random() * 50000;
  }
  $('mineDrop').addEventListener('click', () => {
    const got = Math.max(perClick() * 40, perSec() * 60);
    earn(got);
    closeDrop();
    say(`Free airdrop, much wow! +${fmt(got)} coins`, 4000);
    Sfx.play('gem');
    Scene.reward();
    save();
    render();
  });

  function hit(e) {
    const n = perClick();
    earn(n);
    d.block++;
    Scene.hit();
    if (d.block >= BLOCK) {
      d.block = 0;
      d.blocks++;
      const reward = perClick() * 10 + perSec() * 15;
      earn(reward);
      say(`Block #${d.blocks} found! +${fmt(reward)} coins`);
      Scene.reward();
      Sfx.play('magic');
    } else Sfx.play('coin', { rate: 0.85 + (d.block / BLOCK) * 0.6, volume: 0.2 });
    pop('+' + rate(n), e);
    render();
  }

  function pop(text, e) {
    const box = $('mineTap');
    if (box.querySelectorAll('.pop').length > 20) return;
    const r = box.getBoundingClientRect();
    const el = document.createElement('span');
    el.className = 'pop';
    el.textContent = text;
    // keyboard clicks have no coordinates, so start from the center
    const mouse = e.clientX || e.clientY;
    el.style.left = (mouse ? e.clientX - r.left : r.width / 2) + 'px';
    el.style.top = (mouse ? e.clientY - r.top : r.height / 2) - 34 + 'px';
    el.addEventListener('animationend', () => el.remove());
    box.append(el);
  }

  function buy(g) {
    const n = howMany(g);
    const c = cost(g, n);
    if (d.coins < c) return;
    const before = boost(g);
    d.coins -= c;
    d.gear[g.id] += n;
    if (boost(g) > before) {
      say(`${g.name} output doubled. Such gains!`, 4000);
      Sfx.play('gem');
      Scene.reward();
    } else Sfx.play('select');
    save();
    render();
  }

  function fork() {
    if (d.run < forkAt()) return;
    d.forks++;
    d.coins = d.run = d.block = 0;
    for (const g of GEAR) d.gear[g.id] = 0;
    say(`Hard fork complete, to the moon! Base output is now ${1 + d.forks * 0.5}x.`, 6000);
    Sfx.play('magic');
    Scene.reward();
    save();
    render();
  }

  function crew() {
    const counts = Object.fromEntries(GEAR.map((g) => [g.crew, d.gear[g.id]]));
    // an empty mine makes a dull preview, so the home page borrows a small crew
    const empty = Object.values(counts).every((n) => !n);
    Scene.setCrew(preview && empty ? { bomb: 3, frog: 2, cat: 1, penguin: 2, dog: 1, bear: 1 } : counts);
  }

  function render() {
    const set = (el, t) => { if (el.textContent !== t) el.textContent = t; };
    crew();
    set($('mineCoins'), fmt(d.coins));
    const perk = Wallet.state.holder ? ` (${CONFIG.perks.miningMultiplier}x holder perk)` : '';
    set($('mineRate'), `${rate(perSec())} per second, ${rate(perClick())} per tap${perk}`);
    $('mineProgress').style.setProperty('--p', (d.block / BLOCK) * 100);
    set($('mineBlock'), Date.now() < noteUntil ? note : `${BLOCK - d.block} taps to the next block`);
    for (const g of GEAR) {
      const r = rows[g.id];
      const own = d.gear[g.id];
      const n = howMany(g);
      const c = cost(g, n);
      const next = TIERS.find((v) => own < v);
      const each = (g.click || g.auto) * boost(g) * mult();
      set(r.count, String(own));
      set(r.info, `+${rate(each)} per ${g.click ? 'tap' : 'second'}` + (own && next ? `, doubles at ${next}` : ''));
      set(r.price, fmt(c));
      set(r.qty, `Buy ${n}`);
      r.btn.setAttribute('aria-label', `Buy ${n} ${g.name}, ${fmt(c)} coins`);
      r.btn.disabled = d.coins < c;
      r.li.classList.toggle('new', !own);
    }
    const ready = d.run >= forkAt();
    set($('forkText'), ready ? 'Ready: permanently gain +50% base output.' : `Mine ${fmt(forkAt())} coins to unlock (${Math.floor((d.run / forkAt()) * 100)}%).`);
    $('forkBtn').disabled = !ready;
  }

  const make = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
  for (const g of GEAR) {
    const li = make('li');
    const img = new Image(56, 56);
    const box = make('div');
    const title = make('strong');
    const count = make('b', 'count');
    const info = make('span');
    const btn = make('button', 'btn buy');
    const qty = make('small');
    const price = make('span');
    img.src = g.art;
    img.alt = '';
    title.append(g.name, count);
    box.append(title, info);
    btn.type = 'button';
    btn.append(qty, price);
    btn.addEventListener('click', () => buy(g));
    li.append(img, box, btn);
    $('mineShop').append(li);
    rows[g.id] = { li, count, info, btn, qty, price };
  }

  for (const input of document.querySelectorAll('#mineAmount input')) {
    input.addEventListener('change', () => { amount = input.value === 'max' ? 'max' : Number(input.value); render(); });
  }

  $('mineBtn').addEventListener('click', hit);
  // holding Enter must not auto-mine
  $('mineBtn').addEventListener('keydown', (e) => { if (e.repeat) e.preventDefault(); });
  $('forkBtn').addEventListener('click', () => $('forkDialog').showModal());
  $('forkNo').addEventListener('click', () => $('forkDialog').close());
  $('forkYes').addEventListener('click', () => { $('forkDialog').close(); fork(); });

  load();
  setInterval(tick, 200);
  setInterval(save, 5000);
  addEventListener('pagehide', save);

  return {
    fmt,
    total: () => d.total,
    show(where, isPreview) { preview = isPreview; Scene.show(where, isPreview); render(); },
    hide: () => Scene.hide(),
    walletChanged() {
      if (Save.who() !== owner) { tick(); save(); load(); }
      render();
    },
    // for automated tests
    debug: { get data() { return d; }, perSec, perClick, cost, render, dropNow() { dropAt = 0; tick(); } },
  };
})();
