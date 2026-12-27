// Starts a persistent Ethereum test chain inside this Node process. Silences ganache's harmless
// native-module notice (it falls back to pure JavaScript automatically).
const P = require('./paths');
exports.startChain = async (port = 8545) => {
  require('events').EventEmitter.defaultMaxListeners = 100;   // ganache's HTTP layer adds one listener per new connection
  const keep = { l: console.log, e: console.error, w: console.warn };
  console.log = console.error = console.warn = () => {};
  try {
    const ganache = require('ganache');
    const server = ganache.server({ wallet: { deterministic: true, totalAccounts: 100 }, chain: { chainId: 1337 }, database: { dbPath: P.CHAIN_DIR }, logging: { quiet: true } });
    await server.listen(port, '127.0.0.1');
    return server;
  } finally { Object.assign(console, { log: keep.l, error: keep.e, warn: keep.w }); }
};
