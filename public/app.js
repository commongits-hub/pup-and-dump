// View routing and the wallet dialog
(() => {
  const $ = (id) => document.getElementById(id);
  const views = ['home', 'surf', 'mine'];
  let current = '';
  let go = false; // Play on the title screen starts the run at once

  function records() {
    const b = Surf.best();
    const t = Mine.total();
    $('surfRecord').textContent = b ? `Best ${b.toLocaleString('en-US')}` : 'Run from the bears';
    $('mineRecord').textContent = t >= 1 ? `${Mine.fmt(t)} mined` : 'Tap and hire a crew';
  }

  function route() {
    const name = views.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home';
    if (name === current) return;
    if (current !== 'mine') Surf.hide();
    if (current !== 'surf') Mine.hide();
    current = name;
    for (const v of views) $(v).hidden = v !== name;
    for (const a of document.querySelectorAll('.top nav a')) {
      if (a.hash === '#' + name) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    document.body.dataset.view = name;
    if (name === 'home') {
      records();
      Surf.show($('homeStage'), true);
    }
    if (name === 'surf') Surf.show($('surfStage'), false, go);
    go = false;
    if (name === 'mine') Mine.show();
    scrollTo(0, 0);
  }

  $('playSurf').addEventListener('click', () => { go = true; });

  /* ---------- Sound ---------- */
  const soundLabel = () => {
    $('soundBtn').textContent = Sfx.muted ? 'Sound off' : 'Sound on';
    $('soundBtn').setAttribute('aria-pressed', String(!Sfx.muted));
  };
  $('soundBtn').addEventListener('click', (e) => {
    Sfx.toggle();
    soundLabel();
    Sfx.play('select');
    if (e.detail) e.currentTarget.blur(); // a mouse click must not steal Space from the game
  });
  soundLabel();

  /* ---------- Wallet ---------- */
  const dialog = $('walletDialog');
  const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;

  function el(tag, text, cls) {
    const e = document.createElement(tag);
    e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }

  function button(text, fn, primary) {
    const b = el('button', text, 'btn' + (primary ? ' primary' : ''));
    b.type = 'button';
    b.addEventListener('click', async () => {
      b.disabled = true;
      $('walletError').textContent = '';
      try {
        await fn();
      } catch (e) {
        $('walletError').textContent =
          e && e.code === 4001 ? 'You declined the request in your wallet.'
          : e && e.code === -32002 ? 'Your wallet already has a request open. Check its window.'
          : "Your wallet didn't respond. Unlock it and try again.";
      }
      b.disabled = false;
    });
    return b;
  }

  function walletBody() {
    const w = Wallet.state;
    const body = $('walletBody');
    body.replaceChildren();
    if (!w.address) {
      const list = Wallet.list();
      if (!list.length && window.self !== window.top) {
        body.append(el('p', "Wallets can't connect on this hosted page, because the browser keeps extensions out of embedded pages. Both games work in full without one."));
        return;
      }
      if (!list.length) {
        body.append(el('p', 'No wallet found in this browser. Install a wallet extension such as MetaMask, then reload. You can still play without one.'));
        const a = el('a', 'MetaMask official site');
        a.href = 'https://metamask.io/';
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        body.append(a);
        return;
      }
      body.append(el('p', 'This only reads your address and balance. It never asks for signatures or transfers.'));
      for (const entry of list) body.append(button(entry.name, () => Wallet.connect(entry), true));
      return;
    }
    const symbol = CONFIG.token.address ? CONFIG.token.symbol : CONFIG.chain.currency.symbol;
    body.append(el('code', w.address));
    if (w.checking) body.append(el('p', 'Checking balance…'));
    else if (w.error) body.append(el('p', w.error), button('Check again', Wallet.check));
    else if (!w.chainOk) {
      body.append(el('p', `Switch to the ${CONFIG.chain.name} network to check for holder perks.`), button(`Switch to ${CONFIG.chain.name}`, Wallet.switchChain, true));
    } else {
      const p = CONFIG.perks;
      const amount = w.balance.toLocaleString('en-US', { maximumFractionDigits: 6 });
      body.append(el('p', `${CONFIG.chain.name} ${symbol} balance: ${amount}`));
      body.append(el('p', w.holder
        ? `Holder perks active: +${p.extraHearts} ${p.extraHearts === 1 ? 'heart' : 'hearts'} in Chart Surfer, ${p.miningMultiplier}x output in Coin Mine.`
        : `Hold ${CONFIG.token.minimum > 0 ? 'at least ' + CONFIG.token.minimum : 'any amount of'} ${symbol} to get +${p.extraHearts} ${p.extraHearts === 1 ? 'heart' : 'hearts'} in Chart Surfer and ${p.miningMultiplier}x output in Coin Mine.`));
      if (!w.holder) body.append(button('Check balance again', Wallet.check));
    }
    body.append(button('Disconnect', Wallet.disconnect));
  }

  $('walletBtn').addEventListener('click', () => {
    Surf.pause();
    $('walletError').textContent = '';
    walletBody();
    dialog.showModal();
  });
  $('walletClose').addEventListener('click', () => dialog.close());

  Wallet.onChange((w) => {
    $('walletBtn').textContent = w.address ? short(w.address) + (w.holder ? ' Holder' : '') : 'Connect wallet';
    if (dialog.open) walletBody();
    Mine.walletChanged();
    Surf.walletChanged();
    if (current === 'home') records();
  });

  addEventListener('hashchange', route);
  route();
  Wallet.restore();
})();
