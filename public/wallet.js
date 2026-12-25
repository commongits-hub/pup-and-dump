// localStorage can be missing or blocked, for example inside an embedded page. The games then run without saving.
const Local = {
  getItem(key) { try { return localStorage.getItem(key); } catch { return null; } },
  setItem(key, value) { try { localStorage.setItem(key, value); } catch { /* not saved */ } },
  removeItem(key) { try { localStorage.removeItem(key); } catch { /* nothing to remove */ } },
};

// Wallet connection. Read-only: address and balance, never signatures or transfers.
const Wallet = (() => {
  const REMEMBER = 'arcade:wallet';
  const chainHex = '0x' + CONFIG.chain.id.toString(16);
  const found = new Map(); // rdns -> { info, provider }
  const listeners = new Set();
  let provider = null;
  let checkId = 0;

  const state = { address: null, chainOk: false, balance: null, holder: false, checking: false, error: '' };

  // EIP-6963: installed wallets announce themselves
  window.addEventListener('eip6963:announceProvider', (e) => {
    const d = e.detail;
    if (d && d.info && d.provider) found.set(d.info.rdns || d.info.uuid, d);
  });
  window.dispatchEvent(new Event('eip6963:requestProvider'));

  const emit = () => listeners.forEach((fn) => fn(state));

  function list() {
    if (found.size) return [...found].map(([id, d]) => ({ id, name: d.info.name, provider: d.provider }));
    if (window.ethereum) return [{ id: 'injected', name: 'Browser wallet', provider: window.ethereum }];
    return [];
  }

  function toNumber(hex, decimals) {
    const v = BigInt(!hex || hex === '0x' ? 0 : hex);
    const base = 10n ** BigInt(decimals);
    return Number(v / base) + Number(v % base) / Number(base);
  }

  async function check() {
    const id = ++checkId;
    const { address } = state;
    if (!provider || !address) return;
    Object.assign(state, { checking: true, error: '', balance: null, holder: false });
    emit();
    try {
      const chain = await provider.request({ method: 'eth_chainId' });
      const chainOk = Number(chain) === CONFIG.chain.id;
      let balance = null;
      if (chainOk) {
        const t = CONFIG.token;
        const hex = t.address
          ? await provider.request({
              method: 'eth_call',
              params: [{ to: t.address, data: '0x70a08231' + address.slice(2).toLowerCase().padStart(64, '0') }, 'latest'],
            })
          : await provider.request({ method: 'eth_getBalance', params: [address, 'latest'] });
        balance = toNumber(hex, t.address ? t.decimals : CONFIG.chain.currency.decimals);
      }
      if (id !== checkId) return;
      state.chainOk = chainOk;
      state.balance = balance;
      state.holder = balance !== null && balance > 0 && balance >= CONFIG.token.minimum;
    } catch {
      if (id !== checkId) return;
      state.error = "Couldn't read your balance. Press Check again.";
    }
    state.checking = false;
    emit();
  }

  function onAccounts(accounts) {
    if (!accounts || !accounts.length) return disconnect();
    if (accounts[0] === state.address) return;
    state.address = accounts[0];
    check();
  }

  function use(entry, accounts) {
    if (provider && provider.removeListener) {
      provider.removeListener('accountsChanged', onAccounts);
      provider.removeListener('chainChanged', check);
    }
    provider = entry.provider;
    if (provider.on) {
      provider.on('accountsChanged', onAccounts);
      provider.on('chainChanged', check);
    }
    Local.setItem(REMEMBER, entry.id);
    onAccounts(accounts);
  }

  async function connect(entry) {
    use(entry, await entry.provider.request({ method: 'eth_requestAccounts' }));
  }

  async function switchChain() {
    try {
      await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: chainHex }] });
    } catch (e) {
      if (e.code !== 4902) throw e;
      const c = CONFIG.chain;
      await provider.request({
        method: 'wallet_addEthereumChain',
        params: [{ chainId: chainHex, chainName: c.name, rpcUrls: c.rpcUrls, nativeCurrency: c.currency, blockExplorerUrls: [c.explorer] }],
      });
    }
    await check();
  }

  function disconnect() {
    checkId++;
    if (provider && provider.removeListener) {
      provider.removeListener('accountsChanged', onAccounts);
      provider.removeListener('chainChanged', check);
    }
    provider = null;
    Local.removeItem(REMEMBER);
    Object.assign(state, { address: null, chainOk: false, balance: null, holder: false, checking: false, error: '' });
    emit();
  }

  // Reconnect a previously connected wallet without a popup
  async function restore() {
    const id = Local.getItem(REMEMBER);
    const entry = id && list().find((w) => w.id === id);
    if (!entry) return;
    try {
      const accounts = await entry.provider.request({ method: 'eth_accounts' });
      if (accounts.length) use(entry, accounts);
    } catch { /* wallet is locked: start as guest */ }
  }

  return { state, list, connect, disconnect, switchChain, check, restore, onChange: (fn) => listeners.add(fn) };
})();

// Saves are per wallet address. A newly connected wallet inherits guest progress.
const Save = {
  key: (game, who) => `arcade:${who}:${game}`,
  who: () => (Wallet.state.address || 'guest').toLowerCase(),
  load(game) {
    try {
      const own = Local.getItem(this.key(game, this.who()));
      return JSON.parse(own || Local.getItem(this.key(game, 'guest'))) || {};
    } catch {
      return {};
    }
  },
  store(game, data, who = this.who()) {
    Local.setItem(this.key(game, who), JSON.stringify(data));
  },
};
