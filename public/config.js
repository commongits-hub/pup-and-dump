// Edit this file to use your own coin.
const CONFIG = {
  chain: {
    id: 11155111, // Sepolia testnet
    name: 'Sepolia',
    rpcUrls: ['https://ethereum-sepolia-rpc.publicnode.com'],
    explorer: 'https://sepolia.etherscan.io',
    currency: { name: 'Sepolia Ether', symbol: 'ETH', decimals: 18 },
  },
  token: {
    // ERC-20 contract address. Leave empty to use the chain's native coin (Sepolia ETH).
    address: '',
    symbol: 'ETH',
    decimals: 18,
    // Balance needed for holder perks. 0 means any amount above zero.
    minimum: 0,
  },
  perks: {
    extraHearts: 1,      // extra hearts in Chart Surfer
    miningMultiplier: 1.5, // output multiplier in Coin Mine
  },
};
